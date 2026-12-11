import { Checkbox as Base } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import { cn } from "../lib/cn";

export function Checkbox(props: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; className?: string }) {
  return (
    <Base.Root
      checked={props.checked}
      disabled={props.disabled}
      onCheckedChange={(checked) => props.onChange(checked)}
      className={cn(
        "relative inline-flex size-4 shrink-0 items-center justify-center rounded-[.25rem] border border-input shadow-xs/5 outline-none transition-shadow focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-disabled:opacity-64 not-data-checked:bg-input/32",
        props.className,
      )}
    >
      <Base.Indicator className="absolute -inset-px flex items-center justify-center rounded-[.25rem] text-accent-fg data-checked:bg-accent data-unchecked:hidden">
        <Check size={12} strokeWidth={3} />
      </Base.Indicator>
    </Base.Root>
  );
}
