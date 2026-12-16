import registry from "./firmware/registry.json" with { type: "json" };
import type { EffectSettings } from "./core.ts";
export const sliders = ["sx", "ix", "c1", "c2", "c3"] as const;
export const toggles = ["o1", "o2", "o3"] as const;
const labels = [
  "Speed",
  "Intensity",
  "Custom 1",
  "Custom 2",
  "Custom 3",
  "Option 1",
  "Option 2",
  "Option 3",
];
export const substitutes = new Map([
  [16, 0],
  [17, 0],
  [24, 0],
  [27, 0],
  [28, 0],
  [29, 0],
  [31, 0],
  [33, 0],
  [35, 8],
  [36, 0],
]);
export const PALETTES = registry.palettes.map((name, id) => ({
  name: name.replace(/^\* /, ""),
  id,
}));
export const EFFECTS = (registry.effects as [number, string][]).map(
  ([id, raw]) => {
    const [name, meta = ""] = raw.split("@");
    const [params, colors = "", palette = "", flags = "", defaults = ""] =
      meta.split(";");
    const entries = Object.fromEntries(
      (flags.includes("=") ? flags : defaults)
        .split(",")
        .filter(Boolean)
        .map((s) => {
          const [key, value] = s.split("=");
          return [key, Number(value)];
        }),
    );
    const controls = params
      .split(",")
      .map((label, i) => (label === "!" ? labels[i] : label));
    const matrix = (flags.includes("2") && !flags.includes("1")) || id === 53;
    return {
      id,
      name,
      raw,
      controls,
      colors: colors.split(","),
      palette: !!palette,
      defaults: entries as Record<string, number>,
      matrix,
      audio: /[vf]/.test(flags),
      particle: name.startsWith("PS "),
      browser: id === 53 || id === 122,
    };
  },
);
export const byId = new Map(EFFECTS.map((e) => [e.id, e]));
export function settingsFor(
  fx: number,
  current: EffectSettings,
): EffectSettings {
  const d = byId.get(fx)!.defaults;
  return {
    fx,
    sx: d.sx ?? 128,
    ix: d.ix ?? 128,
    c1: d.c1 ?? 128,
    c2: d.c2 ?? 128,
    c3: d.c3 ?? 16,
    o1: !!d.o1,
    o2: !!d.o2,
    o3: !!d.o3,
    pal: d.pal ?? 0,
    reverse: current.reverse,
    bri: current.bri,
    colors: current.colors,
    ...(fx === 122 ? { name: "LED Lodge" } : {}),
  };
}
