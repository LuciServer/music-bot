import PlaylistView from "../../components/PlaylistView";
import { requirePageUser } from "../../../lib/auth";

export const dynamic = "force-dynamic";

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
  return (
    <PlaylistView
      id={id}
      add={String(add || "").trim()}
      isAdmin={user.role === "admin"}
    />
  );
}
