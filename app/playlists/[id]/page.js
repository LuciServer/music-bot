import PlaylistView from "../../components/PlaylistView";
import { requirePageUser } from "../../../lib/auth";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }) {
  await requirePageUser();
  const { id } = await params;
  const query = await searchParams;
  return <PlaylistView id={id} add={String(query.add || "").trim()} />;
}
