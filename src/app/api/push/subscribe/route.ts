import { NextRequest, NextResponse } from "next/server";
import { savePushSubscription } from "@/lib/storage";
import { pushSubscriptionSchema, formatZodError } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const parsed = pushSubscriptionSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const record = await savePushSubscription(parsed.data);
  return NextResponse.json({ ok: true, id: record.id }, { status: 201 });
}
