import { z } from "zod";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { createPosting } from "@/server/postings";
import {
  ADDRESS_SORTS,
  POSTING_SORTS,
  deleteFailed,
  listFailedAddresses,
  listPostings,
} from "@/server/queries/postings";
import { subjectField } from "@/lib/validation";

/** Largest message accepted (PRD §5.3: at most 1 MB). */
const MAX_BODY = 1024 * 1024;

/**
 * Send an email to chosen mailing lists or to all (PRD §9.1). Duplicates removed, HTML cleaned, jobs queued.
 * The From email and name always come from the signed-in user and can't be set in the request.
 */
export const POST = route(
  {
    access: "user",
    body: z
      .object({
        subject: subjectField,
        body: z.string({ error: "Write a message." }).max(MAX_BODY, "The message is too long (at most 1 MB)."),
        mailingListIds: z.array(z.uuid("Choose valid mailing lists.")).max(1000).optional(),
        sendToAll: z.boolean().optional(),
      })
      .superRefine((b, ctx) => {
        const some = (b.mailingListIds?.length ?? 0) > 0;
        if (b.sendToAll && some) {
          ctx.addIssue({
            code: "custom",
            path: ["mailingLists"],
            message: "Choose some mailing lists or All, not both.",
          });
        } else if (!b.sendToAll && !some) {
          ctx.addIssue({ code: "custom", path: ["mailingLists"], message: "Pick at least one mailing list." });
        }
      }),
    maxBodyBytes: MAX_BODY + 64 * 1024,
  },
  async ({ body, user }) => {
    const target = body.sendToAll ? ({ all: true } as const) : ({ all: false, listIds: body.mailingListIds! } as const);
    const posting = await createPosting(user!.id, { subject: body.subject, body: body.body, target });
    return json(posting, { status: 201 });
  },
);

/** My Sent postings, or my failed addresses one per row (PRD §9.1). Deleted failed addresses no longer exist. */
export const GET = route(
  {
    access: "user",
    query: z.union([
      listQuery(ADDRESS_SORTS, "date").extend({ status: z.literal("failed") }),
      listQuery(POSTING_SORTS, "createdAt").extend({ status: z.literal("sent").default("sent") }),
    ]),
  },
  async ({ query, user }) => {
    if (query.status === "failed") return json(await listFailedAddresses({ ...query, userId: user!.id }));
    return json(await listPostings({ ...query, userId: user!.id, status: "sent" }));
  },
);

/**
 * Delete failed addresses (PRD §9.1): permanent — the rows are erased. Either chosen ids (at most 10,000) or
 * `all: true` for every failed address of mine (the select-all box covers all pages). Only my own failed rows;
 * if any id isn't one of them, nothing is deleted.
 */
export const DELETE = route(
  {
    access: "user",
    body: z.union([
      z
        .object({ ids: z.array(z.uuid("Choose valid addresses.")).min(1, "Choose at least one address.").max(10_000) })
        .strict(),
      z.object({ all: z.literal(true) }).strict(),
    ]),
    maxBodyBytes: 512 * 1024,
  },
  async ({ body, user }) => {
    const deleted = await deleteFailed(user!.id, "all" in body ? { all: true } : { ids: body.ids });
    return json({ deleted });
  },
);
