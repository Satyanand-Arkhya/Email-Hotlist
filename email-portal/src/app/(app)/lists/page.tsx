import { MyListsScreen } from "@/components/lists/my-lists-screen";
import { requireUser } from "@/server/auth/current-user";

export const metadata = { title: "My mailing lists · Arkhya Tech Email Portal" };

export default async function MyListsPage() {
  await requireUser("USER");
  return <MyListsScreen />;
}
