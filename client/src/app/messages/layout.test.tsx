import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MessagesLayout from "./layout";

const route = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("next/navigation", () => ({ useSelectedLayoutSegment: () => route.id }));
vi.mock("@/components/require-auth", () => ({
  RequireAuth: ({ children }: { children: () => React.ReactNode }) => children(),
}));
vi.mock("@/components/sections", () => ({
  TitleWithKanji: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/thread-list", () => ({
  ThreadList: ({ activeId }: { activeId?: string }) => <nav>{activeId}</nav>,
}));

it("keeps the inbox heading, list and scroll position across chat navigation", () => {
  const view = render(<MessagesLayout>Выберите переписку</MessagesLayout>);
  const heading = view.getByRole("heading", { name: "Сообщения" });
  const list = view.getByRole("navigation");
  const sidebar = view.getByRole("complementary");
  sidebar.scrollTop = 153;
  for (const id of ["first", "second", "ichiba", null]) {
    route.id = id;
    view.rerender(<MessagesLayout>{id ?? "Выберите переписку"}</MessagesLayout>);
    expect(view.getByRole("heading")).toBe(heading);
    expect(view.getByRole("navigation")).toBe(list);
    expect(list.textContent).toBe(id ?? "");
    expect(view.getByRole("complementary").scrollTop).toBe(153);
  }
});
