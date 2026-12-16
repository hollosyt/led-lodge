import { z } from "zod";
import { textures } from "./botanical.ts";
import { bridgeDefault, bridgePatterns } from "./bridges.ts";
import { byId, PALETTES } from "./catalog.ts";
import { MAX_LEDS } from "./core.ts";
import {
  bloomDefault,
  bloomDiameterDefault,
  finishDefault,
  middleDefault,
  middleFinishDefault,
  middleShapeDefault,
  outerDefault,
  shellDefault,
  sphereDefault,
} from "./defaults.ts";
import { fitShape } from "./hardware.ts";
import { MAX_BULLETS, patterns } from "./lattice.ts";

const range = (min: number, max: number) => z.number().min(min).max(max);
const integer = (min: number, max: number) => z.int().min(min).max(max);
const percent = range(0, 100);
const rotation = range(0, 360);
const seed = integer(1, 999);
const byte = integer(0, 255);
const flag = z.boolean();
const mode = z.enum(["count", "spacing"]);
const wiring = z.enum(["short", "latitude", "nearest", "fibonacci"]);
const diameter = range(100, 1000);
const count = integer(12, MAX_LEDS);
const effectId = z.int().refine((id) => byId.has(id));
const lighting = z.object({
  fx: effectId,
  pal: integer(0, PALETTES.length - 1),
  colors: z.array(z.tuple([byte, byte, byte])).length(3),
  sx: byte,
  ix: byte,
  bri: byte,
  reverse: flag,
  c1: byte.optional(),
  c2: byte.optional(),
  c3: integer(0, 31).optional(),
  o1: flag.optional(),
  o2: flag.optional(),
  o3: flag.optional(),
  name: z.string().max(512).optional(),
  sourceFx: effectId.optional(),
});
const frame = z.object({
  visible: flag,
  shape: z.object({
    pattern: z.enum(patterns),
    density: integer(1, 6),
    width: range(3, 26),
    depth: range(3, 22),
    rounding: percent,
    warp: percent,
    seed,
    // Diameter input can round the maximum up to the next whole mm.
    gap: range(4, 601),
    drop: range(0, 210),
    stretch: range(-32, 75),
    taper: range(-40, 40),
    waist: range(-40, 30),
    lobes: integer(2, 14),
    bloom: range(0, 52),
    rotation,
    follow: percent,
    twist: range(-240, 240),
    ripple: range(0, 40),
  }),
  finish: z.object({
    plastic: z.enum(["white", "translucent"]),
    opacity: range(12, 92),
    pixels: flag,
    count: integer(1, MAX_BULLETS),
    mode,
    spacing: range(14, 250),
    ties: flag,
    wires: flag,
    lead: range(25, 300),
    ribTies: flag,
    returns: flag,
  }),
  lighting,
});
const bridges = z.object({
  pattern: z.enum(bridgePatterns),
  count: integer(0, 24),
  diameter: range(2, 18),
  placement: z.enum(["Globe", "Ring", "Twin rings"]),
  rotation,
  spread: range(10, 100),
  bow: range(-25, 25),
  waist: range(6, 60),
  solid: range(5, 35),
  blend: range(0, 46),
  joint: range(4, 24),
  waistPosition: range(20, 80),
  innerFlare: range(0, 150),
  outerFlare: range(0, 150),
  lift: range(0, 40),
  pinch: percent,
  columns: integer(3, 10),
  rows: integer(2, 10),
  width: range(10, 65),
  depth: range(1, 8),
  rounding: percent,
  twist: range(-240, 240),
  warp: percent,
  seed,
});
const bloom = z.object({
  shape: z.object({
    layout: z.enum(["rings", "spiral", "rosettes"]),
    rows: integer(3, 15),
    petals: integer(5, 32),
    stagger: percent,
    lean: range(-110, 110),
    sweep: range(-80, 80),
    tilt: range(-90, 90),
    rotation,
    length: range(75, 300),
    width: range(50, 255),
    point: range(18, 125),
    fullness: range(-85, 85),
    lift: percent,
    curl: range(-100, 100),
    cup: range(-100, 100),
    fold: range(-100, 100),
    ripples: integer(1, 9),
    ruffle: percent,
    serration: range(0, 88),
    variation: range(0, 80),
    seed,
  }),
  finish: z.object({
    texture: z.enum(textures),
    scale: range(25, 240),
    relief: percent,
    diffusion: percent,
    transmission: percent,
    pearl: percent,
    edge: percent,
    contrast: percent,
  }),
  depth: range(35, 62),
  count,
});
export const layerHeights = [0.12, 0.16, 0.2, 0.24, 0.28, 0.32];
const layer = z.enum(["sphere", "lattice", "shell"]);
const projectSchema = z.object({
  sphere: z.object({
    type: z.enum(["botanical", "fibonacci"]),
    surface: flag,
    botanical: z.object({ diameter, wiring, bloom }),
    fibonacci: z.object({
      diameter,
      count,
      mode,
      spacing: range(0.01, 1000),
      wiring,
      filament: z.enum(["white", "black"]),
      layerHeight: z.number().refine((h) => layerHeights.includes(h)),
    }),
    lighting,
  }),
  lattice: frame.extend({ bridges }),
  shell: frame,
  view: z.object({
    layer,
    solo: layer.nullable(),
    lights: flag,
    grid: flag,
    playing: flag,
    rotate: flag,
    showSlack: flag,
  }),
});
export type Project = z.infer<typeof projectSchema>;
export const initialProject: Project = {
  sphere: {
    type: "botanical",
    surface: true,
    botanical: {
      diameter: bloomDiameterDefault,
      wiring: "short",
      bloom: bloomDefault,
    },
    fibonacci: {
      diameter: 400,
      count: 600,
      mode: "count",
      spacing: 31,
      wiring: "short",
      filament: "black",
      layerHeight: 0.2,
    },
    lighting: sphereDefault,
  },
  lattice: {
    visible: true,
    shape: middleShapeDefault,
    finish: middleFinishDefault,
    bridges: bridgeDefault,
    lighting: middleDefault,
  },
  shell: {
    visible: true,
    shape: outerDefault,
    finish: finishDefault,
    lighting: shellDefault,
  },
  view: {
    layer: "lattice",
    solo: null,
    lights: true,
    grid: true,
    playing: true,
    rotate: true,
    showSlack: false,
  },
};

export const projectFormat = "led-lodge-settings";
const version = 1;
export function serializeProject(project: Project) {
  return JSON.stringify(
    { format: projectFormat, version, ...project },
    null,
    2,
  );
}

// Parse into fresh objects before touching any live state. No derived meshes,
// pixel coordinates, local preset IDs or browser libraries belong in this file.
export function parseProject(data: unknown): Project {
  if (
    !data ||
    typeof data !== "object" ||
    !("format" in data) ||
    data.format !== projectFormat
  )
    throw new Error(
      "Choose an LED Lodge project settings file from Export → Project settings.",
    );
  if (!("version" in data) || data.version !== version)
    throw new Error(
      "Unsupported settings version. Open the file with the matching version of LED Lodge.",
    );
  const result = projectSchema.safeParse(data);
  if (!result.success)
    throw new Error(
      "Invalid project setting at " +
        result.error.issues[0].path.join(".") +
        ". Your design is unchanged.",
    );
  const f = result.data.sphere.fibonacci;
  if (!fitShape(f.count, f.diameter, f.wiring).within)
    throw new Error(
      "The Fibonacci sphere settings exceed the wire reach or LED spacing limits.",
    );
  return result.data;
}
