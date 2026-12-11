import { Check, FolderOpen, Plus, Unlink, Users } from "lucide-react";
import { useState } from "react";
import { api, type InstanceProfiles, type ProfileRow } from "../api";
import { profileActions, type ProfileAction } from "../profiles";
import { useApp } from "../store";
import { Button } from "./Button";
import { ProfileDialog, type ProfileEdit } from "./ProfileDialog";

const ACTION_LABELS: Record<ProfileAction, string> = {
  open: "Открыть",
  rename: "Переименовать…",
  copy: "Копировать…",
  delete: "Удалить…",
};

export function Mo2Instances() {
  const { profileTree } = useApp();
  const [edit, setEdit] = useState<{ edit: ProfileEdit; instance: string } | null>(null);
  if (profileTree.length === 0) return null;
  return (
    <div className="space-y-3">
      {profileTree.map((i) => (
        <InstanceCard key={i.dir} instance={i} onEdit={(e) => setEdit({ instance: i.name, edit: e })} />
      ))}
      {edit && <ProfileDialog edit={edit.edit} instance={edit.instance} onClose={() => setEdit(null)} />}
    </div>
  );
}

function InstanceCard({ instance, onEdit }: { instance: InstanceProfiles; onEdit: (e: ProfileEdit) => void }) {
  const { switchInstance, progress, run } = useApp();
  const [confirm, setConfirm] = useState(false);
  const busy = !!progress;
  const own = !instance.build && instance.active;
  return (
    <div className={`panel ${instance.active ? "ring-1 ring-accent" : ""}`}>
      <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{instance.name}</span>
            <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-muted">{instance.build ? "сборка" : "свой MO2"}</span>
            {instance.active && (
              <span className="flex items-center gap-1 text-[12px] text-accent">
                <Check size={13} />
                Активный
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate font-mono text-[12px] text-faint" title={instance.dir}>
            {instance.dir}
          </div>
        </div>
        {!instance.active && (
          <Button disabled={busy} onClick={() => void switchInstance(() => api.instanceSelect(instance.dir))}>
            Переключиться
          </Button>
        )}
        {instance.active && (
          <Button title="Открыть папку" onClick={() => void run(() => api.openFolder("instance"))}>
            <FolderOpen size={15} />
          </Button>
        )}
        {confirm ? (
          <>
            <Button onClick={() => setConfirm(false)}>Отмена</Button>
            <Button variant="danger" disabled={busy} onClick={() => void switchInstance(() => api.instanceRemove(instance.dir))}>
              Отключить
            </Button>
          </>
        ) : (
          <Button title="Отключить от лаунчера" disabled={busy} onClick={() => setConfirm(true)}>
            <Unlink size={15} />
          </Button>
        )}
      </div>
      {confirm && (
        <p className="px-5 pb-3 text-[12px] text-muted">
          Лаунчер забудет эту установку. Папка, моды и профили останутся на диске: её можно подключить снова.
        </p>
      )}
      <ul className="mx-5 divide-y divide-line/60 border-t border-line/60">
        {instance.profiles.length === 0 && <li className="py-2.5 text-[13px] text-muted">Сборка ещё не установлена</li>}
        {instance.profiles.map((p) => (
          <ProfileLine key={p.name} instance={instance} row={p} onEdit={onEdit} />
        ))}
      </ul>
      <div className="px-5 py-3">
        {own ? (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => onEdit({ kind: "create", from: instance.profiles.find((p) => p.active)?.name ?? "Default" })}
          >
            <Plus size={14} />
            Новый профиль
          </Button>
        ) : (
          <p className="text-[12px] text-faint">
            {instance.build ? "Профили сборки пишет лаунчер." : "Профили меняются у активной установки."}
          </p>
        )}
      </div>
    </div>
  );
}

function ProfileLine(props: { instance: InstanceProfiles; row: ProfileRow; onEdit: (e: ProfileEdit) => void }) {
  const { switchInstance, progress } = useApp();
  const { instance, row, onEdit } = props;
  const act = (action: ProfileAction) => {
    if (action === "open") void switchInstance(() => api.profileSelect(instance.dir, row.name));
    else if (action === "rename") onEdit({ kind: "rename", name: row.name });
    else if (action === "copy") onEdit({ kind: "create", from: row.name });
    else onEdit({ kind: "delete", name: row.name });
  };
  return (
    <li className="flex h-11 items-center gap-2.5 text-[13px]">
      {row.kind === "coop" ? (
        <Users size={15} className={row.active ? "text-accent" : "text-faint"} />
      ) : (
        <span className={`mx-1 size-2 shrink-0 rounded-full ${row.active ? "bg-accent" : "bg-faint/60"}`} />
      )}
      <span className={`min-w-0 flex-1 truncate ${row.active ? "font-medium" : "text-muted"}`}>{row.name}</span>
      {profileActions(instance, row).map((a) => (
        <Button key={a} size="sm" variant="ghost" disabled={!!progress} onClick={() => act(a)}>
          {ACTION_LABELS[a]}
        </Button>
      ))}
    </li>
  );
}
