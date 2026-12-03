import { describe, expect, it } from "vitest";
import {
  createEngagementSchema,
  createNoteSchema,
  createTaskSchema,
  formatZodError,
  patchEngagementSchema,
  patchTaskSchema,
  reviewNoteSchema,
} from "./validation";

describe("createTaskSchema", () => {
  it("accepts a minimal task and trims the title", () => {
    expect(createTaskSchema.parse({ title: "  Buy milk  ", dueDate: null }).title).toBe("Buy milk");
  });

  it.each([
    {},
    { title: "   " },
    { title: "x", priority: "urgent!!" },
    { title: "x", dueDate: "12/25/2026" },
    { title: "x", dueDate: "2026-02-30" },
    { title: "x", repeat: "hourly" },
  ])("rejects %j", (input) => {
    expect(createTaskSchema.safeParse(input).success).toBe(false);
  });
});

describe("patchTaskSchema", () => {
  it("accepts one field, and restoring", () => {
    expect(patchTaskSchema.safeParse({ status: "done" }).success).toBe(true);
    expect(patchTaskSchema.safeParse({ deletedAt: null }).success).toBe(true);
  });

  it.each([{}, { status: "anything" }, { priority: 5 }, { deletedAt: "2026-01-01" }])("rejects %j", (input) => {
    expect(patchTaskSchema.safeParse(input).success).toBe(false);
  });
});

describe("notes", () => {
  it("defaults to a typed note that looks for tasks", () => {
    expect(createNoteSchema.parse({ transcript: "call" })).toEqual({
      transcript: "call",
      source: "typed",
      findTasks: true,
    });
  });

  it("rejects an empty or oversized note", () => {
    expect(createNoteSchema.safeParse({ transcript: " " }).success).toBe(false);
    expect(createNoteSchema.safeParse({ transcript: "x".repeat(60_001) }).success).toBe(false);
  });

  it("allows accepting nothing", () => {
    expect(reviewNoteSchema.safeParse({ accepted: [] }).success).toBe(true);
  });
});

describe("createEngagementSchema", () => {
  it("accepts a minimal engagement and trims the subject", () => {
    expect(createEngagementSchema.parse({ subject: "  Review meeting  " }).subject).toBe("Review meeting");
  });

  it.each([{}, { subject: "   " }, { subject: "x", date: "12/25/2026" }, { subject: "x", tone: "urgent" }])(
    "rejects %j",
    (input) => {
      expect(createEngagementSchema.safeParse(input).success).toBe(false);
    }
  );
});

describe("patchEngagementSchema", () => {
  it("accepts one field, and restoring", () => {
    expect(patchEngagementSchema.safeParse({ venue: "Room 2" }).success).toBe(true);
    expect(patchEngagementSchema.safeParse({ deletedAt: null }).success).toBe(true);
  });

  it.each([{}, { tone: "anything" }, { deletedAt: "2026-01-01" }])("rejects %j", (input) => {
    expect(patchEngagementSchema.safeParse(input).success).toBe(false);
  });
});

it("names the field in an error message", () => {
  const result = createTaskSchema.safeParse({});
  expect(result.success ? "" : formatZodError(result.error)).toContain("title");
});
