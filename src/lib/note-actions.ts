import { extractTasks, GroqError } from "./groq";
import { createTasks, getNote, updateNote } from "./storage";
import { blankTask } from "./task-logic";
import type { Level, Note, Task } from "./types";

/** Runs the AI on a saved note. A failure is recorded on the note, so the text is never lost. */
export async function findTasksInNote(note: Note): Promise<Note | null> {
  try {
    const { summary, suggestions } = await extractTasks(note.transcript);
    return updateNote(note.id, {
      summary,
      suggestions,
      error: null,
      status: suggestions.length > 0 ? "review" : "sorted",
    });
  } catch (err) {
    console.error("[notes] finding tasks failed:", err);
    const error = err instanceof GroqError ? err.message : "Finding tasks didn't work. Try again in a moment.";
    return updateNote(note.id, { status: "failed", error });
  }
}

export interface AcceptedSuggestion {
  id: string;
  title: string;
  dueDate: string | null;
  priority: Level;
  urgency: Level;
  owners: string[];
}

/** Turns the ticked suggestions into tasks and drops the rest. */
export async function reviewNote(
  id: string,
  accepted: AcceptedSuggestion[]
): Promise<{ note: Note; tasks: Task[] } | null> {
  const note = await getNote(id);
  if (!note) return null;

  const waiting = new Map(note.suggestions.map((suggestion) => [suggestion.id, suggestion]));
  const chosen = accepted.filter((item) => waiting.has(item.id));

  // Cleared first, so a repeated request finds nothing left to add.
  await updateNote(id, { suggestions: [], status: "sorted" });

  const newTasks = chosen.map((item) => {
    const original = waiting.get(item.id)!;
    return {
      ...blankTask(item.title),
      description: original.description,
      dueDate: item.dueDate,
      priority: item.priority,
      statedUrgency: item.urgency,
      owners: item.owners,
      noteId: id,
      sourceQuote: original.sourceQuote,
      reason: item.priority === original.priority ? original.reason : null,
    };
  });

  let tasks: Task[];
  try {
    tasks = await createTasks(newTasks);
  } catch (err) {
    await updateNote(id, { suggestions: note.suggestions, status: note.status });
    throw err;
  }
  const updated = await updateNote(id, { taskIds: [...note.taskIds, ...tasks.map((task) => task.id)] });
  return updated && { note: updated, tasks };
}
