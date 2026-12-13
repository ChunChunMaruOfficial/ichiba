import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ItemPhoto } from "./item-photo";

afterEach(cleanup);
const cover = { width: 400, height: 500, urls: { s: "/s.webp", m: "/m.webp", l: "/l.webp" } };
const card = { title: "Худи", status: "PUBLISHED" as const, cover };
const image = () => screen.getByRole("img", { name: card.title });

test("only hidden covers are blurred and stamped, including while loading", () => {
  const view = render(<ItemPhoto card={{ ...card, status: "HIDDEN" }} />);
  expect(screen.getByText("СКРЫТО")).toBeTruthy();
  fireEvent.load(image());
  expect(image().className).toContain("blur-");
  expect(screen.getAllByText("СКРЫТО")).toHaveLength(1);
  view.rerender(<ItemPhoto card={card} />);
  expect(screen.queryByText("СКРЫТО")).toBeNull();
  expect(image().className).not.toContain("blur-");
});

test("a pending lazy image stays behind the skeleton until load", async () => {
  const view = render(<ItemPhoto card={card} />);
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(view.container.querySelector(".item-placeholder")).toBeTruthy();
  expect(screen.queryByText("Нет фото")).toBeNull();
  fireEvent.load(image());
  expect(view.container.querySelector(".item-placeholder")).toBeNull();
});

test("tries other sizes on error and resets for a new cover", () => {
  const view = render(<ItemPhoto card={card} />);
  fireEvent.error(image());
  expect(image().getAttribute("src")).toBe("/s.webp");
  expect(image().hasAttribute("srcset")).toBe(false);
  expect(view.container.querySelector(".item-placeholder")).toBeTruthy();
  fireEvent.error(image());
  expect(image().getAttribute("src")).toBe("/l.webp");
  fireEvent.error(image());
  expect(screen.getByLabelText("Фото недоступно")).toBeTruthy();
  view.rerender(<ItemPhoto card={{ ...card, cover: { ...cover, urls: { ...cover.urls, m: "/new.webp" } } }} />);
  expect(image().getAttribute("src")).toBe("/new.webp");
  fireEvent.load(image());
  expect(view.container.querySelector(".item-placeholder")).toBeNull();
});
