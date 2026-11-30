import { GiftAuctionView } from "@/components/gifts/gift-auction-view";

export default async function GiftAuctionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GiftAuctionView id={id} />;
}
