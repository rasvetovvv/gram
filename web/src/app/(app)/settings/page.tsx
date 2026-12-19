import type { Metadata } from "next";
import { AccountSettingsView } from "@/components/settings/account-settings-view";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <AccountSettingsView />;
}
