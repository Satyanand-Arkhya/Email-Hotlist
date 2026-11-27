"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Tabs as TabsPrimitive } from "radix-ui";

function Tabs({ className, orientation = "horizontal", ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn("group/tabs flex flex-col", className)}
      {...props}
    />
  );
}

/** Tab strip as in the prototype: underlined, fixed height, scrolls sideways on narrow screens without a scrollbar. */
const tabsListVariants = cva(
  "group/tabs-list flex h-[50px] w-full items-stretch gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
  {
    variants: {
      variant: {
        default: "",
        line: "",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function TabsList({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex h-full flex-none items-center gap-2 px-2.5 font-medium whitespace-nowrap text-subtle transition-colors hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-50 data-active:text-ink data-active:shadow-[inset_0_-2px_0_var(--p-accent)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

/** Small count next to a tab or menu item (prototype .badge). */
function TabCount({ n }: { n: number | null | undefined }) {
  if (n === null || n === undefined) return null;
  return (
    <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-sunk px-1.5 text-[0.74rem] font-semibold text-ink tabular-nums">
      {n.toLocaleString("en-US")}
    </span>
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, TabCount, tabsListVariants };
