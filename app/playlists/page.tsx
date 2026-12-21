import { requirePageUser } from '@/lib/auth';
import PlaylistsPage from './_components/playlists-page';

export const dynamic = 'force-dynamic';

export default async function Page() {
  await requirePageUser();
  return <PlaylistsPage />;
}
