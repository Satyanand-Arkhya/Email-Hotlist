import { dashboardTotals, needsAttention } from "@/server/admin/dashboard";
import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";

/** Admin Dashboard (PRD §9.1): totals and items that need attention. Users at a glance: /api/admin/users. */
export const GET = route({ access: "admin" }, async () => {
  const [totals, attention] = await Promise.all([dashboardTotals(), needsAttention()]);
  return json({ totals, attention });
});
