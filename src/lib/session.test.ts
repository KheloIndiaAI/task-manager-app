import { describe, expect, it, vi } from "vitest";
import { createSessionToken, isValidSessionToken } from "./session";

describe("session tokens", () => {
  it("accepts a token signed with the matching secret", async () => {
    const token = await createSessionToken("correct-password");
    expect(await isValidSessionToken(token, "correct-password")).toBe(true);
  });

  it("rejects a token signed with a different secret", async () => {
    const token = await createSessionToken("correct-password");
    expect(await isValidSessionToken(token, "wrong-password")).toBe(false);
  });

  it("rejects a missing token", async () => {
    expect(await isValidSessionToken(undefined, "correct-password")).toBe(false);
  });

  it("rejects a malformed token", async () => {
    expect(await isValidSessionToken("not-a-real-token", "correct-password")).toBe(false);
  });

  it("rejects a tampered signature", async () => {
    const token = await createSessionToken("correct-password");
    const [expires] = token.split(".");
    const tampered = `${expires}.0000000000000000000000000000000000000000000000000000000000000000`;
    expect(await isValidSessionToken(tampered, "correct-password")).toBe(false);
  });

  it("rejects an expired token", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const token = await createSessionToken("correct-password");
    vi.setSystemTime(new Date("2026-02-15T00:00:00.000Z")); // 30+ days later
    expect(await isValidSessionToken(token, "correct-password")).toBe(false);
    vi.useRealTimers();
  });
});
