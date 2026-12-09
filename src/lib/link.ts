export const LINK_LIMIT = 500;

/** What was typed or pasted as a full web link, "" for nothing, or null when it isn't one. */
export function tidyLink(text: string): string | null {
  const typed = text.trim();
  if (!typed) return "";
  if (/\s/.test(typed)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
    const web = url.protocol === "https:" || url.protocol === "http:";
    // "mailto:a@b.in" is not a link to open, and an address with a name and password in it is not one to trust.
    const plain = !url.username && !url.password;
    return web && plain && url.hostname.includes(".") && url.href.length <= LINK_LIMIT ? url.href : null;
  } catch {
    return null;
  }
}

const SERVICES: [RegExp, string][] = [
  [/(^|\.)zoom\.(us|com)$/, "Zoom"],
  [/^meet\.google\.com$/, "Google Meet"],
  [/(^|\.)teams\.(microsoft|live)\.com$/, "Microsoft Teams"],
  [/(^|\.)webex\.com$/, "Webex"],
  [/(^|\.)gotomeeting\.com$/, "GoToMeeting"],
  [/(^|\.)whereby\.com$/, "Whereby"],
  [/(^|\.)jit\.si$/, "Jitsi"],
];

/** The video service a link is for, or null for any other address. */
export function linkService(link: string): string | null {
  try {
    const host = new URL(link).hostname.toLowerCase();
    return SERVICES.find(([pattern]) => pattern.test(host))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The address without "https://" or a trailing slash, for showing. */
export const shortLink = (link: string): string => link.replace(/^https?:\/\//i, "").replace(/\/$/, "");
