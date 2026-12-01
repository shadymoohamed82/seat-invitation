import GeneralLinkForm from "@/components/GeneralLinkForm";

export const dynamic = "force-dynamic";

export default async function GeneralInvitePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return <GeneralLinkForm eventId={eventId} />;
}
