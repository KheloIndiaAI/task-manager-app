import { listNotes, listTasks } from "@/lib/storage";
import { Dashboard } from "@/components/Dashboard";

// This page reads live task/note data on every request — never statically cache it.
export const dynamic = "force-dynamic";

export default async function Home() {
  const [tasks, notes] = await Promise.all([listTasks(), listNotes()]);
  return (
    <Dashboard
      initialTasks={tasks}
      initialNotes={notes}
      authEnabled={Boolean(process.env.APP_PASSWORD)}
    />
  );
}
