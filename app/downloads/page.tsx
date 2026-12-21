import DownloadsPage from "../components/DownloadsPage";
import { requirePageUser } from "../../lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePageUser();
  return <DownloadsPage />;
}
