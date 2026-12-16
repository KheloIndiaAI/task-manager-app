import { describe, expect, it } from "vitest";
import { missingStandingMeetings } from "./standing-meetings";

const dates = (today: string, onRecord: string[] = []) => missingStandingMeetings(new Set(onRecord), today).map((meeting) => meeting.date);

describe("weekly meetings", () => {
  it("are on every Wednesday up to the end of January", () => {
    expect(dates("2026-12-16")).toEqual([
      "2026-12-16",
      "2026-12-23",
      "2026-12-30",
      "2027-01-06",
      "2027-01-13",
      "2027-01-20",
      "2027-01-27",
    ]);
  });

  it("are the League Committee on VC at 7 PM", () => {
    const [meeting] = missingStandingMeetings(new Set(), "2026-12-16");
    expect(meeting).toMatchObject({ subject: "League Committee", venue: "VC", time: "07:00 PM", footer: false, deletedAt: null });
  });

  it("are not added for days gone by", () => {
    expect(dates("2027-01-14")).toEqual(["2027-01-20", "2027-01-27"]);
    expect(dates("2027-02-01")).toEqual([]);
  });

  it("are not added again once on record, however they were changed", () => {
    expect(dates("2027-01-14", ["league-committee-2027-01-20"])).toEqual(["2027-01-27"]);
  });
});
