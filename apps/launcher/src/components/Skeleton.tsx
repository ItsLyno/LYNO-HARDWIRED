import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../lib/cn";

const skeletonVariants = cva("bg-muted/15 motion-safe:animate-skeleton", {
  defaultVariants: { shape: "block" },
  variants: {
    shape: {
      block: "rounded-sm",
      card: "rounded-lg",
      pill: "rounded-full",
    },
  },
});

export function Skeleton({ className, shape, ...props }: HTMLAttributes<HTMLDivElement> & VariantProps<typeof skeletonVariants>) {
  return <div aria-hidden {...props} className={cn(skeletonVariants({ shape }), className)} />;
}
