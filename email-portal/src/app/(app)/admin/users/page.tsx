import { UsersScreen } from "@/components/admin/users-screen";
import { requireUser } from "@/server/auth/current-user";

export const metadata = { title: "Users · Arkhya Tech Email Portal" };

export default async function UsersAdminPage() {
  await requireUser("ADMIN");
  return <UsersScreen />;
}
