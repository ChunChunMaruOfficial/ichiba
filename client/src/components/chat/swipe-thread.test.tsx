import { fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { SwipeThread } from "./swipe-thread";

test("swipe reveals the action without navigating or deleting, supports reversal and scroll", () => {
  const remove = vi.fn();
  const navigate = vi.fn();
  function Row() {
    const [open, setOpen] = useState(false);
    return <SwipeThread open={open} onOpen={setOpen} onDelete={remove}><span onClick={navigate}>Chat</span></SwipeThread>;
  }
  const view = render(<Row />);
  const row = view.getByText("Chat");
  const button = view.getByRole("button") as HTMLButtonElement;
  row.parentElement!.setPointerCapture = vi.fn();
  function drag(x: number, y: number, cancel = false) {
    for (const type of ["pointerdown", "pointermove", cancel ? "pointercancel" : "pointerup"]) {
      const event = new MouseEvent(type, { bubbles: true, clientX: type === "pointerdown" ? 150 : x, clientY: type === "pointerdown" ? 0 : y });
      fireEvent(row, Object.assign(event, { isPrimary: true, pointerId: 1, pointerType: "touch" }));
    }
  }
  drag(120, 90);
  expect(button.disabled).toBe(true);
  drag(60, 0, true);
  expect(button.disabled).toBe(true);
  drag(60, 0);
  fireEvent.click(row, { detail: 1 });
  expect(navigate).not.toHaveBeenCalled();
  expect(button.disabled).toBe(false);
  drag(230, 0);
  expect(button.disabled).toBe(true);
  drag(70, 0);
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(remove).toHaveBeenCalledOnce();
});
