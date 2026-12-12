import { ArrowDownUp, Package } from "lucide-react";
import { useEffect, useRef } from "react";
import { api } from "../api";
import { formatDropHint, highlightDropLine, resolveDropSpot } from "../dropZone";
import { useApp } from "../store";

const DRAG_THRESHOLD = 5;

export function pressToDrag(e: React.PointerEvent, drag: (ev: PointerEvent) => void) {
  if (e.button !== 0) return;
  const start = { x: e.clientX, y: e.clientY };
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
    cleanup();
    const swallow = (c: MouseEvent) => c.stopPropagation();
    window.addEventListener("click", swallow, true);
    document.body.classList.add("select-none");
    window.getSelection()?.removeAllRanges();
    window.addEventListener(
      "pointerup",
      () => {
        document.body.classList.remove("select-none");
        setTimeout(() => window.removeEventListener("click", swallow, true));
      },
      { once: true },
    );
    drag(ev);
  };
  const cleanup = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", cleanup);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", cleanup);
}

export function DragGhost() {
  const drag = useApp((s) => s.drag);
  const active = drag !== null;
  const ghost = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!active) return;
    const d0 = useApp.getState().drag!;
    let raf = 0;
    let lastX = d0.x;
    let lastY = d0.y;
    let lastHint = formatDropHint(!!d0.move, null);

    const flush = () => {
      raf = 0;
      ghost.current?.style.setProperty("translate", `${lastX - d0.x}px ${lastY - d0.y}px`);
      const hit = resolveDropSpot(lastX, lastY);
      highlightDropLine(hit ? hit.lineY : null);
      const nextHint = formatDropHint(!!d0.move, hit);
      if (nextHint !== lastHint) {
        lastHint = nextHint;
        if (hintRef.current) hintRef.current.textContent = nextHint;
      }
    };

    const move = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(flush);
    };
    const stop = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      highlightDropLine(null);
    };
    const up = (e: PointerEvent) => {
      stop();
      const d = useApp.getState().drag;
      const spot = resolveDropSpot(e.clientX, e.clientY);
      useApp.setState({ drag: null });
      if (!d || !spot) return;
      const { run, refreshUserMods, refreshBuild, installArchive } = useApp.getState();
      const files = d.files ?? [d.file];
      if (!d.move) void installArchive(d.file, spot.after);
      else if (!(spot.after && files.includes(spot.after))) {
        void run(async () => {
          let after = spot.after;
          for (const f of files) {
            await api.moveUserMod(f, after);
            after = f;
          }
          await Promise.all([refreshUserMods(), refreshBuild()]);
        });
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      stop();
      useApp.setState({ drag: null });
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", esc);
    return () => {
      stop();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", esc);
    };
  }, [active]);

  if (!drag) return null;
  const Icon = drag.move ? ArrowDownUp : Package;
  return (
    <div
      ref={ghost}
      className="pointer-events-none fixed z-[60] flex max-w-96 items-center gap-2 rounded-lg border border-line bg-raised px-3 py-1.5 text-[13px] shadow-xl ring-1 ring-accent/40 will-change-transform"
      style={{ left: drag.x + 14, top: drag.y + 10 }}
    >
      <Icon size={13} className="shrink-0 text-accent" />
      <span className="max-w-40 shrink-0 truncate">{drag.label}</span>
      <span ref={hintRef} className="truncate text-faint">
        {formatDropHint(!!drag.move, null)}
      </span>
    </div>
  );
}
