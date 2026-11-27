import { postingStatus, reachedSummary, type RecipientCounts } from "@/lib/posting-status";
import { Chip, Pill } from "./pills";

export interface ListRef {
  id: string;
  name: string;
  deleted: boolean;
}

/** Mailing lists as plain text (inside popups nothing opens a second popup). Deleted lists are labelled. */
export function ListNames({ lists, sendToAll }: { lists: ListRef[]; sendToAll?: boolean }) {
  if (lists.length === 0) return <span className="text-subtle">—</span>;
  return (
    <span className="flex flex-wrap items-center">
      {sendToAll ? (
        <>
          <Chip>All mailing lists</Chip>
          <span className="mr-1 text-[0.84rem] text-subtle">({lists.length})</span>
        </>
      ) : (
        lists.map((l) => (
          <Chip key={l.id}>
            {l.name}
            {l.deleted ? " (deleted)" : ""}
          </Chip>
        ))
      )}
    </span>
  );
}

/** Status of a posting, counted the same way on every screen (PRD §5.3). */
export function PostingStatusCell({ counts, recipientCount }: { counts: RecipientCounts; recipientCount: number }) {
  const s = postingStatus(counts);
  return (
    <span className="flex flex-col items-start gap-0.5">
      {s === "sent" ? (
        <Pill tone="good">Sent</Pill>
      ) : s === "sending" ? (
        <Pill tone="info">Sending</Pill>
      ) : (
        <Pill tone="bad">Failed</Pill>
      )}
      <span className="text-[0.84rem] text-subtle">{reachedSummary(counts, recipientCount)}</span>
    </span>
  );
}
