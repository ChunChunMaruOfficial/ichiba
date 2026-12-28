import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ThreadSummary } from "@/lib/types";
import { ThreadMenu } from "./thread-menu";

const mock = vi.hoisted(() => ({
  api: vi.fn(), confirm: vi.fn(), prompt: vi.fn(), replace: vi.fn(), mutate: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mock.replace }) }));
vi.mock("@/lib/api", () => ({ api: mock.api, ApiError: Error }));
vi.mock("swr", () => ({ useSWRConfig: () => ({ mutate: mock.mutate }) }));
vi.mock("../session", () => ({ useSession: () => ({ refresh: vi.fn() }) }));
vi.mock("../toast", () => ({ useToast: () => vi.fn() }));
vi.mock("../dialog", () => ({ useDialog: () => mock }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function select(name: string, flags: Partial<ThreadSummary> = {}) {
  const thread = { id: "abc", counterpart: { username: "ilya" }, ...flags } as ThreadSummary;
  render(<ThreadMenu thread={thread} />);
  fireEvent.click(screen.getByRole("button", { name: "Меню переписки" }));
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

test.each([
  ["Закрепить чат", {}, { pinned: true }],
  ["Открепить чат", { pinned: true }, { pinned: false }],
  ["Заблокировать", {}, { blocked: true }],
  ["Разблокировать", { blocked: true }, { blocked: false }],
  ["Переименовать у себя", {}, { title: "Зимняя куртка" }],
] as const)("thread action %s", async (name, flags, body) => {
  mock.confirm.mockResolvedValue(true);
  mock.prompt.mockResolvedValue("Зимняя куртка");
  select(name, flags);
  await waitFor(() => expect(mock.api).toHaveBeenCalledWith("/threads/abc/preferences", { method: "PUT", body }));
  expect(mock.mutate).toHaveBeenCalledWith("/threads");
});

test("deletion needs confirmation and returns to the inbox", async () => {
  mock.confirm.mockResolvedValue(true);
  select("Удалить переписку");
  await waitFor(() => expect(mock.replace).toHaveBeenCalledWith("/messages"));
  expect(mock.confirm).toHaveBeenCalledOnce();
  expect(mock.api).toHaveBeenCalledWith("/threads/abc", { method: "DELETE" });
});
