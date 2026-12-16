import { Vector3, MathUtils } from "three";
import { GOLDEN_ANGLE } from "./core.ts";

export const textures = [
  "Opal",
  "Veins",
  "Pleats",
  "Frost",
  "Cells",
  "Silk",
] as const;
const lotus = {
  layout: "rings" as "rings" | "spiral" | "rosettes",
  rows: 8,
  petals: 14,
  stagger: 47,
  lean: 22,
  sweep: 15,
  tilt: 48,
  rotation: 15,
  length: 195,
  width: 155,
  point: 62,
  fullness: 12,
  lift: 78,
  curl: 10,
  cup: 36,
  fold: 16,
  ripples: 4,
  ruffle: 9,
  serration: 0,
  variation: 6,
  seed: 34,
};
export type BloomShape = typeof lotus;
export const forms: Record<string, BloomShape> = {
  Lotus: lotus,
  Dahlia: {
    ...lotus,
    rows: 11,
    petals: 21,
    layout: "spiral",
    width: 153,
    point: 44,
    fullness: 44,
    lift: 96,
    lean: 43,
    sweep: 27,
    cup: 80,
    curl: 24,
    fold: 4,
    ruffle: 0,
  },
  Agave: {
    ...lotus,
    layout: "spiral",
    rows: 6,
    petals: 15,
    lean: 38,
    sweep: -32,
    length: 240,
    width: 98,
    fullness: -48,
    point: 87,
    lift: 99,
    fold: 66,
    cup: -18,
    curl: 12,
    ruffle: 0,
    tilt: 15,
  },
  Ginkgo: {
    ...lotus,
    rows: 7,
    petals: 12,
    point: 29,
    fullness: 79,
    lean: 34,
    sweep: 37,
    width: 169,
    ruffle: 53,
    ripples: 3,
    curl: -30,
    serration: 13,
    variation: 13,
  },
  Peony: {
    ...lotus,
    rows: 9,
    petals: 13,
    point: 30,
    fullness: 28,
    width: 194,
    length: 173,
    cup: 49,
    ruffle: 47,
    ripples: 3,
    curl: -42,
    variation: 27,
    lean: -25,
  },
  Fern: {
    ...lotus,
    rows: 6,
    petals: 13,
    length: 206,
    width: 117,
    point: 76,
    fullness: -9,
    lean: -54,
    sweep: 27,
    tilt: 0,
    serration: 72,
    ripples: 6,
    fold: 57,
    cup: 0,
    ruffle: 23,
    variation: 12,
  },
};
export const initialDiffuser = {
  texture: "Veins" as (typeof textures)[number],
  scale: 100,
  relief: 70,
  diffusion: 45,
  transmission: 77,
  pearl: 33,
  edge: 65,
  contrast: 88,
};
export type Diffuser = typeof initialDiffuser;
export const initialBotanical = {
  shape: lotus,
  finish: initialDiffuser,
  depth: 55,
  count: 260,
};
export type Botanical = typeof initialBotanical;
const TAU = Math.PI * 2,
  rad = Math.PI / 180;
const xAxis = new Vector3(1, 0, 0),
  yAxis = new Vector3(0, 1, 0);
export const linerRadius = 0.68;
export function anchors(s: BloomShape) {
  const result: { phi: number; theta: number; roll: number }[] = [];
  if (s.layout === "rosettes") {
    for (let k = 0; k < s.rows; k++) {
      const phi = Math.acos(1 - (2 * (k + 0.5)) / s.rows);
      for (let j = 0; j < s.petals; j++) {
        result.push({
          phi,
          theta: GOLDEN_ANGLE * k,
          roll: (TAU * j) / s.petals,
        });
      }
    }
    return result;
  }
  for (let row = 0; row < s.rows; row++) {
    const phi = (Math.PI * (row + 0.5)) / s.rows;
    const n = Math.max(3, Math.round(s.petals * Math.sin(phi)));
    for (let j = 0; j < n; j++)
      result.push({
        phi,
        roll: 0,
        theta: (TAU * (j + (row * s.stagger) / 100)) / n,
      });
  }
  if (s.layout === "spiral") {
    result.forEach((p, i) => {
      p.phi = Math.acos(1 - (2 * (i + 0.5)) / result.length);
      p.theta =
        i * GOLDEN_ANGLE + ((i / result.length) * TAU * (s.stagger - 50)) / 12;
    });
  }
  return result;
}

// Each blade has its own curved midrib and a tangent frame along it. Radial
// lift forms overlapping shingles. Keep a continuous opal liner underneath.
export function buildBloom(s: BloomShape) {
  const sites = anchors(s);
  const rows = Math.max(28, s.ripples * 7);
  const cols = s.ruffle > 30 && sites.length < 180 ? 28 : 16;
  const stride = (rows + 1) * (cols + 1);
  const vertices = new Float32Array(sites.length * stride * 3);
  const uv = new Float32Array(sites.length * stride * 2);
  const indices = new Uint32Array(sites.length * rows * cols * 6);
  let idx = 0,
    seed = s.seed;
  const jitter = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return ((seed / 2147483648 - 1) * s.variation) / 100;
  };
  const pose = (p: Vector3) =>
    p
      .applyAxisAngle(xAxis, s.tilt * rad)
      .applyAxisAngle(yAxis, s.rotation * rad);
  const v = new Vector3();
  let maxRadius = 0;
  const rosettes = s.layout === "rosettes";
  const pitch = rosettes ? 1.72 / Math.sqrt(s.rows) : Math.PI / s.rows;
  sites.forEach(({ phi, theta, roll }, k) => {
    const normal = pose(new Vector3().setFromSphericalCoords(1, phi, theta));
    const right = pose(new Vector3(Math.cos(theta), 0, -Math.sin(theta)));
    const up = normal.clone().cross(right).applyAxisAngle(normal, roll);
    if (rosettes) {
      // Grow blades outward in a local tangent plane at each flower center.
      right.crossVectors(up, normal);
      const offset = pitch * (0.54 + s.stagger * 0.009);
      normal.applyAxisAngle(right, -offset);
      up.applyAxisAngle(right, -offset);
    }
    up.applyAxisAngle(normal, -rad * (s.lean + 38 * jitter()));
    right.crossVectors(up, normal);
    const length = Math.min(
      2.4,
      ((pitch * s.length) / 100) * (1 + 0.42 * jitter()),
    );
    const halfWidth = Math.min(
      1.1,
      (((Math.PI / s.petals) * (rosettes ? pitch * 1.3 : 1) * s.width) / 100) *
        (1 + 0.4 * jitter()),
    );
    const lift = 0.11 + (0.19 * s.lift) / 100 + 0.04 * jitter();
    const phase = jitter() * Math.PI;
    for (let i = 0; i <= rows; i++) {
      // Use extra samples at the rounded ends. Fade the transverse
      // ruffle as the edges converge so the tip stays a single curve.
      const q = i / rows;
      const t = q - (0.7 * Math.sin(TAU * q)) / TAU;
      const envelope = Math.sin(Math.PI * t);
      const wave = Math.sin(t * TAU * s.ripples + phase);
      const bell =
        Math.pow(Math.max(0.000001, envelope), s.point / 100) *
        (1 + (s.fullness / 100) * (2 * t - 1));
      const breadth =
        halfWidth * bell * (1 - (s.serration / 100) * (0.5 - 0.5 * wave));
      const angle = length * (t - 0.52);
      const sweep = s.sweep * rad * length * (t * t - 0.25) * 0.52;
      const ruffle = 0.00034 * s.ruffle * t * t * Math.sqrt(envelope);
      const growth = Math.pow(t, 1.85 - s.lift * 0.012);
      const crown = rosettes ? 0.095 * envelope : 0;
      for (let j = 0; j <= cols; j++) {
        const u = (2 * j) / cols - 1,
          edge = Math.abs(u);
        const lateral = sweep + breadth * u;
        const along = angle + ruffle * Math.sin(u * 11 + phase);
        v.copy(normal)
          .multiplyScalar(Math.cos(along))
          .addScaledVector(up, Math.sin(along))
          .addScaledVector(right, lateral)
          .normalize();
        const cup = s.cup * 0.0011 * u * u;
        const rib = s.fold * 0.0009 * (1 - Math.sqrt(u * u + 0.003));
        const flute =
          s.ruffle *
          0.00062 *
          (wave * edge * edge + 0.5 * Math.sin(13 * u + phase) * t);
        const r = MathUtils.clamp(
          linerRadius +
            0.006 +
            lift * growth +
            envelope * (cup + rib + flute) +
            s.curl * 0.0011 * t * t * t +
            crown,
          0.675,
          1.12,
        );
        maxRadius = Math.max(maxRadius, r);
        const id = k * stride + i * (cols + 1) + j;
        v.multiplyScalar(r).toArray(vertices, id * 3);
        uv[id * 2] = j / cols;
        uv[id * 2 + 1] = t;
        if (i && j) {
          const a = id - cols - 2,
            b = a + 1,
            c = id - 1;
          indices[idx++] = a;
          indices[idx++] = b;
          indices[idx++] = id;
          indices[idx++] = a;
          indices[idx++] = id;
          indices[idx++] = c;
        }
      }
    }
  });
  // Normalize outward relief without ever rescaling the internal LED globe.
  for (let i = 0; i < vertices.length; i += 3) {
    v.fromArray(vertices, i);
    const r = v.length();
    v.setLength(
      linerRadius +
        (r - linerRadius) *
          (r < linerRadius ? 1 : (1 - linerRadius) / (maxRadius - linerRadius)),
    ).toArray(vertices, i);
  }
  return { vertices, indices, uv, count: sites.length };
}
