import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AuthModal } from "./AuthModal";
import { mockAuth } from "./api/mock";
import type { Session } from "./api/auth";
import { maskEmail } from "./i18n";

const providers = vi.hoisted(() => ({ data: {} }));
vi.mock("swr", () => ({ default: () => providers }));
beforeEach(() => {
  providers.data = {};
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
function setup() {
  const client = mockAuth({ user: { username: "test" }, isNew: false } as Session);
  const onSuccess = vi.fn();
  const onClose = vi.fn();
  const props = { client, onSuccess, onClose, open: true };
  const view = render(<AuthModal {...props} />);
  return { ...view, props };
}
async function enter() {
  const view = setup();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("Войти по почте"));
  const email = screen.getByRole("textbox");
  expect(document.activeElement).toBe(email);
  expect(screen.getByText("Продолжить").hasAttribute("disabled")).toBe(true);
  fireEvent.change(email, { target: { value: "c4test@gmail.com" } });
  fireEvent.click(screen.getByText("Продолжить"));
  await tick(400);
  return view;
}

test("email → code, masked address and back", async () => {
  await enter();
  expect(screen.getByRole("dialog", { name: "Введите код" })).toBeTruthy();
  expect(screen.getByText("c4***@gmail.com")).toBeTruthy();
  expect(maskEmail("a@mail.by")).toBe("a***@mail.by");
  fireEvent.click(screen.getByLabelText("Назад"));
  expect(screen.getByDisplayValue("c4test@gmail.com")).toBeTruthy();
});

test("resend starts again after 60 seconds", async () => {
  await enter();
  expect(screen.getByText(/через 1:00/).hasAttribute("disabled")).toBe(true);
  await tick(18000);
  expect(screen.getByText(/через 0:42/)).toBeTruthy();
  await tick(42000);
  fireEvent.click(screen.getByText("Отправить ещё раз"));
  await tick(400);
  expect(screen.getByText(/через 1:00/)).toBeTruthy();
});

test("five failures lock both methods for one minute", async () => {
  await enter();
  for (let i = 0; i < 5; i++) {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "111111" } });
    await tick(400);
  }
  expect(screen.getByRole("textbox").hasAttribute("readonly")).toBe(true);
  fireEvent.click(screen.getByText("Войти по паролю"));
  expect(screen.getByLabelText("Пароль").hasAttribute("readonly")).toBe(true);
  await tick(60000);
  expect(screen.getByLabelText("Пароль").hasAttribute("readonly")).toBe(false);
  fireEvent.click(screen.getByText("Получить код на почту"));
  await tick(400);
  expect(screen.getByLabelText("Код из 6 цифр")).toBeTruthy();
});

test("paste submits once and Escape closes", async () => {

  const { props } = await enter();
  fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { getData: () => "123 456" } });
  await tick(400);
  expect(props.onSuccess).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test("reopening resets the step but keeps the lock", async () => {
  const view = await enter();
  for (let i = 0; i < 5; i++) {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "111111" } });
    await tick(400);
  }
  view.rerender(<AuthModal {...view.props} open={false} />);
  view.rerender(<AuthModal {...view.props} />);
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("Войти по почте"));
  const email = screen.getByRole("textbox");
  expect(document.activeElement).toBe(email);
  expect(screen.getByText("Продолжить").hasAttribute("disabled")).toBe(true);
  fireEvent.change(email, { target: { value: "c4test@gmail.com" } });
  fireEvent.click(screen.getByText("Продолжить"));
  await tick(400);
  expect(screen.getByRole("textbox").hasAttribute("readonly")).toBe(true);
});

test("a saved account keeps both enabled sign-in providers visible", () => {
  providers.data = { google: "demo", telegramBotId: "123" };
  localStorage.setItem("ichiba:last-method", "google");
  localStorage.setItem("ichiba:accounts", JSON.stringify([{
    id: "demo", username: "test", key: "demo", expiresAt: "2099-01-01",
  }]));
  setup();
  expect(screen.getByText("Продолжить в один клик")).toBeTruthy();
  expect(screen.getByText(/Войти через Google/)).toBeTruthy();
  expect(screen.getByText(/Войти через Telegram/)).toBeTruthy();
});
