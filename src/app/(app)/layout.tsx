import { AppProvider } from "@/components/app-provider";
import { Shell } from "@/components/shell";
import { todayISO } from "@/lib/dates";
import { listAllTasks, listNotes } from "@/lib/storage";

// Tasks and notes are read on every request, so this must never be cached.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [tasks, notes] = await Promise.all([listAllTasks(), listNotes()]);
  return (
    <AppProvider
      initialTasks={tasks}
      initialNotes={notes}
      initialToday={todayISO()}
      authEnabled={Boolean(process.env.APP_PASSWORD)}
    >
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
