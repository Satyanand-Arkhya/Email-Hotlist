import { DashboardScreen } from "@/components/admin/dashboard-screen";
import { requireUser } from "@/server/auth/current-user";

export const metadata = { title: "Dashboard · Arkhya Tech Email Portal" };

export default async function AdminDashboardScreenPage() {
  await requireUser("ADMIN");
  return <DashboardScreen />;
}
