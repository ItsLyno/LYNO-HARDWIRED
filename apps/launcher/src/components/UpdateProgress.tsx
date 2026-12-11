import { Download } from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../format";
import type { Progress } from "../store";
import { Alert } from "./Alert";
import { Button } from "./Button";

export function UpdateProgress({ progress, onCancel = api.cancelUpdate }: { progress: Progress; onCancel?: () => unknown }) {
  const { step, bytes, retry } = progress;
  const pct = bytes && bytes.total > 0 ? Math.min(100, (bytes.done / bytes.total) * 100) : null;

  return (
    <Alert
      icon={Download}
      title={
        <div className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate">{step?.label ?? "Подготовка…"}</span>
          {step && (
            <span className="font-mono text-xs font-normal text-muted tabular-nums">
              {step.index}/{step.total}
            </span>
          )}
        </div>
      }
      action={
        <Button variant="ghost" size="sm" onClick={() => void onCancel()}>
          Отменить
        </Button>
      }
    >
      <div className="mt-1.5 h-1 rounded-full bg-raised">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-200"
          style={{ width: `${pct ?? (step ? (step.index / step.total) * 100 : 0)}%` }}
        />
      </div>
      {(bytes || retry) && (
        <div className="-mt-1 font-mono text-xs tabular-nums">
          {bytes && `${formatBytes(bytes.done)} / ${formatBytes(bytes.total)}`}
          {retry && (
            <span className="font-sans text-warn">
              {bytes && " · "}Нет соединения, переподключение (попытка {retry.attempt})…
            </span>
          )}
        </div>
      )}
    </Alert>
  );
}
