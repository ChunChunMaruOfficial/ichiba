import { expect, test } from "vitest";
import { categoryLinks, type LandingData } from "./landing";

test.each<[string, LandingData["gender"], string]>([
  ["c/jeans", null, "c/jeans/straight"],
  ["c/jeans/straight", null, "c/jeans/wide"],
  ["c/women/jeans", "FEMALE", "c/women/jeans/wide"],
  ["c/men/jeans/wide", "MALE", "c/men/jeans/slim"],
  ["brands/abc/jeans", null, "brands/abc/jeans/wide"],
  ["brands/abc/jeans/wide", null, "brands/abc/jeans/slim"],
])("category chips on %s stay in the same catalogue", (path, gender, expected) => {
  const paths = [expected, "brands/other/jeans", "brands/abc",
    gender === "FEMALE" ? "c/men/jeans" : "c/women/jeans"];
  const links = paths.map(path => ({ title: path, links: [{ path, name: path, count: 1 }] }));
  expect(categoryLinks({ path, gender, links }).map(link => link.path)).toEqual([expected]);
});
