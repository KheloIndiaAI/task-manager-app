import type { Engagement, Person } from "./types";

export const PERSON_LIMITS = { name: 100, role: 120, phone: 40, email: 120 } as const;

/** Trims every field, drops the empty ones, and drops people with nothing filled in. */
export function tidyPeople(people: Person[]): Person[] {
  return people.flatMap((person) => {
    const [name, role, phone, email] = (["name", "role", "phone", "email"] as const).map((key) =>
      (person[key] ?? "").replace(/\s+/g, " ").trim().slice(0, PERSON_LIMITS[key])
    );
    const called = name || phone || email || role;
    if (!called) return [];
    return [{ name: called, ...(role && name && { role }), ...(phone && { phone }), ...(email && { email }) }];
  });
}

/** "Mr Sharma, Ms Rao; Anil" or one name to a line. */
export const readNames = (text: string): Person[] => tidyPeople(text.split(/[,;\n]/).map((name) => ({ name })));

/** Everyone written on any meeting, once each, with the latest of what is known about them. */
export function directory(engagements: Engagement[]): Person[] {
  const known = new Map<string, Person>();
  for (const entry of [...engagements].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
    for (const person of [...(entry.contacts ?? []), ...(entry.attendees ?? [])]) {
      const key = person.name.toLowerCase();
      known.set(key, { ...known.get(key), ...person });
    }
  }
  return [...known.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const peopleCount = (entry: Engagement): number => (entry.contacts?.length ?? 0) + (entry.attendees?.length ?? 0);
