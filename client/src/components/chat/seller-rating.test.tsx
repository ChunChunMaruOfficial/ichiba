import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Deal } from "@/lib/types";
import { SellerRating } from "./seller-rating";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api, ApiError: class extends Error {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("seller review keeps attachments on failure and submits only remaining files", async () => {
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("URL", { createObjectURL: () => "blob:preview", revokeObjectURL: vi.fn() });
  api.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({});
  const saved = vi.fn();
  const { container } = render(<SellerRating deal={{ id: "order" } as Deal} onSaved={saved} />);
  fireEvent.click(screen.getByLabelText("5 из 5"));
  const photo = new File(["a"], "a.jpg", { type: "image/jpeg" });
  const video = new File(["b"], "b.mp4", { type: "video/mp4" });
  fireEvent.change(container.querySelector("input")!, { target: { files: [photo, video] } });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Отлично" } });
  fireEvent.click(screen.getByLabelText("Убрать a.jpg"));
  fireEvent.click(screen.getByText("Отправить оценку"));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Убрать b.mp4")).toBeTruthy();
  fireEvent.click(screen.getByText("Отправить оценку"));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  const body = api.mock.calls[1][1].body as FormData;
  expect(body.get("text")).toBe("Отлично");
  expect(body.getAll("photos")).toEqual([video]);
});
