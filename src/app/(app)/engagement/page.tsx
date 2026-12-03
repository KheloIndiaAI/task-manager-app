import type { Metadata } from "next";
import { EngagementView } from "@/components/engagement-view";

export const metadata: Metadata = { title: "Engagement" };

export default function EngagementPage() {
  return <EngagementView />;
}
