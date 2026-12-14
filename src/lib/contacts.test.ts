import { describe, expect, it } from "vitest";
import {
  findEmails,
  findPhones,
  formatPhone,
  meetingMessage,
  mergeContacts,
  normalizePhone,
  searchContacts,
  toPerson,
  whatsappLink,
  type Contact,
} from "./contacts";

// Made-up people and numbers only.
const NOW = "2026-12-14T08:00:00.000Z";

const contact = (fields: Partial<Contact>): Contact => ({
  id: crypto.randomUUID(),
  name: "Anil Mehta",
  role: "",
  phones: [],
  emails: [],
  engagementIds: [],
  deletedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...fields,
});

describe("phone numbers", () => {
  it("adds India's code to a number without one", () => {
    for (const raw of ["+91 98765 43210", "98765 43210", "098765-43210", "9876543210", "0091 98765 43210", "(+91) 98765 43210"]) {
      expect(normalizePhone(raw)).toBe("919876543210");
    }
  });

  it("keeps another country's code, and refuses what is too short or long", () => {
    expect(normalizePhone("+44 20 7946 0958")).toBe("442079460958");
    expect(normalizePhone("1030")).toBeNull();
    expect(normalizePhone("1234567890123456")).toBeNull();
  });

  it("shows an Indian mobile in two groups of five", () => {
    expect(formatPhone("919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("442079460958")).toBe("+442079460958");
  });

  it("finds numbers in a note, but not dates or times", () => {
    expect(findPhones("+91 98765 43210 Anil Mehta. Alt 91234-56789. Meet on 15-12-2026 at 1030")).toEqual(["919876543210", "919123456789"]);
    expect(findPhones("Meeting on 2026-12-15 at 10:30")).toEqual([]);
  });

  it("finds email addresses", () => {
    expect(findEmails("Write to Anil.Mehta@Example.org or desk@example.gov.in.")).toEqual(["anil.mehta@example.org", "desk@example.gov.in"]);
  });
});

describe("mergeContacts", () => {
  it("adds someone new", () => {
    const [added] = mergeContacts([], [{ name: " Anil  Mehta ", role: "Joint Secretary", phones: ["98765 43210"], engagementId: "m1" }], NOW);
    expect(added).toMatchObject({ name: "Anil Mehta", role: "Joint Secretary", phones: ["919876543210"], emails: [], engagementIds: ["m1"] });
  });

  it("keeps the same number as one person, gaining what is new", () => {
    const book = [contact({ phones: ["919876543210"], engagementIds: ["m1"] })];
    const changed = mergeContacts(book, [{ name: "A. Mehta", role: "Advisor", phones: ["+91 98765 43210"], emails: ["anil@example.org"], engagementId: "m2" }], NOW);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ id: book[0].id, name: "Anil Mehta", role: "Advisor", emails: ["anil@example.org"], engagementIds: ["m1", "m2"] });
  });

  it("matches by email address, whatever its capitals", () => {
    const book = [contact({ emails: ["anil@example.org"] })];
    expect(mergeContacts(book, [{ name: "Anil", emails: ["ANIL@example.org"], phones: ["9876543210"] }], NOW)[0]).toMatchObject({
      id: book[0].id,
      phones: ["919876543210"],
    });
  });

  it("changes nothing when nothing is new", () => {
    const book = [contact({ phones: ["919876543210"], role: "Advisor" })];
    expect(mergeContacts(book, [{ name: "Anil Mehta", phones: ["9876543210"] }], NOW)).toEqual([]);
  });

  it("keeps two people of the same name apart when their numbers differ", () => {
    const book = [contact({ phones: ["919876543210"] })];
    const [added] = mergeContacts(book, [{ name: "Anil Mehta", phones: ["9123456789"] }], NOW);
    expect(added.id).not.toBe(book[0].id);
  });

  it("gives a number to someone saved by name only, and to the same name on the same meeting", () => {
    const named = contact({ name: "Dr Anil Mehta" });
    expect(mergeContacts([named], [{ name: "Anil Mehta", phones: ["9876543210"] }], NOW)[0].id).toBe(named.id);
    const onMeeting = contact({ phones: ["919876543210"], engagementIds: ["m1"] });
    const [fixed] = mergeContacts([onMeeting], [{ name: "Anil Mehta", phones: ["9876543211"], engagementId: "m1" }], NOW);
    expect(fixed).toMatchObject({ id: onMeeting.id, phones: ["919876543210", "919876543211"] });
  });

  it("puts the same person twice in one go only once, and leaves deleted contacts alone", () => {
    const deleted = contact({ phones: ["919876543210"], deletedAt: NOW });
    const changed = mergeContacts([deleted], [
      { name: "Anil Mehta", phones: ["9876543210"] },
      { name: "Anil Mehta", phones: ["+91 98765 43210"], emails: ["anil@example.org"] },
    ], NOW);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ phones: ["919876543210"], emails: ["anil@example.org"] });
    expect(changed[0].id).not.toBe(deleted.id);
  });

  it("skips someone with no name, and numbers that aren't numbers", () => {
    expect(mergeContacts([], [{ name: "  ", phones: ["9876543210"] }], NOW)).toEqual([]);
    expect(mergeContacts([], [{ name: "Anil", phones: ["call me"] }], NOW)[0].phones).toEqual([]);
  });
});

describe("searchContacts", () => {
  const book = [
    contact({ name: "Anil Mehta", role: "Joint Secretary, Finance", phones: ["919876543210"], emails: ["anil@example.org"] }),
    contact({ name: "Priya Nair", role: "Director", phones: ["919123456789"], emails: ["priya@example.gov.in"] }),
  ];
  const names = (query: string, extra?: (contact: Contact) => string) => searchContacts(book, query, extra).map((item) => item.name);

  it("finds by name, designation or email, every word typed", () => {
    expect(names("anil")).toEqual(["Anil Mehta"]);
    expect(names("director")).toEqual(["Priya Nair"]);
    expect(names("example.gov")).toEqual(["Priya Nair"]);
    expect(names("mehta finance")).toEqual(["Anil Mehta"]);
    expect(names("mehta director")).toEqual([]);
    expect(names("")).toHaveLength(2);
  });

  it("finds a number however it is typed", () => {
    expect(names("98765 43210")).toEqual(["Anil Mehta"]);
    expect(names("+919876543210")).toEqual(["Anil Mehta"]);
    expect(names("3210")).toEqual(["Anil Mehta"]);
    expect(names("456")).toEqual(["Priya Nair"]);
  });

  it("finds by the meetings given for them", () => {
    expect(names("budget", (item) => (item.name === "Priya Nair" ? "Budget review" : ""))).toEqual(["Priya Nair"]);
  });
});

describe("WhatsApp", () => {
  it("opens a chat with the number and the message", () => {
    expect(whatsappLink("98765 43210", "Hello Anil, see you at 10:30?")).toBe("https://wa.me/919876543210?text=Hello%20Anil%2C%20see%20you%20at%2010%3A30%3F");
    expect(whatsappLink("+44 20 7946 0958")).toBe("https://wa.me/442079460958");
    expect(whatsappLink("not a number")).toBeNull();
  });

  it("writes a message about the meeting", () => {
    const entry = { subject: "Meeting with Anil Mehta", date: "2026-12-15", time: "10:30 AM", venue: "Secretariat" };
    expect(meetingMessage("Anil Mehta", entry)).toBe("Hello Anil Mehta, regarding Meeting with Anil Mehta on Tue 15 Dec at 10:30 AM (Secretariat): ");
    expect(meetingMessage("Anil Mehta", { ...entry, date: null, time: null, venue: "" })).toBe("Hello Anil Mehta, regarding Meeting with Anil Mehta: ");
    expect(meetingMessage("Anil Mehta")).toBe("Hello Anil Mehta, ");
  });

  it("writes a contact on a meeting with their first number and address", () => {
    expect(toPerson({ name: "Anil Mehta", role: "", phones: ["919876543210", "919123456789"], emails: [] })).toEqual({ name: "Anil Mehta", phone: "+91 98765 43210" });
  });
});
