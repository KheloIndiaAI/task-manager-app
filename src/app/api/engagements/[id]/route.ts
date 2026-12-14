import { after, NextRequest, NextResponse } from "next/server";
import { purgeEngagement, recordSheet, rememberPeopleOf, updateEngagement } from "@/lib/storage";
import { formatZodError, patchEngagementSchema } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "engagement not found" }, { status: 404 });

export async function PATCH(req: NextRequest, { params }: Context) {
  const parsed = patchEngagementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const { id } = await params;
  const engagement = await updateEngagement(id, parsed.data);
  if (engagement) await rememberPeopleOf([{ id, patch: parsed.data }]);
  after(() => recordSheet());
  return engagement ? NextResponse.json({ engagement }) : notFound();
}

/** Moves the engagement to "Recently deleted", or removes it for good with ?permanent=1. */
export async function DELETE(req: NextRequest, { params }: Context) {
  const { id } = await params;
  after(() => recordSheet());
  if (req.nextUrl.searchParams.get("permanent") === "1") {
    return (await purgeEngagement(id)) ? NextResponse.json({ ok: true }) : notFound();
  }
  const engagement = await updateEngagement(id, { deletedAt: new Date().toISOString() });
  return engagement ? NextResponse.json({ engagement }) : notFound();
}
