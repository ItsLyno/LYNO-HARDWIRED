import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../lib/cn";

const buttonVariants = cva(
  "[--control-icon-color:currentColor] relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control border text-sm font-medium outline-none transition-[box-shadow,scale,background-color] [&:active:not([aria-haspopup]):not(:disabled)]:scale-[0.97] before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-control)-1px)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-(--control-icon-color)",
  {
    defaultVariants: { variant: "secondary", size: "md" },
    variants: {
      variant: {
        primary:
          "border-accent bg-accent text-accent-fg shadow-xs shadow-accent/24 not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none [:hover,[data-pressed]]:not-disabled:bg-accent/90",
        secondary:
          "[--control-icon-color:var(--color-muted)] border-input bg-[color-mix(in_srgb,var(--color-white)_4%,var(--color-surface))] text-fg shadow-xs/5 not-disabled:before:shadow-[0_-1px_--theme(--color-white/2%)] not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [:disabled,:active,[data-pressed]]:shadow-none [:hover,[data-pressed]]:not-disabled:bg-[color-mix(in_srgb,var(--color-white)_8%,var(--color-surface))]",
        ghost:
          "[--control-icon-color:var(--color-muted)] border-transparent text-fg data-pressed:bg-white/4 [:hover,[data-pressed]]:not-disabled:bg-white/4",
        danger:
          "border-bad bg-bad text-white shadow-xs shadow-bad/24 not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none [:hover,[data-pressed]]:not-disabled:bg-bad/90",
      },
      size: {
        sm: "h-7 gap-1.5 px-[calc(--spacing(2.5)-1px)]",
        md: "h-8 px-[calc(--spacing(3)-1px)]",
        lg: "h-9 px-[calc(--spacing(3.5)-1px)]",
        icon: "size-8",
        "icon-sm": "size-7",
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
