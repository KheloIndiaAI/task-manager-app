import { expect, it } from "vitest";
import { safePath } from "./safe-path";

it("keeps paths on this site", () => {
  expect(safePath("/tasks?view=board")).toBe("/tasks?view=board");
});

it.each([
  null,
  "",
  "https://evil.example",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/.//evil.example",
  "javascript:alert(1)",
])("sends %j home", (next) => {
  expect(safePath(next)).toBe("/engagement");
});
