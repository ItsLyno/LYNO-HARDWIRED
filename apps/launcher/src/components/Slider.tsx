import { Slider as Base } from "@base-ui/react/slider";

export function Slider(props: { value: number; max: number; onChange: (value: number) => void; label: string; className?: string }) {
  return (
    <Base.Root value={props.value} max={props.max} thumbAlignment="edge" onValueChange={(v) => props.onChange(v)} className={props.className}>
      <Base.Control className="flex h-5 w-full cursor-pointer touch-none items-center select-none">
        <Base.Track className="relative h-1 w-full rounded-full bg-input">
          <Base.Indicator className="rounded-full bg-accent" />
          <Base.Thumb
            aria-label={props.label}
            className="size-4 rounded-full border border-white/20 bg-fg shadow-sm outline-none transition-shadow has-focus-visible:ring-4 has-focus-visible:ring-accent/30 data-dragging:ring-4 data-dragging:ring-accent/20"
          />
        </Base.Track>
      </Base.Control>
    </Base.Root>
  );
}
