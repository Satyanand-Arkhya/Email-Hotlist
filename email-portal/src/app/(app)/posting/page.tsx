import { PostingForm } from "@/components/posting/posting-form";
import { requireUser } from "@/server/auth/current-user";
import { listsForPicker } from "@/server/lists";
import { systemMailbox } from "@/server/email/system-mailbox";
import { env } from "@/server/env";

export const metadata = { title: "Posting · Arkhya Tech Email Portal" };

/**
 * From name = the signed-in user; From email ID = the portal's one sending address (PRD §5.3); replies go to the
 * user's own address. ?list=<id> preselects one of the user's own lists.
 */
export default async function PostingPage({ searchParams }: PageProps<"/posting">) {
  const user = await requireUser("USER");
  const lists = await listsForPicker(user.id);
  const { list } = await searchParams;
  const preselected = typeof list === "string" && lists.some((l) => l.id === list) ? list : null;
  return (
    <PostingForm
      fromEmail={systemMailbox().address}
      fromName={user.name}
      replyTo={user.email}
      testMode={
        env().SEND_TEST_ALLOWLIST || env().SEND_TEST_MAX_RECIPIENTS
          ? { allowlist: env().SEND_TEST_ALLOWLIST ?? null, maxRecipients: env().SEND_TEST_MAX_RECIPIENTS ?? null }
          : null
      }
      lists={lists}
      preselected={preselected}
    />
  );
}
