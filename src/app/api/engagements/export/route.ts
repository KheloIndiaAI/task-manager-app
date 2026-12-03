import { NextRequest, NextResponse } from "next/server";
import { nowMinutes, todayISO } from "@/lib/dates";
import { engagementDocx } from "@/lib/engagement-docx";
import { engagementPdf } from "@/lib/engagement-pdf";
import { buildSheet } from "@/lib/engagement-sheet";
import { listEngagements } from "@/lib/storage";

const FORMATS = {
  pdf: { render: engagementPdf, type: "application/pdf" },
  docx: {
    render: engagementDocx,
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
};

export async function GET(req: NextRequest) {
  const format = req.nextUrl.searchParams.get("format");
  if (format !== "pdf" && format !== "docx") {
    return NextResponse.json({ error: "format must be pdf or docx" }, { status: 400 });
  }
  const today = todayISO();
  const sheet = buildSheet(await listEngagements(), today, nowMinutes());
  const name = `Engagement ${today.split("-").reverse().join(".")}.${format}`;
  return new NextResponse(await FORMATS[format].render(sheet), {
    headers: {
      "Content-Type": FORMATS[format].type,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
