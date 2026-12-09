import { describe, expect, it } from "vitest";
import { linkService, shortLink, tidyLink } from "./link";

describe("tidyLink", () => {
  it("accepts web links, adding https when it is left off", () => {
    expect(tidyLink("  https://meet.google.com/abc-defg-hij ")).toBe("https://meet.google.com/abc-defg-hij");
    expect(tidyLink("zoom.us/j/12345?pwd=x")).toBe("https://zoom.us/j/12345?pwd=x");
    expect(tidyLink("http://example.in/room")).toBe("http://example.in/room");
  });

  it("treats nothing as no link, and refuses anything else", () => {
    expect(tidyLink("   ")).toBe("");
    for (const bad of ["hello there", "javascript:alert(1)", "mailto:a@b.in", "ftp://example.com/x", "localhost", "https://", "a".repeat(600) + ".com"]) {
      expect(tidyLink(bad)).toBeNull();
    }
  });
});

describe("link names", () => {
  it("names the video service", () => {
    expect(linkService("https://us02web.zoom.us/j/1")).toBe("Zoom");
    expect(linkService("https://meet.google.com/abc")).toBe("Google Meet");
    expect(linkService("https://teams.microsoft.com/l/meetup-join/x")).toBe("Microsoft Teams");
    expect(linkService("https://example.com/room")).toBeNull();
    expect(shortLink("https://example.com/room/")).toBe("example.com/room");
  });
});
