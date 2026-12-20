import SearchPage from "./components/SearchPage";
import { requirePageUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePageUser();
  const params = await searchParams;
  const raw = params.q;
  const q = Array.isArray(raw) ? raw[0] : raw;
  return <SearchPage q={String(q || "").trim()} />;
}
