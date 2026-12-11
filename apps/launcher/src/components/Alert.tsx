import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../lib/cn";

const alertVariants = cva("rounded-xl border px-3.5 py-3 text-sm", {
  defaultVariants: { variant: "default" },
  variants: {
    variant: {
      default: "border-line bg-input/32 text-fg [--alert-icon:var(--color-muted)] [--alert-text:var(--color-muted)]",
      warning:
        "border-transparent bg-warn/12 text-warn [--alert-icon:var(--color-warn)] [--alert-text:color-mix(in_srgb,var(--color-warn)_80%,transparent)]",
      error:
        "border-bad/32 bg-bad/12 text-bad [--alert-icon:var(--color-bad)] [--alert-text:color-mix(in_srgb,var(--color-bad)_80%,transparent)]",
    },
  },
});

export function Alert({
  variant,
  icon: Icon,
  title,
  action,
  className,
  children,
}: VariantProps<typeof alertVariants> & {
  icon: LucideIcon;
  title: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div role="alert" className={cn(alertVariants({ variant }), className)}>
      <div className="flex items-start gap-2">
        <div className="flex h-lh w-4 shrink-0 items-center text-(--alert-icon)">
          <Icon className="size-4" />
        </div>
        <div className="flex min-w-0 grow flex-col gap-0.5">
          <div className="font-medium">{title}</div>
          {children && <div className="flex flex-col gap-2.5 text-(--alert-text)">{children}</div>}
        </div>
        {action && <div className="-my-0.5 ml-auto flex shrink-0 items-center gap-1">{action}</div>}
      </div>
    </div>
  );
}

export function InlineButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex w-fit cursor-pointer items-center gap-0.5 font-medium text-(--alert-text) underline-offset-2 hover:text-(--alert-icon) hover:underline focus-visible:outline-2 focus-visible:outline-accent",
        className,
      )}
    />
  );
}
