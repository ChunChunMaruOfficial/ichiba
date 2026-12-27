import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SWRConfig } from "swr";
import { ChatStage } from "./chat-stage";

const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/api", () => ({ api }));
vi.mock("@/components/toast", () => ({ useToast: () => toast }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function openDetails() {
  render(<SWRConfig value={{ provider: () => new Map() }}><ChatStage requestId="order" /></SWRConfig>);
  return screen.findByRole("combobox");
}

test("manual stage is saved as a note and can be returned to automatic inference", async () => {
  api.mockResolvedValueOnce({ source: "ai", stage: "PRICE" })
    .mockResolvedValueOnce({ source: "manual", stage: "DELIVERY" })
    .mockResolvedValueOnce({ source: null, stage: null })
    .mockResolvedValueOnce({ source: "ai", stage: "PRICE" });
  const select = await openDetails();
  fireEvent.change(select, { target: { value: "DELIVERY" } });
  await screen.findByText("Ваша пометка");
  expect(api).toHaveBeenNthCalledWith(2, "/requests/order/chat-stage", { method: "PUT", body: { stage: "DELIVERY" } });
  fireEvent.change(select, { target: { value: "" } });
  await screen.findByText("По переписке · ИИ");
  expect(api).toHaveBeenNthCalledWith(3, "/requests/order/chat-stage", { method: "PUT", body: { stage: null } });
});

test("failure to save does not replace the previous note", async () => {
  api.mockResolvedValueOnce({ source: "manual", stage: "PRICE" }).mockRejectedValueOnce(new Error());
  const select = await openDetails();
  fireEvent.change(select, { target: { value: "RECEIVED" } });
  await waitFor(() => expect(toast).toHaveBeenCalledOnce());
  expect((select as HTMLSelectElement).value).toBe("PRICE");
});
