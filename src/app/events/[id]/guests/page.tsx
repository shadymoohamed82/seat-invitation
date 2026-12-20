import { redirect } from "next/navigation";

/**
 * Transform3: the guest manager lives inside the Guests room of
 * the occasion. This old standalone address redirects there —
 * bookmarks and shared links keep working, one home only.
 */
export default async function GuestsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/events/${encodeURIComponent(id)}#place-guests`);
}
