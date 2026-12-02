import { NextRequest, NextResponse } from "next/server";
import { deletePushSubscriptionByEndpoint } from "@/lib/storage";
import { pushUnsubscribeSchema, formatZodError } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const parsed = pushUnsubscribeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  await deletePushSubscriptionByEndpoint(parsed.data.endpoint);
  return NextResponse.json({ ok: true });
}
