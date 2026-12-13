import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test } from "vitest";
import { ModeSwap } from "./mode-swap";
import { Nefuda } from "./shop/nefuda";

afterEach(cleanup);

const feed = (price: number) => (
  <ModeSwap mode="feed"><Nefuda>{price} BYN</Nefuda></ModeSwap>
);

test("hydration and price updates leave the server-rendered tag visible", () => {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(feed(131));
  const tag = container.querySelector("svg");
  const view = render(feed(131), { container, hydrate: true });
  expect(container.querySelector(".mode-in-feed")).toBeNull();
  view.rerender(feed(119));
  expect(container.querySelector("svg")).toBe(tag);
  expect(container.querySelector(".mode-in-feed")).toBeNull();
  expect(container.textContent).toBe("119 BYN");
});

test("loading the feed skips the entrance, switching modes still animates both ways", () => {
  const view = render(<div>Loading</div>);
  view.rerender(feed(131));
  expect(view.container.querySelector(".mode-in-feed")).toBeNull();
  view.rerender(<ModeSwap mode="swipe">Swipe</ModeSwap>);
  expect(view.container.querySelector(".mode-in-deck")).toBeTruthy();
  view.rerender(feed(131));
  expect(view.container.querySelector(".mode-in-feed")).toBeTruthy();
});
