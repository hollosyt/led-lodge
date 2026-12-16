import { bullet, type Mount } from "./lattice.ts";
import {
  Line3,
  BufferGeometry,
  Float32BufferAttribute,
  Vector2,
  Vector3,
} from "three";
import { mouthRadius, type Bridge, type BridgeSettings } from "./bridges.ts";

const tau = Math.PI * 2;
type Cell = Vector2[];
const mid = (a: Vector2, b: Vector2) => a.clone().lerp(b, 0.5);

// Clip a cell against the bisector of two sites in the unrolled wall.
// Repeating the sites across the seam keeps the same windows on both sides.
function clip(cell: Cell, a: Vector2, b: Vector2) {
  const n = b.clone().sub(a);
  const offset = n.dot(mid(a, b));
  const result: Cell = [];
  for (let i = 0; i < cell.length; i++) {
    const p = cell[i],
      q = cell[(i + 1) % cell.length];
    const d = n.dot(p) - offset,
      e = n.dot(q) - offset;
    if (d <= 0) result.push(p);
    if ((d < 0 && e > 0) || (d > 0 && e < 0))
      result.push(p.clone().lerp(q, d / (d - e)));
  }
  return result;
}

function windows(s: BridgeSettings) {
  const { columns: n, rows: m, pattern } = s;
  const cells: Cell[] = [];
  let seed = s.seed;
  const jitter = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return pattern === "Voronoi" ? (seed / 4294967296 - 0.5) * 0.79 : 0;
  };
  if (pattern === "Voronoi" || pattern === "Honeycomb") {
    const sites = Array.from({ length: n * m }, (_, i) => {
      const j = Math.floor(i / n);
      return new Vector2(
        (i % n) + 0.5 + 0.5 * (j % 2) + jitter(),
        j + 0.5 + jitter(),
      );
    });
    for (const a of sites) {
      let cell = [
        new Vector2(a.x - n / 2, 0),
        new Vector2(a.x + n / 2, 0),
        new Vector2(a.x + n / 2, m),
        new Vector2(a.x - n / 2, m),
      ];
      for (const p of sites)
        for (const dx of [-n, 0, n]) {
          if (p === a && !dx) continue;
          if (Math.abs(p.y - a.y) > 4 || Math.abs(p.x + dx - a.x) > 4) continue;
          cell = clip(cell, a, new Vector2(p.x + dx, p.y));
        }
      cells.push(cell);
    }
  } else {
    const at = (i: number, j: number) =>
      new Vector2(i + (pattern !== "Ribs" && j % 2 ? 0.5 : 0), j);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const k = i + (j % 2);
        if (pattern === "Ribs")
          cells.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
        else if (pattern === "Geodesic") {
          cells.push(
            [at(i, j), at(i + 1, j), at(k, j + 1)],
            [at(k, j + 1), at(k - 1, j + 1), at(i, j)],
          );
        } else {
          if (j === 0) cells.push([at(i, 0), at(i + 1, 0), at(i, 1)]);
          if (j === m - 1)
            cells.push([at(k, j + 1), at(k - 1, j + 1), at(i, j)]);
          else
            cells.push([
              at(i, j),
              at(k, j + 1),
              at(i, j + 2),
              at(k - 1, j + 1),
            ]);
        }
      }
  }
  return cells;
}

// Build the topology once for all contacts. Each window rolls from the
// outside crest, around a rounded lip and back to the inside of the wall.
export function bridgeTemplate(s: BridgeSettings) {
  const vertices: Vector3[] = [],
    indices: number[] = [];
  const seams = new Map<string, number>();
  const subdivisions = s.columns * s.rows > 45 ? 3 : 5;
  const faces = 6;
  function vertex(p: Vector2, h: number, shared: boolean) {
    const u = p.x / s.columns - Math.floor(p.x / s.columns);
    const key = shared
      ? [Math.round(u * 1e6) % 1e6, Math.round(p.y * 1e6), h].join()
      : "";
    const prev = shared ? seams.get(key) : undefined;
    if (prev !== undefined) return prev;
    const id =
      vertices.push(new Vector3(u, low * s.rows + p.y * (1 - low - high), h)) -
      1;
    if (shared) seams.set(key, id);
    return id;
  }
  // The terminal bands share their first ring with the window edges.
  // Each column travels down the outside, around a rounded return and
  // back up the inside, with identical indexing on neighboring cells.
  const edgeColumns = new Map<number, number[]>();
  const span = s.solid / 100;
  const low = Math.min(span, (s.waistPosition / 100) * 0.76);
  const high = Math.min(span, (1 - s.waistPosition / 100) * 0.76);
  function column(row: number[], shell: boolean) {
    const cached = edgeColumns.get(row[0]);
    if (cached) return cached;
    const x = vertices[row[0]].x;
    const side = shell ? high : low;
    const add = (fraction: number, h: number) =>
      vertices.push(
        new Vector3(
          x,
          s.rows * (shell ? 1 - side * fraction : side * fraction),
          h,
        ),
      ) - 1;
    const steps = 12;
    const band = [row[0]];
    for (let i = 1; i <= steps; i++) band.push(add(1 - (0.8 * i) / steps, 1));
    for (let i = 1; i < 10; i++) {
      const angle = (i * Math.PI) / 10;
      band.push(add(0.2 * (1 - Math.sin(angle)), Math.cos(angle)));
    }
    for (let i = steps; i > 0; i--) band.push(add(1 - (0.8 * i) / steps, -1));
    band.push(row[faces]);
    edgeColumns.set(row[0], band);
    return band;
  }
  for (const cell of windows(s)) {
    const c = cell
      .reduce((v, p) => v.add(p), new Vector2())
      .divideScalar(cell.length);
    const rows: number[][] = [];
    cell.forEach((b, i) => {
      const a = mid(cell[(i + cell.length - 1) % cell.length], b),
        d = mid(b, cell[(i + 1) % cell.length]);
      const steps = (p: Vector2) =>
        (p.y === 0 || p.y === s.rows) && p.y === b.y
          ? Math.max(7, Math.ceil(75 / s.columns))
          : subdivisions;
      const left = steps(a),
        right = steps(d);
      for (let k = 0; k < left + right; k++) {
        const t = k < left ? k / (2 * left) : 0.5 + (k - left) / (2 * right);
        const spine =
          t < 0.5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(d, t * 2 - 1);
        const lip = a
          .clone()
          .multiplyScalar((1 - t) ** 2)
          .addScaledVector(b, 2 * t * (1 - t))
          .addScaledVector(d, t * t);
        // Fade window size down as each lattice cell meets a solid shoulder.
        const edge = 1 - smooth(Math.min(c.y, s.rows - c.y) / 1.25);
        lip
          .lerp(spine, 1 - s.rounding / 100)
          .lerp(c, s.width / 100 + edge * 0.2);
        const row = [];
        for (let j = 0; j <= faces; j++) {
          const angle = (Math.PI * j) / faces;
          const shared = j === 0 || j === faces;
          row.push(
            vertex(
              shared ? spine : spine.clone().lerp(lip, Math.sin(angle)),
              Math.cos(angle),
              shared,
            ),
          );
        }
        rows.push(row);
      }
    });
    rows.forEach((a, i) => {
      const b = rows[(i + 1) % rows.length];
      for (let k = 0; k < faces; k++)
        indices.push(a[k], b[k], a[k + 1], a[k + 1], b[k], b[k + 1]);
      const v = vertices[a[0]].y;
      if (
        (Math.abs(v - low * s.rows) < 1e-8 ||
          Math.abs(v - (1 - high) * s.rows) < 1e-8) &&
        v === vertices[b[0]].y
      ) {
        const first = column(a, v > s.rows / 2),
          second = column(b, v > s.rows / 2);
        for (let k = 0; k < first.length - 1; k++) {
          indices.push(
            second[k],
            first[k],
            first[k + 1],
            second[k],
            first[k + 1],
            second[k + 1],
          );
        }
      }
    });
  }
  return { vertices, indices };
}

// Diameter controls refer to the middle surface of the lattice. Compress
// the profile on very short spans so adjacent ribs can still be explored.
export function profile(s: BridgeSettings, span: number, y: number) {
  const scale = Math.min(
    1,
    span / (s.waist + Math.max(s.innerFlare, s.outerFlare)),
  );
  const t = Math.max(0, Math.min(1, y / s.rows));
  const waist = s.waistPosition / 100;
  const d = t < waist ? 1 - t / waist : (t - waist) / (1 - waist);
  const flare = t < waist ? s.innerFlare : s.outerFlare;
  return {
    radius: ((s.waist + flare * d ** (1.1 + s.pinch * 0.028)) * scale) / 2,
    along: t,
  };
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

// Fit a continuous, rounded skirt through adjacent crests. The space between
// the crests arches toward the waist. The outer end uses the same construction
// in reverse, landing on the underside of the shell.
function landing(b: Bridge, s: BridgeSettings, axis: Vector3, shell: boolean) {
  const radius = mouthRadius(s, b.length, shell);
  const center = shell ? b.outer : b.inner;
  const direction = shell ? -1 : 1;
  const offset = new Vector3();
  const roots = (shell ? b.shellRoots : b.roots).map((point) => {
    const dir = point.clone().sub(center).projectOnPlane(axis);
    const distance = dir.length();
    if (!distance) {
      offset
        .crossVectors(
          Math.abs(axis.y) < 0.95 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0),
          axis,
        )
        .setLength(radius);
      dir.copy(offset).negate();
    }
    return { point, dir: dir.normalize(), distance: distance || radius };
  });
  const archHeight = Math.min(
    b.length * 0.17,
    shell ? radius * 0.53 : b.innerRise || radius * 0.27,
  );
  const embed = Math.min(2.8, b.length * 0.05);
  const target = new Vector3(),
    fork = new Vector3();
  // The shell is sparse. Draw the flare out along its branches so that
  // the cross section becomes a saddle that follows the supporting rib.
  const across = Math.min(1, Math.max(0.31, (s.joint * 0.65) / radius));

  const extent = shell ? 1 - s.waistPosition / 100 : s.waistPosition / 100;
  return (v: Vector3, ray: Vector3, t: number) => {
    if (t >= extent) return;
    let weight = 0,
      distance = 0,
      height = 0,
      arch = 1,
      alignment = 0;
    fork.set(0, 0, 0);
    for (const root of roots) {
      const cosine = root.dir.dot(ray);
      alignment = Math.max(alignment, cosine);
      const chord = Math.sqrt(Math.max(0, 2 - 2 * cosine));
      if (shell && cosine > 0)
        fork.addScaledVector(root.dir, root.distance * cosine);
      const w = 1 - smooth(chord);
      weight += w;
      distance += w * (root.distance - radius);
      height += w * (root.point.length() - center.length());
      const run = chord * root.distance;
      arch = Math.min(arch, smooth((run - 3) / Math.max(16, radius * 0.82)));
    }
    const spread = radius + distance / Math.max(1, weight);
    target.copy(center).add(offset).addScaledVector(ray, spread);
    if (shell) {
      const pull = 1 - across;
      target.addScaledVector(fork, pull).addScaledVector(ray, -spread * pull);
      arch = 1 - alignment * alignment;
    }
    const surface =
      center.length() +
      height / Math.max(1, weight) +
      direction * (arch * archHeight - embed);
    const along = target.dot(axis);
    const delta = surface * surface - target.lengthSq() + along * along;
    if (delta > 0 && along > 0)
      target.addScaledVector(axis, Math.sqrt(delta) - along);
    else target.setLength(surface);
    const blend = (1 - t / extent) ** 1.6;
    v.addScaledVector(target.sub(center).addScaledVector(ray, -radius), blend);
  };
}

// At the foot, bend the plastic around the nearest mounted lens without
// moving the LED or choking the entire opening down to a single point.
function avoidPixels(b: Bridge, s: BridgeSettings, mounts: Mount[]) {
  const reach = mouthRadius(s, b.length) * 2 + 50;
  const bulbs = mounts
    .filter((m) => m.base.distanceToSquared(b.inner) < reach * reach)
    .map(
      ({ base }) =>
        new Line3(
          base,
          base.clone().setLength(base.length() + bullet.barrel + bullet.lens),
        ),
    );
  const closest = new Vector3(),
    delta = new Vector3();
  return (v: Vector3) => {
    let lift = 0;
    for (const line of bulbs) {
      const base = line.start;
      if (base.distanceToSquared(v) > 40 ** 2) continue;
      closest.copy(v).setLength(base.length());
      const gap = closest.distanceTo(base);
      lift = Math.max(
        lift,
        (base.length() + b.innerRise + 3 - v.length()) * smooth((12 - gap) / 6),
      );
    }
    if (lift > 0) v.setLength(v.length() + lift);
    for (const line of bulbs) {
      line.closestPointToPoint(v, true, closest);
      delta.subVectors(v, closest);
      if (delta.lengthSq() < 7.6 ** 2)
        v.copy(closest).add(delta.setLength(7.6));
    }
  };
}

export function bridgeMesh(
  b: Bridge,
  s: BridgeSettings,
  template: ReturnType<typeof bridgeTemplate>,
  mounts: Mount[],
) {
  const { inner, outer, control } = b;
  const axis = outer.clone().sub(inner).normalize();
  const x = new Vector3()
    .crossVectors(
      Math.abs(axis.y) < 0.95 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0),
      axis,
    )
    .normalize();
  const z = axis.clone().cross(x);
  const positions = new Float32Array(template.vertices.length * 3);
  const v = new Vector3(),
    outward = new Vector3();
  const lower = landing(b, s, axis, false),
    upper = landing(b, s, axis, true);
  const clear = avoidPixels(b, s, mounts);
  const waist = s.waistPosition / 100,
    phase = s.seed * 2.39996;
  template.vertices.forEach(({ x: u, y, z: h }, i) => {
    const { radius, along: t } = profile(s, b.length, y);
    const shell = t > waist;
    const fromEnd = shell ? 1 - t : t;
    const band = Math.min(s.solid / 100, (shell ? 1 - waist : waist) * 0.76);
    const fullness = 1 - smooth(fromEnd / (band * 1.35));
    // Fade distortion into the solid end sections. Keep the two root
    // footprints stable as the center lattice twists.
    const angle = tau * u + (smooth(t) * s.twist * Math.PI) / 180;
    const variation = (s.warp / 100) * Math.sin(t * Math.PI) * (1 - fullness);
    const r =
      radius *
      (1 +
        variation *
          (0.32 * Math.cos(3 * angle + phase + 5 * t) +
            0.15 * Math.sin(5 * angle - 9 * t + phase)));
    const a = angle + variation * 0.24 * Math.sin(2 * angle + phase + 8 * t);
    outward.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
    v.copy(inner)
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(control, 2 * t * (1 - t))
      .addScaledVector(outer, t * t);
    const thickness = s.depth + Math.max(0, s.joint - s.depth) * fullness;
    const depth =
      Math.min(thickness / 2, r * 0.68, b.length * 0.09) *
      (shell ? 0.72 + 0.28 * smooth(fromEnd / 0.18) : 1);
    v.addScaledVector(outward, r + h * depth);
    (shell ? upper : lower)(v, outward, fromEnd);
    if (b.innerRise && t * b.length < 60) clear(v);
    v.toArray(positions, i * 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const fade = template.vertices.map((p) =>
    smooth((p.y / s.rows - 0.22) / 0.56),
  );
  geometry.setAttribute("shellMix", new Float32BufferAttribute(fade, 1));
  geometry.setIndex(template.indices);
  geometry.computeVertexNormals();
  return geometry;
}
