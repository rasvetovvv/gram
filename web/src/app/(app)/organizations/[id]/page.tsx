import { OrganizationsView } from "@/components/organizations/organizations-view";

export const metadata = { title: "Organization" };
export default async function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrganizationsView organizationId={id} />;
}
