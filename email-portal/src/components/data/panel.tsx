import { cn } from "@/lib/utils";

/**
 * A white card with an optional title bar (prototype .panel / .panel-h / .panel-b). Tables, tab strips and forms sit
 * inside panels on every page and in popups.
 */
export function Panel({
  title,
  titleId,
  aside,
  padded = false,
  className,
  children,
  as: As = "section",
  ...rest
}: {
  title?: React.ReactNode;
  /** id for the heading, so the panel can be named with aria-labelledby. */
  titleId?: string;
  /** Right side of the title bar: a count, a link, a filter box… */
  aside?: React.ReactNode;
  /** Pad the body (forms, text). Tables and lists go edge to edge. */
  padded?: boolean;
  className?: string;
  children?: React.ReactNode;
  as?: "section" | "div";
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  return (
    <As
      className={cn("min-w-0 overflow-hidden rounded-xl border border-line bg-surface text-ink", className)}
      aria-labelledby={title && titleId && !rest["aria-label"] ? titleId : undefined}
      {...rest}
    >
      {title || aside ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-[18px] py-3.5">
          {title ? (
            <h2 id={titleId} className="text-[1.1rem] font-semibold tracking-[-0.01em]">
              {title}
            </h2>
          ) : (
            <span />
          )}
          {aside ? <div className="flex flex-wrap items-center gap-2">{aside}</div> : null}
        </div>
      ) : null}
      {padded ? <div className="flex flex-col gap-3.5 p-[18px]">{children}</div> : children}
    </As>
  );
}

/** Small uppercase label (prototype .eyebrow). */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("text-[0.72rem] font-semibold tracking-[0.08em] text-subtle uppercase", className)}>
      {children}
    </span>
  );
}

/**
 * A number tile (prototype .stat): uppercase label, big number, an optional detail line. With onClick it is a
 * button that shows the items behind the number.
 */
export function StatTile({
  label,
  value,
  detail,
  onClick,
  active,
  accessibleName,
}: {
  label: string;
  value: number | string;
  detail?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  /** Full name for screen readers; must start with the visible label (WCAG 2.5.3). */
  accessibleName?: string;
}) {
  const shown = typeof value === "number" ? value.toLocaleString("en-US") : value;
  const body = (
    <>
      <Eyebrow>{label}</Eyebrow>
      <b className="mt-1 text-[1.6rem] leading-tight font-semibold tracking-[-0.02em] tabular-nums">{shown}</b>
      {detail ? <span className="mt-1 text-[0.84rem] text-subtle">{detail}</span> : null}
    </>
  );
  const cls = cn(
    "flex min-w-0 flex-col items-start rounded-xl border border-line bg-surface px-4 py-3.5 text-left text-ink",
    active && "border-brand shadow-[0_0_0_2px_var(--p-accent-soft)]",
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={accessibleName}
      className={cn(cls, "cursor-pointer hover:border-brand")}
    >
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** A number you can click to see the items behind it (prototype .num-link). */
export function NumberLink({
  value,
  onClick,
  label,
}: {
  value: number;
  onClick: () => void;
  /** Accessible name; must contain the visible number (WCAG 2.5.3). */
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="-mx-1.5 -my-0.5 rounded-md px-1.5 py-0.5 font-semibold text-brand tabular-nums underline decoration-dotted underline-offset-[3px] hover:bg-brand-soft hover:decoration-solid"
    >
      {value.toLocaleString("en-US")}
    </button>
  );
}
