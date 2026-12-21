import PlaylistView from './_components/playlist-view';
import { requirePageUser } from '@/lib/auth';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser();
  const { id } = await params;
  const query = await searchParams;
  const raw = query.add;
  const add = Array.isArray(raw) ? raw[0] : raw;
  let canShare = false;
  if (user.role === 'admin') {
    const db = await getDb();
    canShare =
      (await db
        .collection('users')
        .countDocuments({ role: { $ne: 'admin' } })) > 0;
  }
  return (
    <PlaylistView
      id={id}
      add={String(add || '').trim()}
      isAdmin={user.role === 'admin'}
      canShare={canShare}
    />
  );
}
