import { expect, it } from "vitest";
import { safeNext } from "./next-path";

it("preserves the application kind and search parameters", () => {
  const path = "/sellers/apply?kind=CATALOG&q=a%20b#form";
  expect(safeNext(path)).toBe(path);
});

it.each(["", "//host", "/\\evil.com", "/%2f%2f", "/..//host", "/%2e%2e//host", "javascript:alert(1)", "/ a", "/a\n", "/%5c"])("rejects %j", (path) => {
  expect(safeNext(path)).toBeNull();
});
