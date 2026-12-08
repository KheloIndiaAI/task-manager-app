import { after } from "next/server";
import { AppProvider } from "@/components/app-provider";
import { Shell } from "@/components/shell";
import { todayISO } from "@/lib/dates";
import { getSheetFormat, listAllEngagements, listAllTasks, recordSheet } from "@/lib/storage";

// Tasks and engagements are read on every request, so this must never be cached.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [tasks, engagements, sheetFormat] = await Promise.all([listAllTasks(), listAllEngagements(), getSheetFormat()]);
  // So a day on which the app is only looked at has its sheet kept too.
  after(() => recordSheet());
  return (
    <AppProvider
      initialTasks={tasks}
      initialEngagements={engagements}
      initialSheetFormat={sheetFormat}
      initialToday={todayISO()}
      authEnabled={Boolean(process.env.APP_PASSWORD)}
    >
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
