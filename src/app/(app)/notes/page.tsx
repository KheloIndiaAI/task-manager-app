import type { Metadata } from "next";
import { NotesView } from "@/components/notes-view";

export const metadata: Metadata = { title: "Notes" };

export default function NotesPage() {
  return <NotesView />;
}
