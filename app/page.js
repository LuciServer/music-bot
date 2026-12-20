import SearchPage from "./components/SearchPage";
import { requirePageUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }) {
  await requirePageUser();
  const params = await searchParams;
  return <SearchPage q={String(params.q || "").trim()} />;
}
