import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SizeChart } from "./size-chart";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the product chart opens in a dialog and closes with Escape", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const { container } = render(<SizeChart system="ALPHA" popup />);
  expect(container.querySelector("details")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Таблица размеров" }));
  const dialog = await screen.findByRole("dialog", { name: "Таблица размеров" });
  expect(dialog.querySelectorAll("tbody tr")).toHaveLength(8);
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(dialog.isConnected).toBe(false));
});

test("the listing editor keeps its inline chart for supported sizes only", () => {
  const { container, rerender } = render(<SizeChart system="RU" />);
  expect(container.querySelector("details")).toBeTruthy();
  rerender(<SizeChart system={null} popup />);
  expect(container.childElementCount).toBe(0);
});

test("mobile chart ignores a cancelled swipe and can be swiped closed twice", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal("DOMMatrixReadOnly", class { f = 0; });
  render(<SizeChart system="ALPHA" popup />);
  const button = screen.getByRole("button", { name: "Таблица размеров" });
  for (let n = 0; n < 2; n++) {
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog");
    Object.defineProperty(dialog, "offsetHeight", { value: 500 });
    const handle = dialog.querySelector("h2")!.parentElement!.parentElement!;
    handle.setPointerCapture = vi.fn();
    fireEvent.pointerDown(handle, { clientY: 10 });
    fireEvent.pointerMove(handle, { clientY: 220 });
    fireEvent.pointerCancel(handle, { clientY: 220 });
    expect(dialog.style.transform).toBe("translateY(0px)");
    fireEvent.pointerDown(handle, { clientY: 10 });
    fireEvent.pointerMove(handle, { clientY: 220 });
    fireEvent.pointerUp(handle, { clientY: 220 });
    await waitFor(() => expect(dialog.isConnected).toBe(false), { timeout: 1800 });
  }
});
