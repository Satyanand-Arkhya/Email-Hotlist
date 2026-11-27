import { cn } from "@/lib/utils";

/** Status pill with a dot (prototype .pill). Text on its soft background is ≥ 4.5:1 (WCAG AA). */
const TONES = {
  good: "bg-good-soft text-good",
  bad: "bg-bad-soft text-bad",
  warn: "bg-warn-soft text-warn",
  off: "bg-sunk text-subtle",
  info: "bg-brand-soft text-brand-strong",
} as const;

export function Pill({
  tone,
  children,
  title,
}: {
  tone: keyof typeof TONES;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-[9px] py-[3px] text-[0.78rem] leading-tight font-semibold whitespace-nowrap",
        "before:size-1.5 before:shrink-0 before:rounded-full before:bg-current before:content-['']",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

export const ActivePill = ({ active }: { active: boolean }) =>
  active ? <Pill tone="good">Active</Pill> : <Pill tone="off">Inactive</Pill>;

export const DeletedPill = () => <Pill tone="bad">Deleted</Pill>;
export const BouncedPill = () => <Pill tone="warn">Bounced</Pill>;

/** A mailing-list name tag (prototype .chip). */
export function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="my-0.5 mr-1 inline-block rounded-md border border-line bg-sunk px-2 py-0.5 text-[0.78rem] whitespace-nowrap">
      {children}
    </span>
  );
}
