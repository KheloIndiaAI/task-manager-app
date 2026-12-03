import { NextRequest, NextResponse } from "next/server";
import { purgeEngagement, updateEngagement } from "@/lib/storage";
import { formatZodError, patchEngagementSchema } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "engagement not found" }, { status: 404 });

export async function PATCH(req: NextRequest, { params }: Context) {
  const parsed = patchEngagementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const engagement = await updateEngagement((await params).id, parsed.data);
  return engagement ? NextResponse.json({ engagement }) : notFound();
}

/** Moves the engagement to "Recently deleted", or removes it for good with ?permanent=1. */
export async function DELETE(req: NextRequest, { params }: Context) {
  const { id } = await params;
  if (req.nextUrl.searchParams.get("permanent") === "1") {
    return (await purgeEngagement(id)) ? NextResponse.json({ ok: true }) : notFound();
  }
  const engagement = await updateEngagement(id, { deletedAt: new Date().toISOString() });
  return engagement ? NextResponse.json({ engagement }) : notFound();
}
