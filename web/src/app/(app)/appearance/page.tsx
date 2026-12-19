import type { Metadata } from "next";
import { SiteSettingsView } from "@/components/settings/site-settings-view";

export const metadata: Metadata = { title: "Appearance" };

export default function AppearancePage() {
  return <SiteSettingsView />;
}
