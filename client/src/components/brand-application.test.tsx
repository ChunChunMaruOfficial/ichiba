import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Me } from "@/lib/types";
import { BrandApplicationPage } from "./brand-application";

const { send, refresh, toast } = vi.hoisted(() => ({ send: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), api: send }));
vi.mock("./toast", () => ({ useToast: () => toast }));
vi.mock("swr", () => ({
  default: () => ({
    data: { application: { id: "pending", status: "PENDING", links: [], createdAt: "2026-12-25", documents: [] } },
    mutate: refresh,
  }),
}));
afterEach(cleanup);

test("a partial upload keeps only the failed attachment for retry on the same application", async () => {
  send.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error()).mockResolvedValueOnce({});
  render(<BrandApplicationPage me={{} as Me} initialKind="BRAND" />);
  const pdf = (name: string) => new File(["%PDF-"], name, { type: "application/pdf" });
  fireEvent.change(screen.getByLabelText("Добавить документ"), {
    target: { files: [pdf("a.pdf"), pdf("a.pdf"), pdf("b.pdf")] },
  });
  const attach = () => fireEvent.click(screen.getByRole("button", { name: "Прикрепить к анкете" }));
  attach();
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(screen.queryByLabelText("Убрать a.pdf")).toBeNull();
  expect(screen.getByLabelText("Убрать b.pdf")).toBeTruthy();
  attach();
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  expect(send.mock.calls.map(([path, { body }]) => [path, body.get("file").name])).toEqual(
    ["a.pdf", "b.pdf", "b.pdf"].map((name) => ["/brand-application/documents?applicationId=pending", name]),
  );
});
