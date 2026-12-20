import PlaylistView from "../../components/PlaylistView";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  return <PlaylistView id={id} add={String(query.add || "").trim()} />;
}
