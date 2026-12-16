import { Line3, QuadraticBezierCurve3, Vector3 } from "three";
import { GOLDEN_ANGLE } from "./core.ts";
import { bullet, type Lattice, type Mount } from "./lattice.ts";

export type BridgePreview = false | "structure" | "highlight" | "detail";
export const bridgePatterns = [
  "Voronoi",
  "Honeycomb",
  "Diamond",
  "Geodesic",
  "Ribs",
  "Rod",
] as const;
export const bridgeDefault = {
  pattern: "Voronoi" as (typeof bridgePatterns)[number],
  waist: 18,
  solid: 20,
  blend: 26,
  joint: 12,
  waistPosition: 46,
  innerFlare: 32,
  outerFlare: 60,
  lift: 24,
  pinch: 65,
  columns: 5,
  rows: 5,
  width: 26,
  depth: 3,
  rounding: 89,
  twist: 35,
  warp: 36,
  seed: 18,
  count: 8,
  diameter: 7,
  placement: "Globe" as "Globe" | "Ring" | "Twin rings",
  rotation: 0,
  spread: 100,
  bow: 8,
};
export const footRatio = 0.63;
export type BridgeSettings = typeof bridgeDefault;
export type Bridge = {
  inner: Vector3;
  control: Vector3;
  outer: Vector3;
  length: number;
  innerRise: number;
  // Crest points used by the open inner rim. Rods use the center instead.
  roots: Vector3[];
  shellRoots: Vector3[];
};

function targets(s: BridgeSettings) {
  return Array.from({ length: s.count }, (_, i) => {
    let y = 1 - (2 * (i + 0.5)) / s.count;
    let angle = i * GOLDEN_ANGLE;
    if (s.placement === "Ring") {
      angle = (2 * Math.PI * i) / s.count;
      y = 0;
    } else if (s.placement === "Twin rings") {
      const top = Math.ceil(s.count / 2);
      const above = i < top;
      angle =
        2 * Math.PI * (above ? i / top : (i - top + 0.5) / (s.count - top));
      y = above ? 0.72 : -0.72;
    }
    return new Vector3().setFromSphericalCoords(
      1,
      Math.acos((y * s.spread) / 100),
      angle + (s.rotation * Math.PI) / 180,
    );
  });
}

function anchors(frame: Lattice, underside: boolean) {
  return Array.from(frame.ribSeams, ([crest, seam]) => {
    const p = new Vector3().fromArray(
      frame.vertices,
      3 * (underside ? seam : crest),
    );
    return { p, axis: p.clone().normalize() };
  });
}

export function mouthRadius(s: BridgeSettings, span: number, shell = false) {
  const scale = Math.min(
    1,
    span / (s.waist + Math.max(s.innerFlare, s.outerFlare)),
  );
  return ((s.waist + (shell ? s.outerFlare : s.innerFlare)) * scale) / 2;
}

// Spread the open mouth across clear sections of the surrounding ribs.
// Work in the bridge's cross-section so a bowed or tilted span still has
// an even distribution of roots around the rim.
function rimRoots(
  inside: ReturnType<typeof anchors>,
  inner: Vector3,
  outer: Vector3,
  bulbs: Line3[],
  radius: number,
) {
  const axis = outer.clone().sub(inner).normalize();
  const closest = new Vector3();
  const candidates = [];
  for (const { p } of inside) {
    const offset = p.clone().sub(inner);
    if (offset.lengthSq() > (radius * 1.65) ** 2) continue;
    const radial = offset.projectOnPlane(axis);
    const distance = radial.length();
    if (distance < radius * 0.55 || distance > radius * 1.6) continue;
    let space = 18;
    for (const bulb of bulbs) {
      space = Math.min(
        space,
        bulb.closestPointToPoint(p, true, closest).distanceTo(p),
      );
    }
    if (space < 12.25) continue;
    candidates.push({
      point: p,
      dir: radial.normalize(),
      score: Math.abs(distance - radius) + 1.05 * (18 - space),
    });
  }
  const picked: typeof candidates = [];
  for (const root of candidates.sort((a, b) => a.score - b.score)) {
    if (picked.every((r) => r.dir.dot(root.dir) < 0.5)) picked.push(root);
    if (picked.length === 4) break;
  }
  // In a dense patch, shift the mouth sideways onto the known free crest
  // instead of reducing its diameter to a pin.
  return picked.length ? picked.map((r) => r.point) : [inner];
}

// Snap both ends to existing ribs. Never move an LED or reorder a string to
// fit a support. Reject near-tangential spans and occupied inner contacts.
export function planBridges(
  inner: Lattice,
  outer: Lattice,
  mounts: Mount[],
  s: BridgeSettings,
) {
  const result: Bridge[] = [];
  if (!s.count) return result;
  const inside = anchors(inner, false),
    outside = anchors(outer, true);
  const bulbs = mounts.map(
    ({ base }) =>
      new Line3(
        base,
        base.clone().add(base.clone().setLength(bullet.barrel + bullet.lens)),
      ),
  );
  const clearance = (s.diameter / 2 + bullet.diameter / 2 + 1) ** 2;
  const footClearance = (s.diameter * footRatio + bullet.diameter / 2 + 1) ** 2;
  const spacing = (s.diameter * 1.6) ** 2;
  const v = new Vector3(),
    closest = new Vector3();
  for (const target of targets(s)) {
    const candidates = inside.filter(
      ({ axis, p }) =>
        axis.dot(target) > 0.82 &&
        result.every((b) => b.inner.distanceToSquared(p) >= spacing),
    );
    candidates.sort((a, b) => b.axis.dot(target) - a.axis.dot(target));
    for (const { p, axis } of candidates) {
      if (mounts.some((m) => m.base.distanceToSquared(p) < footClearance))
        continue;
      let end: Vector3 | undefined;
      let best = 0.95;
      for (const { p: q, axis: normal } of outside) {
        const score = normal.dot(axis);
        if (score <= best) continue;
        v.subVectors(q, p);
        if (
          v.lengthSq() < 1e-6 ||
          v.dot(axis) < 0.65 * v.length() ||
          result.some((b) => b.outer.distanceToSquared(q) < spacing)
        )
          continue;
        best = score;
        end = q;
      }
      if (!end) continue;
      const side = new Vector3().crossVectors(new Vector3(0, 1, 0), axis);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      const control = p
        .clone()
        .lerp(end, 0.5)
        .addScaledVector(side.normalize(), (p.distanceTo(end) * s.bow) / 50);
      const curve = new QuadraticBezierCurve3(p, control, end);
      const length = curve.getLength();
      // Check the inner end of a bowed bridge against nearby barrels.
      const nearby = bulbs.filter(
        (b) => b.start.distanceToSquared(p) < 65 ** 2,
      );
      let clear = true;
      for (let i = 0; i <= 16 && clear; i++) {
        curve.getPointAt((Math.min(1, 42 / length) * i) / 16, v);
        clear = !nearby.some(
          (b) =>
            b.closestPointToPoint(v, true, closest).distanceToSquared(v) <
            clearance,
        );
      }
      if (!clear) continue;
      // Only the spaces between roots need to arch over the lenses.
      const innerRise =
        s.pattern !== "Rod" && nearby.length
          ? Math.min(length * 0.21, s.lift)
          : 0;
      const radius = mouthRadius(s, length);
      const roots =
        s.pattern === "Rod"
          ? []
          : rimRoots(
              inside,
              p,
              end,
              bulbs.filter((b) => b.start.distanceTo(p) < radius * 1.65 + 40),
              radius,
            );
      const shellRoots =
        s.pattern === "Rod"
          ? []
          : rimRoots(outside, end, p, [], mouthRadius(s, length, true));
      result.push({
        inner: p,
        outer: end,
        control,
        length,
        innerRise,
        roots,
        shellRoots,
      });
      break;
    }
  }
  return result;
}
