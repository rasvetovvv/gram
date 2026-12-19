import type { Metadata } from "next";
import { PassView } from "@/components/pass/pass-view";

export const metadata: Metadata = { title: "Winter Pass" };

export default function PassPage() {
  return <PassView />;
}
