import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../lib/cn";

const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control border font-medium outline-none transition-[box-shadow,scale,background-color] active:not-disabled:scale-[0.97] focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: { variant: "secondary", size: "md" },
    variants: {
      variant: {
        primary:
          "border-accent bg-accent text-accent-fg shadow-xs shadow-accent/24 not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] hover:not-disabled:bg-accent/90 active:shadow-none",
        secondary:
          "border-input bg-input/32 text-fg shadow-xs/5 hover:not-disabled:bg-input/64 active:shadow-none",
        danger:
          "border-bad bg-bad text-white shadow-xs shadow-bad/24 not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] hover:not-disabled:bg-bad/90 active:shadow-none",
        ghost: "border-transparent text-muted hover:not-disabled:bg-white/4 hover:not-disabled:text-fg",
      },
      size: {
        sm: "h-7 gap-1.5 px-[calc(--spacing(2.5)-1px)] text-[13px]",
        md: "h-8 px-[calc(--spacing(3)-1px)] text-sm",
        lg: "h-10 px-[calc(--spacing(4)-1px)] text-[15px]",
        icon: "size-8 text-sm",
        "icon-sm": "size-7 text-sm",
      },
    },
  },
);

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button {...props} type={type} className={cn(buttonVariants({ variant, size }), className)} />;
}
