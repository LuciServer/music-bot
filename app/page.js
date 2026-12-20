import SearchPage from "./components/SearchPage";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }) {
  const params = await searchParams;
  return <SearchPage q={String(params.q || "").trim()} />;
}
