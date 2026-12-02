import type { Priority, Urgency } from "./types";

const GROQ_BASE = "https://api.groq.com/openai/v1";
const TRANSCRIBE_MODEL = "whisper-large-v3-turbo";
const CHAT_MODEL = "openai/gpt-oss-120b";

function apiKey(): string {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    throw new Error(
      "GROQ_API_KEY is not set. Get a free key at https://console.groq.com/keys and add it to .env.local"
    );
  }
  return key;
}

export async function transcribeAudio(
  file: Blob,
  filename: string
): Promise<string> {
  const form = new FormData();
  form.append("file", file, filename);
  form.append("model", TRANSCRIBE_MODEL);

  const res = await fetch(`${GROQ_BASE}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}` },
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Groq transcription failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { text: string };
  return data.text.trim();
}

export interface ExtractedTask {
  title: string;
  description: string;
  dueDate: string | null;
  priority: Priority;
  urgency: Urgency;
}

export interface ExtractionResult {
  summary: string;
  tasks: ExtractedTask[];
}

const VALID_LEVELS = new Set(["low", "medium", "high", "critical"]);

function coerceLevel(value: unknown, fallback: Priority | Urgency): Priority | Urgency {
  if (typeof value === "string" && VALID_LEVELS.has(value.toLowerCase())) {
    return value.toLowerCase() as Priority | Urgency;
  }
  return fallback;
}

/** Exported for unit testing — parses the model's raw JSON (or fenced-JSON) response. */
export function tryParseExtraction(raw: string): ExtractionResult | null {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1].trim();

  try {
    const parsed = JSON.parse(jsonText);
    const summary = typeof parsed.summary === "string" ? parsed.summary : "";
    const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    const tasks: ExtractedTask[] = rawTasks
      .filter((t: unknown) => t && typeof t === "object" && typeof (t as { title?: unknown }).title === "string")
      .map((t: Record<string, unknown>) => ({
        title: String(t.title).slice(0, 200),
        description: typeof t.description === "string" ? t.description : "",
        dueDate: typeof t.dueDate === "string" && t.dueDate ? t.dueDate : null,
        priority: coerceLevel(t.priority, "medium") as Priority,
        urgency: coerceLevel(t.urgency, "medium") as Urgency,
      }));
    return { summary, tasks };
  } catch {
    return null;
  }
}

/**
 * Summarizes free-form note text and extracts actionable tasks with
 * priority/urgency/due-date already assigned, using Groq's free Llama API.
 */
export async function extractSummaryAndTasks(transcript: string): Promise<ExtractionResult> {
  const today = new Date().toISOString().slice(0, 10);

  const system = `You are a task-management assistant. Given raw notes (possibly a transcript of spoken voice notes), you:
1. Write a concise 2-4 sentence summary of the notes.
2. Extract a list of concrete, actionable tasks mentioned or implied in the notes. Skip vague musings that are not actionable. If there are no actionable tasks, return an empty array.

For each task, decide:
- "dueDate": an ISO date (YYYY-MM-DD) if a deadline is stated or implied (resolve relative dates like "tomorrow" or "next Friday" using today's date: ${today}), otherwise null.
- "priority": how important the task is on its own merits — "low", "medium", "high", or "critical".
- "urgency": how time-sensitive it is — "low", "medium", "high", or "critical". A task due very soon or described with words like "ASAP"/"urgent" should be "high" or "critical" urgency even if its priority is lower.

Respond with ONLY a JSON object of this exact shape, no prose, no markdown fences:
{"summary": "...", "tasks": [{"title": "...", "description": "...", "dueDate": "YYYY-MM-DD" | null, "priority": "low|medium|high|critical", "urgency": "low|medium|high|critical"}]}`;

  const res = await fetch(`${GROQ_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: CHAT_MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: transcript },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Groq chat completion failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content ?? "";
  const parsed = tryParseExtraction(content);

  if (parsed) return parsed;

  // Fallback: if the model didn't return valid JSON, still surface something useful.
  return {
    summary: transcript.slice(0, 280),
    tasks: [],
  };
}

/** Used when the LLM is unavailable or a manual task is added without tags. */
export function fallbackPriorityUrgency(dueDate: string | null): { priority: Priority; urgency: Urgency } {
  if (!dueDate) return { priority: "medium", urgency: "low" };
  const days = Math.ceil((new Date(dueDate).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return { priority: "high", urgency: "critical" };
  if (days <= 2) return { priority: "high", urgency: "high" };
  if (days <= 7) return { priority: "medium", urgency: "medium" };
  return { priority: "medium", urgency: "low" };
}
