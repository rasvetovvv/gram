import { GiftReleaseView } from "@/components/gifts/gift-release-view";

export default async function GiftReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GiftReleaseView id={id} />;
}
