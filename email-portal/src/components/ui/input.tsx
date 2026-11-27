import * as React from "react";
import { cn } from "cn";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-[0.95rem] text-ink transition-[border-color,box-shadow] outline-none placeholder:text-subtle focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand-soft disabled:cursor-not-allowed disabled:opacity-50 read-only:cursor-not-allowed read-only:bg-sunk read-only:text-subtle read-only:focus-visible:border-line read-only:focus-visible:ring-0 aria-invalid:border-bad aria-invalid:ring-3 aria-invalid:ring-bad-soft",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
