import { beforeEach, expect, it, vi } from "vitest";
import { addFromText, splitFooter } from "./engagement-capture";
import { extractTasks, GroqError, type PersonDraft } from "./groq";
import { listAllTasks, listContacts, listEngagements, saveSheetChange } from "./storage";

vi.mock("./groq", async (original) => ({ ...(await original<typeof import("./groq")>()), extractTasks: vi.fn() }));

const draft = {
  date: "2026-12-09",
  endDate: null as string | null,
  time: "04:00 PM" as string | null,
  subject: "Meeting with ED Finance",
  venue: "Shastri Bhawan",
  tone: "normal" as const,
  sourceQuote: "ED Finance at 4",
  footer: false,
  people: [] as PersonDraft[],
};

const found = (...engagements: (typeof draft)[]) =>
  vi.mocked(extractTasks).mockResolvedValue({ summary: "", suggestions: [], engagements, people: [] });

beforeEach(async () => {
  // Each test starts from an empty sheet.
  const live = await listEngagements();
  await saveSheetChange({ entries: live.map(({ id }) => ({ id, patch: { deletedAt: new Date().toISOString() } })) });
  vi.mocked(extractTasks).mockReset();
});

it("adds what it finds straight to the sheet, and keeps nothing else", async () => {
  vi.mocked(extractTasks).mockResolvedValue({
    summary: "A meeting and a to-do.",
    suggestions: [
      { id: "s1", title: "Send the agenda", description: "", dueDate: null, priority: "low", urgency: "low", owners: [], sourceQuote: null, reason: null },
    ],
    engagements: [draft],
    people: [],
  });
  const tasks = (await listAllTasks()).length;
  const { added, skipped } = await addFromText("ED Finance at 4 on the 9th, Shastri Bhawan. Send the agenda.");
  expect(added).toHaveLength(1);
  expect(skipped).toBe(0);
  const { people, ...fields } = draft;
  expect(added[0]).toMatchObject({ ...fields, contacts: people, noteId: null, deletedAt: null });
  expect(added[0]).not.toHaveProperty("people");
  expect((await listEngagements()).some((entry) => entry.id === added[0].id)).toBe(true);
  expect((await listAllTasks()).length).toBe(tasks);
});

it("adds nothing when there is nothing to add", async () => {
  found();
  expect(await addFromText("Buy milk")).toEqual({ added: [], skipped: 0, contacts: [] });
});

it("passes on the AI's own explanation of a failure", async () => {
  vi.mocked(extractTasks).mockRejectedValue(new GroqError("The AI is busy. Try again in a minute."));
  await expect(addFromText("Meeting at 4")).rejects.toThrow("The AI is busy");
});

it("keeps a stretch of days as one entry", async () => {
  found({ ...draft, date: "2026-12-26", endDate: "2026-12-30", time: null, subject: "Study visit", venue: "Bengaluru" });
  const { added } = await addFromText("26 to 30 Dec - Study visit to Bengaluru");
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({ date: "2026-12-26", endDate: "2026-12-30" });
});

it("leaves out a meeting that is already on the sheet, or listed twice in the same text", async () => {
  found(draft);
  await addFromText("ED Finance at 4 on the 9th");
  found({ ...draft, time: "4 PM", subject: "meeting with ED  Finance" }, { ...draft, subject: "Meeting with ED Infra" }, { ...draft, subject: "Meeting with ED Infra" });
  const { added, skipped } = await addFromText("ED Finance again, and ED Infra twice");
  expect(added.map((entry) => entry.subject)).toEqual(["Meeting with ED Infra"]);
  expect(skipped).toBe(2);
  // At another time or place, it is another meeting.
  found({ ...draft, time: "05:00 PM" }, { ...draft, venue: "VC" });
  expect((await addFromText("ED Finance at 5, and on VC")).added).toHaveLength(2);
});

it("puts lines that start with Footer in the footer as typed, without asking the AI about them", async () => {
  const { added } = await addFromText(
    "Footer Meeting to be Scheduled with - J&K Principal Secy : Postponed\nfooter: 26 to 30 Dec- Study visit of committee on estimates to Bengaluru"
  );
  expect(extractTasks).not.toHaveBeenCalled();
  expect(added.map(({ subject, footer, date, time }) => ({ subject, footer, date, time }))).toEqual([
    { subject: "Meeting to be Scheduled with - J&K Principal Secy : Postponed", footer: true, date: null, time: null },
    { subject: "26 to 30 Dec- Study visit of committee on estimates to Bengaluru", footer: true, date: null, time: null },
  ]);
  // The same footer line again is left out.
  expect(await addFromText("Footer - 26 to 30 Dec- Study visit of committee on estimates to Bengaluru")).toMatchObject({ skipped: 1 });
});

it("sends only the other lines to be read when footer lines are mixed in", async () => {
  found(draft);
  const { added } = await addFromText("ED Finance at 4 on the 9th\nFooter 22 Jan - Rodic Infra AI Conclave");
  expect(extractTasks).toHaveBeenCalledWith("ED Finance at 4 on the 9th");
  expect(added.map((entry) => entry.footer)).toEqual([false, true]);
});

it("finds footer lines however they are written", () => {
  expect(splitFooter("FOOTER – meeting with CEO\n• Footer: 22 Jan - Conclave\nFooters are fine\nMeeting at 4")).toEqual({
    footer: ["Meeting with CEO", "22 Jan - Conclave"],
    rest: "Footers are fine\nMeeting at 4",
  });
  // "Footer" on a line of its own covers the lines under it, up to an empty line.
  expect(splitFooter("Footer:\nMeeting with J&K Secy\n22 Jan - Conclave\n\nMeeting at 4")).toEqual({
    footer: ["Meeting with J&K Secy", "22 Jan - Conclave"],
    rest: "Meeting at 4",
  });
});

it("notes the people on their meeting and saves them to the contact book once", async () => {
  const person = { name: "Anil Mehta", role: "Retd IAS, Advisor to State Govt", phones: ["919876543210"], emails: [] };
  found({ ...draft, date: "2026-12-15", time: "10:30 AM", subject: "Meeting with Anil Mehta", venue: "", people: [person] });
  const first = await addFromText("+91 98765 43210 Anil Mehta Retd IAS Advisor to State Govt. He will come and meet tomorrow at 1030");
  expect(first.added[0].contacts).toEqual([{ name: "Anil Mehta", role: "Retd IAS, Advisor to State Govt", phone: "+91 98765 43210" }]);
  expect(first.contacts).toHaveLength(1);
  expect(first.contacts[0]).toMatchObject({ name: "Anil Mehta", phones: ["919876543210"], engagementIds: [first.added[0].id] });

  // The same note again adds no meeting and no second contact.
  const again = await addFromText("+91 98765 43210 Anil Mehta Retd IAS Advisor to State Govt. He will come and meet tomorrow at 1030");
  expect(again).toMatchObject({ added: [], skipped: 1, contacts: [] });
  const book = (await listContacts()).filter((contact) => contact.phones.includes("919876543210"));
  expect(book).toHaveLength(1);
});

it("saves people who come with no meeting", async () => {
  vi.mocked(extractTasks).mockResolvedValue({
    summary: "",
    suggestions: [],
    engagements: [],
    people: [{ name: "Priya Nair", role: "Director", phones: [], emails: ["priya@example.gov.in"] }],
  });
  const { added, contacts } = await addFromText("Priya Nair, Director, priya@example.gov.in");
  expect(added).toEqual([]);
  expect(contacts[0]).toMatchObject({ name: "Priya Nair", emails: ["priya@example.gov.in"], engagementIds: [] });
});
