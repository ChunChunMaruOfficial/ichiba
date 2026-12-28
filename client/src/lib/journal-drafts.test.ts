import { expect, it } from "vitest";
import { articleErrors } from "./journal-drafts";

const valid = { rubric: "care", title: "я".repeat(10), description: "я".repeat(40), body: "я".repeat(1500) };

it("accepts the exact minimum and ignores trailing whitespace", () => {
  expect(articleErrors(valid)).toEqual({});
  expect(articleErrors({ ...valid, body: valid.body.slice(1) + "  \n" }).body).toContain("1499");
});

it("reports each invalid field in reading order", () => {
  expect(Object.keys(articleErrors({ rubric: "12", title: " ", description: "текст", body: "" }))).toEqual(["rubric", "title", "description", "body"]);
  expect(articleErrors({ ...valid, rubric: "Мой стиль" })).toEqual({});
});
