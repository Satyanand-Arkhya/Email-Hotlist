import { AdminStatusScreen } from "@/components/admin/admin-status-screen";
import { requireUser } from "@/server/auth/current-user";

export const metadata = { title: "Status · Arkhya Tech Email Portal" };

export default async function AdminAdminStatusScreenPage() {
  await requireUser("ADMIN");
  return <AdminStatusScreen />;
}
