import { describe, expect, it } from "vitest";
import { createNoteSchema, createTaskSchema, formatZodError, patchTaskSchema } from "./validation";

describe("createTaskSchema", () => {
  it("accepts a minimal valid task", () => {
    const result = createTaskSchema.safeParse({ title: "Buy milk" });
    expect(result.success).toBe(true);
  });

  it("rejects a missing title", () => {
    const result = createTaskSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it("rejects an empty/whitespace-only title", () => {
    expect(createTaskSchema.safeParse({ title: "   " }).success).toBe(false);
  });

  it("rejects an invalid priority value", () => {
    const result = createTaskSchema.safeParse({ title: "x", priority: "urgent!!" });
    expect(result.success).toBe(false);
  });

  it("rejects a malformed due date", () => {
    const result = createTaskSchema.safeParse({ title: "x", dueDate: "12/25/2026" });
    expect(result.success).toBe(false);
  });

  it("accepts a null due date", () => {
    const result = createTaskSchema.safeParse({ title: "x", dueDate: null });
    expect(result.success).toBe(true);
  });

  it("trims the title", () => {
    const result = createTaskSchema.safeParse({ title: "  Buy milk  " });
    expect(result.success && result.data.title).toBe("Buy milk");
  });
});

describe("patchTaskSchema", () => {
  it("rejects an empty patch", () => {
    expect(patchTaskSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a partial, single-field patch", () => {
    expect(patchTaskSchema.safeParse({ status: "done" }).success).toBe(true);
  });

  it("rejects an unknown status value", () => {
    expect(patchTaskSchema.safeParse({ status: "literally anything" }).success).toBe(false);
  });

  it("rejects a numeric priority", () => {
    expect(patchTaskSchema.safeParse({ priority: 12345 }).success).toBe(false);
  });
});

describe("createNoteSchema", () => {
  it("accepts a minimal transcript", () => {
    expect(createNoteSchema.safeParse({ transcript: "call the plumber" }).success).toBe(true);
  });

  it("rejects an empty transcript", () => {
    expect(createNoteSchema.safeParse({ transcript: "" }).success).toBe(false);
  });

  it("rejects an invalid source", () => {
    expect(createNoteSchema.safeParse({ transcript: "x", source: "carrier-pigeon" }).success).toBe(false);
  });

  it("rejects a non-URL audioUrl", () => {
    expect(createNoteSchema.safeParse({ transcript: "x", audioUrl: "not-a-url" }).success).toBe(false);
  });
});

describe("formatZodError", () => {
  it("joins field path and message", () => {
    const result = createTaskSchema.safeParse({});
    if (result.success) throw new Error("expected failure");
    expect(formatZodError(result.error)).toContain("title");
  });
});
