import { EFFECTS, PALETTES, byId, sliders, toggles } from "./catalog.ts";
export { EFFECTS, PALETTES };
export type Point = { x: number; y: number; z: number };
export type Wiring = "fibonacci" | "nearest" | "latitude";
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const MAX_LEDS = 2500;
export function fibonacciSphere(count: number): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y),
      a = i * GOLDEN_ANGLE;
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
  });
}
// Points are sorted by Y. Once the vertical gap exceeds the best chord,
// every remaining point in that direction must be farther away.
function nearestStats(points: Point[]) {
  let minimum = Infinity,
    sum = 0;
  for (const [i, a] of points.entries()) {
    let best = Infinity;
    for (const step of [-1, 1]) {
      for (let j = i + step; j >= 0 && j < points.length; j += step) {
        const b = points[j],
          dy2 = (a.y - b.y) ** 2;
        if (dy2 >= best) break;
        best = Math.min(best, dy2 + (a.x - b.x) ** 2 + (a.z - b.z) ** 2);
      }
    }
    minimum = Math.min(minimum, best);
    sum += Math.sqrt(best);
  }
  return { min: Math.sqrt(minimum), average: sum / points.length };
}
const meanChords = new Map<number, number>();
export function meanSpacing(diameter: number, n: number) {
  if (!meanChords.has(n))
    meanChords.set(n, nearestStats(fibonacciSphere(n)).average);
  return (meanChords.get(n)! * diameter) / 2;
}
export function countForSpacing(diameter: number, spacing: number) {
  const mean = (n: number) => meanSpacing(diameter, n);
  let low = 12,
    high = MAX_LEDS;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (mean(mid) > spacing) low = mid;
    else high = mid;
  }
  return Math.abs(mean(low) - spacing) < Math.abs(mean(high) - spacing)
    ? low
    : high;
}
export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
export function wiringOrder(points: Point[], mode: Wiring): number[] {
  const order = points.map((_, i) => i);
  if (mode === "fibonacci") return order;
  if (mode === "latitude") {
    const bands = Math.max(2, Math.round(Math.sqrt(points.length / 2)));
    const band = (i: number) =>
      Math.min(bands - 1, Math.floor(((1 - points[i].y) / 2) * bands));
    const angle = (i: number) => Math.atan2(points[i].z, points[i].x);
    return order.sort(
      (a, b) =>
        band(a) - band(b) || (band(a) % 2 ? -1 : 1) * (angle(a) - angle(b)),
    );
  }
  const used = new Uint8Array(points.length),
    result = [0];
  used[0] = 1;
  while (result.length < points.length) {
    const p = points[result[result.length - 1]];
    let best = -1,
      d = Infinity;
    for (let i = 0; i < points.length; i++)
      if (!used[i]) {
        const q = points[i],
          next = (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2;
        if (next < d) {
          d = next;
          best = i;
        }
      }
    used[best] = 1;
    result.push(best);
  }
  return result;
}
export function layoutStats(
  points: Point[],
  order: number[],
  diameter: number,
) {
  const { min, average } = nearestStats(points);
  let wire = 0,
    longest = 0;
  for (let i = 1; i < order.length; i++) {
    const jump =
      (distance(points[order[i - 1]], points[order[i]]) * diameter) / 2;
    wire += jump;
    longest = Math.max(longest, jump);
  }
  return {
    min: (min * diameter) / 2,
    average: (average * diameter) / 2,
    wire: wire / 1000,
    longest,
  };
}
export type RGB = [number, number, number];
export type EffectSettings = {
  fx: number;
  sx: number;
  ix: number;
  pal: number;
  bri: number;
  colors: RGB[];
  reverse: boolean;
  c1?: number;
  c2?: number;
  c3?: number;
  o1?: boolean;
  o2?: boolean;
  o3?: boolean;
  name?: string;
  sourceFx?: number;
};
export const DEFAULT_EFFECT: EffectSettings = {
  fx: 9,
  sx: 28,
  ix: 128,
  pal: 4,
  bri: 204,
  colors: [
    [255, 36, 149],
    [97, 53, 255],
    [0, 238, 255],
  ],
  reverse: false,
};
export type Preset = { id: string; name: string; settings: EffectSettings };
export const STARTER_PRESETS: Preset[] = [
  { id: "polar", name: "Polar lights", settings: { ...DEFAULT_EFFECT } },
  {
    id: "spectrum",
    name: "Full spectrum",
    settings: { ...DEFAULT_EFFECT, pal: 0 },
  },
  {
    id: "breath",
    name: "Moonlight",
    settings: {
      ...DEFAULT_EFFECT,
      fx: 2,
      sx: 65,
      pal: 0,
      colors: [
        [154, 191, 255],
        [0, 0, 0],
        [255, 255, 255],
      ],
    },
  },
  {
    id: "ripple",
    name: "Mint current",
    settings: {
      ...DEFAULT_EFFECT,
      fx: 15,
      sx: 110,
      ix: 16,
      pal: 0,
      colors: [
        [83, 241, 183],
        [0, 2, 4],
        [255, 255, 255],
      ],
    },
  },
  {
    id: "scan",
    name: "Amber scan",
    settings: {
      ...DEFAULT_EFFECT,
      fx: 11,
      sx: 210,
      ix: 30,
      pal: 0,
      colors: [
        [255, 133, 37],
        [0, 0, 0],
        [255, 133, 37],
      ],
    },
  },
];
export function toWledPreset(
  name: string,
  settings: EffectSettings,
  count: number,
) {
  return {
    n: name,
    on: true,
    bri: settings.bri,
    transition: 0,
    mainseg: 0,
    seg: [
      {
        id: 0,
        start: 0,
        stop: count,
        grp: 1,
        spc: 0,
        of: 0,
        on: true,
        bri: 255,
        fx: settings.fx,
        sx: settings.sx,
        ix: settings.ix,
        pal: settings.pal,
        col: settings.colors,
        rev: settings.reverse,
        mi: false,
        ...Object.fromEntries(
          [...sliders.slice(2), ...toggles]
            .filter((k) => settings[k] !== undefined)
            .map((k) => [k, settings[k]]),
        ),
        ...(settings.name ? { n: settings.name } : {}),
      },
    ],
  };
}
export function parsePresets(value: unknown, skipped?: string[]): Preset[] {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Choose a WLED presets.json file.");
  const root = value as Record<string, unknown>;
  const entries: [string, unknown][] =
    "seg" in root
      ? [["1", root]]
      : Object.entries(root).filter(([k]) => /^\d+$/.test(k) && k !== "0");
  const parsed: Preset[] = [];
  const byte = (n: unknown, fallback: number) =>
    typeof n === "number" && Number.isFinite(n)
      ? Math.max(0, Math.min(255, Math.round(n)))
      : fallback;
  for (const [id, val] of entries) {
    try {
      if (!val || typeof val !== "object") continue;
      const p = val as Record<string, unknown>;
      const segments = (
        Array.isArray(p.seg) ? p.seg : p.seg ? [p.seg] : []
      ).filter(
        (seg) =>
          seg &&
          typeof seg === "object" &&
          !Array.isArray(seg) &&
          seg.stop !== 0,
      );
      if (!segments.length)
        throw new Error(
          `Preset ${id} has no segment. Playlists and macros are not supported.`,
        );
      if (segments.length !== 1)
        throw new Error(
          `Preset ${id} has multiple segments. Import a single-segment preset for this prototype.`,
        );
      const s = segments[0] as Record<string, unknown>;
      if (
        typeof s.fx !== "number" ||
        !Number.isInteger(s.fx) ||
        (s.pal !== undefined &&
          (typeof s.pal !== "number" || !Number.isInteger(s.pal)))
      )
        throw new Error(
          `Preset ${id} needs numeric WLED effect and palette IDs.`,
        );
      const fx = s.fx,
        pal = s.pal ?? 0;
      if (!EFFECTS.some((e) => e.id === fx))
        throw new Error(
          `Preset ${id} uses effect #${fx}, which is not registered in WLED 16.0.1.`,
        );
      if (!PALETTES.some((e) => e.id === pal))
        throw new Error(
          `Preset ${id} uses palette #${pal}, which is not supported in this simulator.`,
        );
      if (p.on === false || s.on === false)
        throw new Error(`Preset ${id} is off. Import an enabled preset.`);
      if (
        (typeof s.grp === "number" && s.grp > 1) ||
        (typeof s.spc === "number" && s.spc > 0) ||
        s.mi ||
        s.of ||
        s.start
      )
        throw new Error(
          `Preset ${id} uses segment options not supported here (grouping, offsets or mirroring).`,
        );
      const colors = DEFAULT_EFFECT.colors.map((fallback, i) => {
        const c = Array.isArray(s.col) ? s.col[i] : null;
        if (typeof c === "string" && /^#?[0-9a-f]{6}$/i.test(c)) {
          const n = parseInt(c.replace("#", ""), 16);
          return [n >> 16, (n >> 8) & 255, n & 255] as RGB;
        }
        if (
          c != null &&
          (!Array.isArray(c) ||
            c.length < 3 ||
            !c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255))
        )
          throw new Error("Invalid WLED color.");
        if (Array.isArray(c) && c[3])
          throw new Error(
            `Preset ${id} uses RGBW. This prototype models RGB LEDs.`,
          );
        return Array.isArray(c)
          ? ([byte(c[0], 0), byte(c[1], 0), byte(c[2], 0)] as RGB)
          : fallback;
      });
      parsed.push({
        id: `import-${id}-${Date.now()}`,
        name: typeof p.n === "string" ? p.n : `Preset ${id}`,
        settings: {
          fx,
          pal,
          colors,
          sx: byte(s.sx, 128),
          ix: byte(s.ix, 128),
          bri: Math.round((byte(p.bri, 255) * byte(s.bri, 255)) / 255),
          reverse: s.rev === true,
          ...Object.fromEntries(
            sliders
              .slice(2)
              .filter((k) => s[k] !== undefined)
              .map((k) => [
                k,
                Math.min(
                  k === "c3" ? 31 : 255,
                  byte(s[k], byId.get(fx)?.defaults[k] ?? 0),
                ),
              ]),
          ),
          ...Object.fromEntries(
            toggles.filter((k) => s[k] !== undefined).map((k) => [k, !!s[k]]),
          ),
          ...(typeof s.n === "string" && s.n ? { name: s.n.slice(0, 64) } : {}),
        },
      });
    } catch (error) {
      if (!skipped || !(error instanceof Error)) throw error;
      skipped.push(error.message);
    }
  }
  if (!parsed.length)
    throw new Error(skipped?.[0] ?? "No supported presets found in this file.");
  return parsed;
}
