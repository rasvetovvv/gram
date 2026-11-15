import { ForbesView } from "@/components/forbes/forbes-view";

export const metadata = { title: "Forbes" };

export default async function ForbesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <ForbesView initialTab={tab === "race" ? "race" : "fortune"} />;
}
