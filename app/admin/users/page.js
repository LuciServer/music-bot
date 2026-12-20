import { redirect } from "next/navigation";
import AdminUsersPage from "../../components/AdminUsersPage";
import { requirePageUser } from "../../../lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requirePageUser();
  if (user.role !== "admin") redirect("/");
  return <AdminUsersPage />;
}
