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
