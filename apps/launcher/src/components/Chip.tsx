import { Badge } from "./Badge";
import { SegmentedItem } from "./SegmentedControl";

export function Chip(props: { active: boolean; onClick: () => void; count?: number; children: string }) {
  return (
    <SegmentedItem pressed={props.active} onClick={props.onClick}>
      {props.children}
      {props.count !== undefined && <Badge variant="secondary" size="sm" className="font-mono tabular-nums">{props.count}</Badge>}
    </SegmentedItem>
  );
}
