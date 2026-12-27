import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DealDecision } from "./deal-decision";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));

const path = "/requests/r/chat-decision";
const props = { requestId: "r", threadId: "t", messageId: "m", onChange: vi.fn() };
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValueOnce({ decision: { token: "t1", action: "ACCEPT", delay: 15000 } });
  vi.mocked(api).mockResolvedValue({ status: "WAITING_HANDOVER" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

test("only submits the server-issued token once after a visible countdown", async () => {
  render(<DealDecision {...props} />);
  await wait(500);
  expect(screen.getByRole("status").textContent).toContain("примет");
  await wait(14000);
  expect(api).toHaveBeenCalledTimes(1);
  await wait(4000);
  expect(api).toHaveBeenLastCalledWith(path + "/apply", { body: { token: "t1" } });
  expect(props.onChange).toHaveBeenCalledTimes(1);
  await wait(20000);
  expect(api).toHaveBeenCalledTimes(2);
});

test.each(["cancel", "correct", "leave", "hide"])("%s stops the pending action", async (mode) => {
  const view = render(<><textarea id="chat-input" /><DealDecision {...props} /></>);
  await wait(500);
  if (mode === "cancel") fireEvent.click(screen.getByRole("button", { name: "Отменить" }));
  if (mode === "correct") fireEvent.input(screen.getByRole("textbox"), { target: { value: "Подождите" } });
  if (mode === "leave") view.unmount();
  if (mode === "hide") fireEvent(window, new Event("pagehide"));
  await wait(20000);
  expect(api).toHaveBeenLastCalledWith(path + "/cancel", { body: { token: "t1" } });
  expect(props.onChange).not.toHaveBeenCalled();
});
