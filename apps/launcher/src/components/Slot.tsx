import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

type SlotName = "title" | "categories" | "catalogFilters";

const useSlots = create<Partial<Record<SlotName, HTMLElement | null>>>(() => ({}));

export function slotRef(name: SlotName) {
  return (el: HTMLElement | null) => {
    if (useSlots.getState()[name] !== el) useSlots.setState({ [name]: el });
  };
}

export function Slot({ name, children }: { name: SlotName; children: ReactNode }) {
  const el = useSlots((s) => s[name]);
  return el ? createPortal(children, el) : null;
}
