import { AdminListsScreen } from "@/components/admin/admin-lists-screen";
import { requireUser } from "@/server/auth/current-user";

export const metadata = { title: "Mailing lists · Arkhya Tech Email Portal" };

export default async function AdminAdminListsScreenPage() {
  await requireUser("ADMIN");
  return <AdminListsScreen />;
}
