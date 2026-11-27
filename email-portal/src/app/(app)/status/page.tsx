import { StatusScreen, type StatusTab } from "@/components/status/status-screen";
import { requireUser } from "@/server/auth/current-user";

export const metadata = { title: "Status · Arkhya Tech Email Portal" };

const TABS: StatusTab[] = ["sent", "failed", "bounced"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ?tab= picks the tab; ?posting=<id> opens that posting's popup (after Post). Unknown values are ignored. */
export default async function StatusPage({ searchParams }: PageProps<"/status">) {
  await requireUser("USER");
  const { tab, posting } = await searchParams;
  const initialTab = TABS.includes(tab as StatusTab) ? (tab as StatusTab) : "sent";
  const initialPosting = typeof posting === "string" && UUID.test(posting) ? posting : null;
  return <StatusScreen initialTab={initialTab} initialPosting={initialPosting} />;
}
