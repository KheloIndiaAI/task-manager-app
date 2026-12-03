import { NextRequest, NextResponse } from "next/server";
import { blankEngagement } from "@/lib/engagement-logic";
import { createEngagements, listAllEngagements, listEngagements } from "@/lib/storage";
import { createEngagementSchema, formatZodError } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const all = req.nextUrl.searchParams.has("deleted");
  return NextResponse.json({ engagements: await (all ? listAllEngagements() : listEngagements()) });
}

export async function POST(req: NextRequest) {
  const parsed = createEngagementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const [engagement] = await createEngagements([{ ...blankEngagement(parsed.data.subject), ...parsed.data }]);
  return NextResponse.json({ engagement }, { status: 201 });
}
