import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import AdminUsersPage from './_components/admin-users-page';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const user = await requirePageUser();
  if (user.role !== 'admin') redirect('/');
  return <AdminUsersPage />;
}
