import { IcosahedronGeometry, Quaternion, Vector3 } from "three";
import { ConvexHull } from "three/addons/math/ConvexHull.js";
import { fibonacciSphere } from "./core.ts";

export const patterns = [
  "Voronoi",
  "Honeycomb",
  "Geodesic",
  "Kagome",
  "Diamond",
  "Ribs",
] as const;
export type Pattern = (typeof patterns)[number];
export type ShellShape = {
  pattern: Pattern;
  density: number;
  width: number;
  depth: number;
  rounding: number;
  warp: number;
  seed: number;
  gap: number;
  drop: number;
  stretch: number;
  taper: number;
  waist: number;
  lobes: number;
  bloom: number;
  rotation: number;
  follow: number;
  twist: number;
  ripple: number;
};
export const initialShape: ShellShape = {
  pattern: "Voronoi",
  density: 3,
  width: 9,
  depth: 8,
  rounding: 78,
  warp: 35,
  seed: 24,
  gap: 45,
  drop: 0,
  stretch: 5,
  taper: 0,
  waist: 0,
  lobes: 5,
  bloom: 6,
  rotation: 0,
  follow: 0,
  twist: 24,
  ripple: 5,
};
export const initialFinish = {
  plastic: "white" as "white" | "translucent",
  opacity: 46,
  pixels: true,
  count: 72,
  mode: "count" as "count" | "spacing",
  spacing: 90,
  ties: true,
  wires: true,
  lead: 100,
  ribTies: false,
  returns: true,
};
export type Finish = typeof initialFinish;
export const MAX_BULLETS = 1000;
export const bullet = { diameter: 12, barrel: 14, lens: 6 };
const pi = Math.PI;
const north = new Vector3(0, 1, 0);
const east = new Vector3(1, 0, 0);
const center = (points: Vector3[]) =>
  points.reduce((sum, p) => sum.add(p), new Vector3()).normalize();
function randomSequence(seed: number) {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

// Each polygon shares vertex objects with its neighbors. Dualizing the hull
// gives spherical Voronoi cells. Joining edge midpoints gives the Kagome net.
function polyhedra(s: ShellShape, random: () => number) {
  const sites: Vector3[] = [];
  if (s.pattern === "Voronoi") {
    const count = 6 * s.density ** 2 + 8;
    for (const p of fibonacciSphere(count)) {
      const jitter = () => ((random() - 0.5) * 2.9) / Math.sqrt(count);
      sites.push(
        new Vector3(p.x + jitter(), p.y + jitter(), p.z + jitter()).normalize(),
      );
    }
  } else {
    const ico = new IcosahedronGeometry(1, s.density - 1);
    const positions = ico.getAttribute("position");
    const seen = new Set<string>();
    for (let i = 0; i < positions.count; i++) {
      const p = new Vector3().fromBufferAttribute(positions, i);
      const id = p
        .toArray()
        .map((n) => Math.round(n * 1e5))
        .join();
      if (!seen.has(id)) sites.push(p.normalize());
      seen.add(id);
    }
    ico.dispose();
  }
  const hull = new ConvexHull().setFromPoints(sites);
  const cells: Vector3[][] = [];
  const around = new Map(sites.map((p) => [p, [] as Vector3[]]));
  const mids = new Map<(typeof hull.faces)[number]["edge"], Vector3>();
  for (const f of hull.faces) {
    const triangle = [];
    for (const e of [f.edge, f.edge.next, f.edge.prev]) {
      const v = e.head().point;
      if (s.pattern === "Geodesic") triangle.push(v);
      else if (s.pattern === "Kagome") {
        const mid = mids.get(e.twin) ?? center([v, e.tail().point]);
        mids.set(e, mid);
        triangle.push(mid);
        around.get(v)!.push(mid);
      } else around.get(v)!.push(f.normal);
    }
    if (triangle.length) cells.push(triangle);
  }
  if (s.pattern !== "Geodesic") {
    for (const [site, ring] of around) {
      const u = new Vector3()
        .crossVectors(site, Math.abs(site.y) > 0.9 ? east : north)
        .normalize();
      const v = new Vector3().crossVectors(site, u);
      const angle = (p: Vector3) => Math.atan2(p.dot(v), p.dot(u));
      cells.push(ring.sort((a, b) => angle(a) - angle(b)));
    }
  }
  return cells;
}

function latitudes(s: ShellShape) {
  const diamond = s.pattern === "Diamond";
  const n = 4 + 2 * s.density;
  const rows = diamond ? n : 2 + s.density;
  const south = north.clone().negate();
  const rings = Array.from({ length: rows + 1 }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      if (!i) return north;
      if (i === rows) return south;
      const a = (2 * pi * (j + (diamond ? (i % 2) * 0.5 : 0))) / n;
      return new Vector3().setFromSphericalCoords(1, (pi * i) / rows, a);
    }),
  );
  const at = (i: number, j: number) => rings[i][(j + n) % n];
  const cells: Vector3[][] = [];
  for (let j = 0; j < n; j++) {
    if (diamond) {
      for (let i = 0; i < rows - 1; i++) {
        const k = j + (i % 2);
        cells.push([at(i, j), at(i + 1, k - 1), at(i + 2, j), at(i + 1, k)]);
      }
    } else {
      for (let i = 0; i < rows; i++)
        cells.push([
          ...new Set([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]),
        ]);
    }
  }
  return cells;
}

// Deform directions with continuous rotations, then vary the radial envelope.
// Even at a tight waist the inside surface stays outside the inner sphere.
function surface(
  s: ShellShape,
  radius: number,
  phase: number,
  cells: Vector3[][],
  minimumGap: number,
) {
  const warp = (input: Vector3) => {
    const p = input.clone().normalize();
    const flow = s.warp / 420;
    p.applyAxisAngle(east, flow * Math.sin(p.x * 5 + phase));
    p.applyAxisAngle(north, flow * Math.sin(p.y * 6 - phase));
    return p;
  };
  // Put a shared junction at the drop tip even on irregular nets. Compress
  // northern latitudes to keep enough ribs on the longer, tapered surface.
  const align = new Quaternion();
  const height = 1 + s.drop / 100;
  if (s.drop > 0) {
    const pole = cells
      .flat()
      .map(warp)
      .reduce((a, b) => (a.y > b.y ? a : b));
    align.setFromUnitVectors(pole, north);
  }
  const radiusAt = (p: Vector3) => {
    const { x, y, z } = p;
    const band = Math.max(0, 1 - y * y);
    // Radial intersection with a cone tangent to the round lower body.
    const tip =
      y > 1 / height
        ? height / (y + Math.sqrt((height * height - 1) * band)) - 1
        : 0;
    const petal =
      band * (0.5 + 0.5 * Math.cos(s.lobes * Math.atan2(x, z) + phase));
    const wave =
      0.5 +
      0.25 * Math.sin(5 * x + 3 * y + phase) +
      0.25 * Math.sin(4 * z - 5 * y);
    const profile =
      s.stretch * y * y +
      s.taper * y -
      s.waist * band * band +
      s.bloom * petal +
      s.ripple * wave;
    return Math.max(
      radius + minimumGap,
      radius + s.gap + radius * (profile / 100 + tip),
    );
  };
  // Undo the final twist to query the same envelope from a world direction.
  const innerRadius = (direction: Vector3) =>
    radiusAt(
      direction
        .clone()
        .applyAxisAngle(
          north,
          (-pi * (s.twist * direction.y + 2 * s.rotation)) / 360,
        ),
    );
  const map = (input: Vector3) => {
    const p = warp(input);
    if (s.drop > 0) {
      p.applyQuaternion(align);
      if (p.y > 0) {
        p.y *= 1 + (height - 1) * p.y * p.y;
        p.normalize();
      }
    }
    const r = radiusAt(p);
    return p
      .applyAxisAngle(north, (pi * (s.twist * p.y + 2 * s.rotation)) / 360)
      .multiplyScalar(r);
  };
  return { map, innerRadius };
}

export type Mount = { base: Vector3; tangent: Vector3; node: number };
export type Enclosure = {
  innerRadius: (direction: Vector3) => number;
  gap: number;
  pixels: boolean;
};
const sphereMargin = 4,
  frameMargin = 2;
const bulletHeight = bullet.barrel + bullet.lens;

// A middle frame has clearance on both sides. Reserve LED height when
// possible, otherwise leave that region unlit and keep the plastic intact.
export function latticeBounds(gap: number, depth: number, pixels: boolean) {
  const space = gap - sphereMargin - frameMargin;
  const thickness = Math.min(depth, space);

  return {
    thickness,
    min: sphereMargin,
    max: Math.max(
      sphereMargin,
      gap - frameMargin - thickness - (pixels ? bulletHeight : 0),
    ),
  };
}
export function buildLattice(
  s: ShellShape,
  diameter: number,
  enclosure?: Enclosure,
) {
  const random = randomSequence(s.seed);
  const cells = ["Ribs", "Diamond"].includes(s.pattern)
    ? latitudes(s)
    : polyhedra(s, random);
  const { map, innerRadius: profile } = surface(
    s,
    diameter / 2,
    2 * pi * random(),
    cells,
    enclosure ? sphereMargin : 10,
  );
  const radius = diameter / 2;
  let limited = false,
    blocked = 0;
  function fittedRadius(direction: Vector3, fraction: number) {
    const desired = profile(direction);
    if (!enclosure) return desired + fraction * s.depth;
    const gap = enclosure.innerRadius(direction) - radius;
    const { thickness, min, max } = latticeBounds(
      gap,
      s.depth,
      enclosure.pixels,
    );
    const requested =
      desired - radius + ((gap - enclosure.gap) * s.follow) / 100;
    const fit = Math.max(min, Math.min(max, requested));
    if (Math.abs(fit - requested) > 1e-6 || thickness < s.depth) limited = true;
    return radius + fit + fraction * thickness;
  }
  const innerRadius = enclosure
    ? (direction: Vector3) => fittedRadius(direction, 0)
    : profile;
  const vertices: number[] = [],
    indices: number[] = [];
  const candidates: (Mount & { direction: Vector3 })[] = [];
  const half = cells.length > 300 ? 3 : cells.length > 125 ? 4 : 7;
  const seams = new Map<string, number>();
  const ribs: [number, number][] = [];
  // Map each crest to the seam directly under it on the same rib.
  const ribSeams = new Map<number, number>();
  let minY = Infinity,
    maxY = -Infinity,
    extent = 0;
  function vertex(p: Vector3, height: number, shared: boolean) {
    const v = p.clone();
    if (enclosure) {
      v.normalize();
      v.multiplyScalar(fittedRadius(v, height / s.depth));
    } else v.setLength(p.length() + height);
    const key = shared
      ? v
          .toArray()
          .map((x) => Math.round(x * 1e5))
          .join()
      : "";
    const existing = shared ? seams.get(key) : undefined;
    if (existing !== undefined) return existing;
    const id = vertices.length / 3;
    vertices.push(v.x, v.y, v.z);
    minY = Math.min(v.y, minY);
    maxY = Math.max(v.y, maxY);
    extent = Math.max(extent, v.length());
    if (shared) seams.set(key, id);
    return id;
  }

  // Sweep a rounded cross section from the shared crest of each rib,
  // around the lip of a window and back to the shared inner seam.
  for (const cell of cells) {
    const c = center(cell);
    const mid = cell.map((p, i) => center([p, cell[(i + 1) % cell.length]]));
    const surfaceCenter = map(c);
    const avgRadius =
      mid.reduce((a, m) => a + map(m).distanceTo(surfaceCenter), 0) /
      cell.length;
    const inset = Math.min(0.64, s.width / (2 * avgRadius));
    const rows: number[][] = [];
    for (let i = 0; i < cell.length; i++) {
      const a = mid[(i + cell.length - 1) % cell.length],
        b = cell[i],
        d = mid[i];
      const arc = [];
      for (let k = 0; k < 2 * half; k++) {
        const t = k / (2 * half);
        const spine =
          t < 0.5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(d, t * 2 - 1);
        const curve = a
          .clone()
          .multiplyScalar((1 - t) ** 2)
          .addScaledVector(b, 2 * t * (1 - t))
          .addScaledVector(d, t * t);
        const opening = spine
          .clone()
          .lerp(curve, s.rounding / 100)
          .normalize()
          .lerp(c, inset);
        const crest = map(spine),
          lip = map(opening);
        const row: number[] = [];
        for (let j = 0; j <= 8; j++) {
          const angle = (pi * j) / 8;
          const lateral = j === 8 ? 0 : Math.sin(angle);
          const p = crest
            .clone()
            .lerp(lip, lateral)
            .setLength(crest.length() * (1 - lateral) + lip.length() * lateral);
          row.push(
            vertex(
              p,
              s.depth * (0.5 + 0.5 * Math.cos(angle)),
              j === 0 || j === 8,
            ),
          );
          if (!j) arc.push(new Vector3().fromArray(vertices, row[0] * 3));
        }
        rows.push(row);
      }
      // One half-edge per cell runs from a junction to an edge midpoint.
      // Both adjacent cells have the same winding, so they cover opposite halves.
      const end = map(d);
      const endId = vertex(end, s.depth, true);
      arc.push(new Vector3().fromArray(vertices, endId * 3));
      for (let k = 1; k <= half; k++) {
        const base = arc[half + k];
        if (
          enclosure &&
          enclosure.innerRadius(base.clone().normalize()) - base.length() <
            bulletHeight + frameMargin - 1e-6
        ) {
          blocked++;
          continue;
        }
        candidates.push({
          node: k === half ? endId : rows[rows.length - half + k][0],
          direction: b
            .clone()
            .lerp(d, k / half)
            .normalize(),
          base,
          tangent: arc[Math.min(2 * half, half + k + 1)]
            .clone()
            .sub(arc[half + k - 1])
            .normalize(),
        });
      }
    }
    rows.forEach((r, i) => {
      ribSeams.set(r[0], r[8]);
      const next = rows[(i + 1) % rows.length];
      if (r[0] < next[0]) ribs.push([r[0], next[0]]);
      for (let j = 0; j < r.length - 1; j++)
        indices.push(r[j], next[j], r[j + 1], r[j + 1], next[j], next[j + 1]);
    });
  }
  // Center the preview on the whole assembly, leaving the physical origin
  // and exported coordinates at the center of the Fibonacci sphere.
  const centerY = (minY + maxY) / 2;
  let viewRadius = diameter / 2 + Math.abs(centerY);
  let horizontalRadius = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    const radial = Math.hypot(vertices[i], vertices[i + 2]);
    horizontalRadius = Math.max(horizontalRadius, radial);
    viewRadius = Math.max(
      viewRadius,
      Math.hypot(radial, vertices[i + 1] - centerY),
    );
  }
  return {
    innerRadius,
    limited,
    blocked,
    centerY,
    viewRadius,
    bodyWidth: horizontalRadius * 2,
    vertices,
    indices,
    candidates,
    ribs,
    ribSeams,
    windows: cells.length,
    extent,
    minY,
    maxY,
  };
}
export type Lattice = ReturnType<typeof buildLattice>;

// Farthest-point sampling spreads a requested pixel budget across the ribs.
// Sample before deformation to keep pixels on the same ribs while sculpting,
// but enforce separation against the actual deformed positions in millimeters.
export function placeBullets(
  lattice: Lattice,
  count: number,
  spacing?: number,
) {
  const minDistance = Math.max(bullet.diameter + 2, spacing ?? 0);
  const { candidates } = lattice;
  if (!candidates.length) return [];
  const nearest = new Float64Array(candidates.length).fill(Infinity);
  const chosen: typeof candidates = [];
  let pick = 0;
  while (chosen.length < count) {
    const mount = candidates[pick];
    chosen.push(mount);
    let best = 0;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (!nearest[i]) continue;
      const distance = mount.base.distanceToSquared(candidate.base);
      // For a spacing target, fill the largest physical gaps first.
      const score =
        spacing === undefined
          ? mount.direction.distanceToSquared(candidate.direction)
          : distance;
      nearest[i] =
        distance < minDistance ** 2 ? 0 : Math.min(nearest[i], score);
      if (nearest[i] > best) {
        pick = i;
        best = nearest[i];
      }
    }
    if (!best) break;
  }
  const band = (p: Vector3) =>
    Math.floor((1 - p.y / p.length()) * Math.sqrt(chosen.length / 8));
  const angle = (p: Vector3) => Math.atan2(p.x, p.z);
  return chosen.sort(
    ({ direction: a }, { direction: b }) =>
      band(a) - band(b) || (angle(a) - angle(b)) * (band(a) % 2 ? -1 : 1),
  );
}
