import type { Metadata } from "next";
import { EnhanceView } from "@/components/enhance-view";

export const metadata: Metadata = { title: "Enhance image" };

export default function EnhancePage() {
  return <EnhanceView />;
}
