import { z } from "zod";
import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { recipientCount } from "@/server/postings";

/** "This will go to N people" on the Posting page: distinct addresses in the chosen lists (or all of them). */
export const GET = route(
  {
    access: "user",
    query: z.object({
      all: z.enum(["true", "false"]).default("false"),
      listIds: z
        .string()
        .max(40_000)
        .optional()
        .transform((v) => (v ? v.split(",").filter(Boolean) : []))
        .pipe(z.array(z.uuid("Choose valid mailing lists.")).max(1000)),
    }),
  },
  async ({ query, user }) => {
    if (query.all !== "true" && query.listIds.length === 0) return json({ count: 0 });
    const target = query.all === "true" ? ({ all: true } as const) : ({ all: false, listIds: query.listIds } as const);
    return json({ count: await recipientCount(user!.id, target) });
  },
);
