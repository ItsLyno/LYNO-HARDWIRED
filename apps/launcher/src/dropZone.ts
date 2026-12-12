export interface DropHit {
  after: string | null;
  lineY: number;
}

export interface DropTarget {
  resolve: (x: number, y: number) => DropHit | null;
  highlight: (lineY: number | null) => void;
}

let activeTarget: DropTarget | null = null;

export function registerDropTarget(target: DropTarget | null) {
  activeTarget = target;
}

export function resolveDropSpot(x: number, y: number): DropHit | null {
  return activeTarget ? activeTarget.resolve(x, y) : null;
}

export function highlightDropLine(lineY: number | null) {
  activeTarget?.highlight(lineY);
}

export function formatDropHint(move: boolean, hit: DropHit | null): string {
  if (!hit) return move ? "" : "· в список модов";
  if (hit.after === null) return "· в конец: важнее всех";
  if (hit.after.endsWith("_separator")) return "· сюда";
  return `· важнее ${hit.after}`;
}
