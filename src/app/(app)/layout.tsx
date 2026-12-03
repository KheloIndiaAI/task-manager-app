import { AppProvider } from "@/components/app-provider";
import { Shell } from "@/components/shell";
import { todayISO } from "@/lib/dates";
import { getSheetFormat, listAllEngagements, listAllTasks, listNotes } from "@/lib/storage";

// Tasks, notes and engagements are read on every request, so this must never be cached.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [tasks, notes, engagements, sheetFormat] = await Promise.all([
    listAllTasks(),
    listNotes(),
    listAllEngagements(),
    getSheetFormat(),
  ]);
  return (
    <AppProvider
      initialTasks={tasks}
      initialNotes={notes}
      initialEngagements={engagements}
      initialSheetFormat={sheetFormat}
      initialToday={todayISO()}
      authEnabled={Boolean(process.env.APP_PASSWORD)}
    >
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
