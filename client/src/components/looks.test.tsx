import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "@/lib/api";
import type { Card } from "@/lib/types";
import { LookEditor } from "./looks";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("swr", () => ({ default: () => ({ data: { items: [] } }) }));
vi.mock("./toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({ api: vi.fn(async () => ({ id: "look" })) }));
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function editor(...pieces: string[]) {
  const initial = pieces.map((piece, i) => {
    const [category, subcategory] = piece.split("/");
    return { id: String(i), title: piece, category, subcategory } as Card;
  });
  render(<LookEditor open username="user" initial={initial} onSaved={vi.fn()} onClose={vi.fn()} />);
}

test("empty title gets inline feedback and a duplicate is only a suggestion", async () => {
  editor("trousers", "jeans");
  expect(screen.getByText("Брюки и джинсы · № 1, 2")).toBeTruthy();
  const title = screen.getByRole("textbox");
  const save = screen.getByText("Создать образ");
  fireEvent.change(title, { target: { value: "  " } });
  fireEvent.click(save);
  expect(screen.getByText("Введите название образа")).toBeTruthy();
  expect(document.activeElement).toBe(title);
  expect(api).not.toHaveBeenCalled();
  fireEvent.change(title, { target: { value: " Осень " } });
  expect(screen.queryByText("Введите название образа")).toBeNull();
  fireEvent.click(save);
  await waitFor(() => expect(api).toHaveBeenCalledWith("/looks", { body: { title: "Осень", listingIds: ["0", "1"] } }));
});

test("layering is allowed and removing a second jacket clears the warning", () => {
  editor("tshirts/tank", "knitwear/zip-hoodie", "outerwear/vest", "outerwear/jacket", "outerwear/parka");
  expect(screen.getByText("Верхняя одежда · № 4, 5")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Убрать «outerwear\/parka/ }));
  expect(screen.queryByText("В образе есть похожие вещи")).toBeNull();
});

test("brand collections keep the selected order and only offer the seller's wardrobe", async () => {
  const initial = ["red", "blue"].map((id) => ({ id, title: id } as Card));
  render(<LookEditor collection username="spring" open initial={initial} onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.queryByText("Весь сайт")).toBeNull();
  expect(screen.queryByText("Избранное")).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Весна" } });
  fireEvent.click(screen.getByText("Создать коллекцию"));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/looks", { body: { isCollection: true, title: "Весна", listingIds: ["red", "blue"] } }));
});
