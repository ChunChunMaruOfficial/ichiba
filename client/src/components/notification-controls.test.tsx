import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "@/lib/api";
import { NotificationIcon, DeleteNotification } from "./notification-controls";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
vi.mock("./toast", () => ({ useToast: () => vi.fn() }));
afterEach(cleanup);

test("reviews, deliveries and purchases have distinct notification labels", () => {
  render(<><NotificationIcon type="review_request" /><NotificationIcon type="deal_in_transit" /><NotificationIcon type="request_new" /></>);
  for (const name of ["Отзывы", "Доставка и передача", "Заказы"]) expect(screen.getByRole("img", { name })).toBeTruthy();
});

test("the cross removes only the chosen notification and permits retry after a failure", async () => {
  const deleted = vi.fn();
  vi.mocked(api).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(null);
  render(<DeleteNotification id="chosen" onDeleted={deleted} />);
  const button = screen.getByRole("button", { name: "Удалить уведомление" }) as HTMLButtonElement;
  fireEvent.click(button);
  await waitFor(() => expect(button.disabled).toBe(false));
  expect(deleted).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(deleted).toHaveBeenCalledOnce());
  expect(api).toHaveBeenCalledWith("/notifications/chosen", { method: "DELETE" });
});
