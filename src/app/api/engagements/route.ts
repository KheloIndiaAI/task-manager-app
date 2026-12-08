import { after, NextRequest, NextResponse } from "next/server";
import { blankEngagement } from "@/lib/engagement-logic";
import {
  createEngagements,
  getSheetFormat,
  listAllEngagements,
  listEngagements,
  recordSheet,
  saveSheetChange,
} from "@/lib/storage";
import { createEngagementSchema, formatZodError, sheetChangeSchema } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const all = req.nextUrl.searchParams.has("deleted");
  const [engagements, sheet] = await Promise.all([all ? listAllEngagements() : listEngagements(), getSheetFormat()]);
  return NextResponse.json({ engagements, sheet });
}

/** Saves one edit made on the sheet, which can touch several entries at once. */
export async function PATCH(req: NextRequest) {
  const parsed = sheetChangeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  await saveSheetChange(parsed.data);
  after(() => recordSheet());
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const parsed = createEngagementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const [engagement] = await createEngagements([{ ...blankEngagement(parsed.data.subject), ...parsed.data }]);
  after(() => recordSheet());
  return NextResponse.json({ engagement }, { status: 201 });
}
