/**
 * Page title with a short explanation under it (prototype .head), and search, filters and the main button on the
 * same row at the right (PRD §4.1); the main button comes last; on narrow screens they wrap under the title.
 */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-1">
        <h1 className="text-[1.35rem] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>
        {subtitle ? <p className="text-[0.88rem] text-subtle">{subtitle}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{children}</div> : null}
    </div>
  );
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      maxLength={200}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-[260px] max-w-full rounded-lg border border-line bg-surface px-3 text-[0.95rem] text-ink outline-none placeholder:text-subtle focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand-soft"
    />
  );
}

/** The page column (prototype .page): up to 1240px wide, even spacing between blocks. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex max-w-[1240px] flex-col gap-3.5 px-4 pt-3.5 pb-10 sm:px-[clamp(16px,3vw,32px)]">
      {children}
    </div>
  );
}
