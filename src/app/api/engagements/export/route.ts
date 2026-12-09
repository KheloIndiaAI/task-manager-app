import { NextRequest, NextResponse } from "next/server";
import { clockAt, todayISO } from "@/lib/dates";
import { engagementDocx } from "@/lib/engagement-docx";
import { engagementImage } from "@/lib/engagement-image";
import { engagementPdf, fitSheetForFile } from "@/lib/engagement-pdf";
import { sheetContent } from "@/lib/engagement-sheet";
import { getSheetFormat, listEngagements } from "@/lib/storage";

const FORMATS = {
  pdf: { render: engagementPdf, type: "application/pdf" },
  docx: {
    render: engagementDocx,
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  png: { render: engagementImage, type: "image/png" },
};

const isFormat = (format: string | null): format is keyof typeof FORMATS => Boolean(format && Object.hasOwn(FORMATS, format));

export async function GET(req: NextRequest) {
  const format = req.nextUrl.searchParams.get("format");
  if (!isFormat(format)) {
    return NextResponse.json({ error: "format must be pdf, docx or png" }, { status: 400 });
  }
  const today = todayISO();
  const [engagements, sheetFormat] = await Promise.all([listEngagements(), getSheetFormat()]);
  // The file has what the sheet on screen has, without what is complete or long over.
  const sheet = fitSheetForFile(sheetContent(engagements, sheetFormat, today, clockAt()));
  const name = `Engagement ${today.split("-").reverse().join(".")}.${format}`;
  return new NextResponse(await FORMATS[format].render(sheet), {
    headers: {
      "Content-Type": FORMATS[format].type,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
