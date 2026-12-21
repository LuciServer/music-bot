import { requirePageUser } from '@/lib/auth';
import DownloadsPage from './_components/downloads-page';

export const dynamic = 'force-dynamic';

export default async function Page() {
  await requirePageUser();
  return <DownloadsPage />;
}
