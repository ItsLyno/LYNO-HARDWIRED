import { useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { Button } from "./Button";
import { Dialog, DialogClose } from "./Dialog";

/** What the dialog does to the active instance, a player's own MO2. `create`: a copy of `from`, or empty. */
export type ProfileEdit = { kind: "create"; from: string } | { kind: "rename"; name: string } | { kind: "delete"; name: string };

export function ProfileDialog(props: { edit: ProfileEdit; instance: string; onClose: () => void }) {
  const { edit, onClose } = props;
  const switchInstance = useApp((s) => s.switchInstance);
  const [name, setName] = useState(edit.kind === "rename" ? edit.name : "");
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const ok = await switchInstance(() =>
      edit.kind === "create"
        ? api.profileCreate(name, copy ? edit.from : null)
        : edit.kind === "rename"
          ? api.profileRename(edit.name, name)
          : api.profileDelete(edit.name),
    );
    setBusy(false);
    if (ok) onClose();
  };

  const title =
    edit.kind === "create" ? `Новый профиль в «${props.instance}»` : edit.kind === "rename" ? `Переименовать «${edit.name}»` : `Удалить «${edit.name}»?`;
  return (
    <Dialog onClose={onClose} dismiss={busy ? "none" : "all"} label={title} className="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex h-13 items-center gap-3 border-b border-line pr-2.5 pl-5">
          <div className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</div>
          <DialogClose onClick={onClose} disabled={busy} />
        </div>
        <div className="space-y-3 px-5 py-4 text-[13px]">
          {edit.kind === "delete" ? (
            <p className="text-muted">
              Удалятся список модов этого профиля, его настройки и сохранения, если они у профиля свои. Сами моды
              останутся в папке MO2.
            </p>
          ) : (
            <input
              autoFocus
              value={name}
              placeholder="Название профиля"
              spellCheck={false}
              onChange={(e) => setName(e.target.value)}
              className="h-9 w-full rounded-control border border-input bg-input/32 px-3 outline-none focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
            />
          )}
          {edit.kind === "create" && (
            <div className="space-y-1.5">
              <Choice on={copy} onClick={() => setCopy(true)} title={`Копия «${edit.from}»`} hint="Те же моды, порядок и настройки профиля" />
              <Choice on={!copy} onClick={() => setCopy(false)} title="Пустой" hint="Все моды выключены" />
            </div>
          )}
          <p className="text-[12px] text-faint">Mod Organizer 2 должен быть закрыт: открытый MO2 перезапишет профили.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button type="button" onClick={onClose} disabled={busy}>
            Отмена
          </Button>
          <Button type="submit" variant={edit.kind === "delete" ? "danger" : "primary"} disabled={busy || (edit.kind !== "delete" && !name.trim())}>
            {edit.kind === "create" ? "Создать" : edit.kind === "rename" ? "Переименовать" : "Удалить"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Choice(props: { on: boolean; onClick: () => void; title: string; hint: string }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      aria-pressed={props.on}
      className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
        props.on ? "border-accent/45 bg-raised/40" : "border-line hover:bg-raised/40"
      }`}
    >
      <span className={`mt-0.5 size-3.5 shrink-0 rounded-full border ${props.on ? "border-4 border-accent" : "border-muted"}`} />
      <span>
        <span className="block">{props.title}</span>
        <span className="block text-[12px] text-faint">{props.hint}</span>
      </span>
    </button>
  );
}
