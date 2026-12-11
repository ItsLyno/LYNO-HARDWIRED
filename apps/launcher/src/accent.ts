import { useEffect } from "react";
import { useApp } from "./store";

export type Rgb = [number, number, number];

const LAUNCHER_ACCENT = "#f3e600";

export function accentRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function accentText(hex: string): string {
  return luminance(accentRgb(hex)) > 0.18 ? "#121212" : "#ffffff";
}

export function useAccent(): string {
  return useApp((s) => s.games?.games.find((g) => g.id === s.settings?.activeGame)?.accent ?? LAUNCHER_ACCENT);
}

export function useAccentTheme() {
  const accent = useAccent();
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--color-accent", accent);
    root.setProperty("--color-accent-fg", accentText(accent));
  }, [accent]);
}
