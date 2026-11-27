import { z } from "zod";
import { env } from "@/server/env";
import { ApiError, json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { ADDRESS_SORTS, addAddresses, listAddresses } from "@/server/lists";

const what = "That mailing list";
const uploadLimit = () => env().UPLOAD_MAX_MB * 1024 * 1024;

/** The addresses in one of my mailing lists, with filter, sort and pages. */
export const GET = route(
  { access: "user", query: listQuery(ADDRESS_SORTS, "email") },
  async ({ params, query, user }) => json(await listAddresses(user!.id, idParam(params, what), query)),
);

/**
 * Add addresses (PRD F12): typed / pasted text, or the text of a CSV / TXT file read in the browser.
 * One size limit for both (UPLOAD_MAX_MB, PRD §5.2); binary files are refused.
 */
export const POST = route(
  {
    access: "user",
    body: z.object({
      format: z.enum(["text", "csv"]),
      content: z.string(),
      fileName: z
        .string()
        .max(255)
        .regex(/\.(csv|txt)$/i, "Upload a CSV or text file.")
        .optional(),
    }),
    // JSON escaping can roughly double the size of file text; the real limit is checked on the content below.
    maxBodyBytes: () => uploadLimit() * 2 + 4096,
  },
  async ({ params, body, user }) => {
    const listId = idParam(params, what);
    if (Buffer.byteLength(body.content, "utf8") > uploadLimit()) {
      throw new ApiError(
        "payload_too_large",
        `That is more than ${env().UPLOAD_MAX_MB} MB. Split it into smaller files and add them one by one.`,
      );
    }
    if (body.content.includes("\u0000")) throw new ApiError("unsupported_media_type", "Upload a CSV or text file.");
    if (body.content.trim() === "") {
      throw new ApiError("validation_failed", "Nothing to add.", {
        content: body.format === "csv" ? "The file is empty." : "Paste or type at least one address.",
      });
    }
    return json(await addAddresses(user!.id, listId, body));
  },
);
