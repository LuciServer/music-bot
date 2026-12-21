import { requirePageUser } from '@/lib/auth';
import SearchPage from './_components/search-page';

export const dynamic = 'force-dynamic';

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePageUser();
  const params = await searchParams;
  const raw = params.q;
  const q = Array.isArray(raw) ? raw[0] : raw;
  return <SearchPage q={String(q || '').trim()} />;
}
