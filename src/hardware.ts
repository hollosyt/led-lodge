import {
  distance,
  fibonacciSphere,
  layoutStats,
  wiringOrder,
  type Point,
  type Wiring,
} from "./core.ts";

// BTF-LIGHTING B0BVZKGYHH, listing dimension drawing. All lengths in mm.
export const STRING = {
  model: "BTF-LIGHTING WS2812B fairy string",
  asin: "B0BVZKGYHH",
  pitch: 100,
  freeWire: 90,
  bodyLength: 9.5,
  bodyWidth: 5.4,
  // Design assumptions, not product specifications:
  web: 2,
  reachReserve: 10,
  exposure: 1.5,
};
export const MAX_JUMP = STRING.freeWire - STRING.reachReserve;
export const MIN_SPACING = STRING.bodyLength + STRING.web;
export const routeNames = {
  short: "Short jumps",
  latitude: "Latitude bands",
  nearest: "Nearest neighbor",
  fibonacci: "Fibonacci index",
} as const;
export type Route = keyof typeof routeNames;

// Start with latitude rows of equal angular width. Reconnect pairs of edges
// when reversing the run between them reduces the worst span. A long jump
// cannot be compensated for by unused wire elsewhere on the string.
function shortOrder(points: Point[]) {
  const n = points.length;
  const bands = Math.max(2, Math.round(Math.sqrt(n) * 0.9));
  const row = points.map((p) => Math.floor((Math.acos(p.y) * bands) / Math.PI));
  const angle = points.map((p) => Math.atan2(p.z, p.x));
  const ids = points
    .map((_, i) => i)
    .sort(
      (i, j) =>
        row[i] - row[j] || (row[i] % 2 ? -1 : 1) * (angle[i] - angle[j]),
    );
  const dist = (i: number, j: number) => {
    if (i < 0 || j >= n) return 0;
    const a = points[ids[i]],
      b = points[ids[j]];
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  };
  const typical = 12 / n;
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (let i = 1; i < n; i++) {
      const old = dist(i - 1, i);
      if (old < typical * 1.7) continue;
      let best = old,
        lo = -1,
        hi = -1;
      for (let j = 0; j <= n; j++) {
        if (Math.abs(j - i) < 2) continue;
        const a = Math.min(i, j),
          b = Math.max(i, j);
        const span = Math.max(dist(a - 1, b - 1), dist(a, b));
        if (span < best) {
          best = span;
          lo = a;
          hi = b;
        }
      }
      if (lo >= 0) {
        ids.splice(lo, hi - lo, ...ids.slice(lo, hi).reverse());
        changed = true;
      }
    }
    if (!changed) break;
  }
  return ids;
}

export function routeShape(points: Point[], route: Route) {
  const order =
    route === "short"
      ? shortOrder(points)
      : wiringOrder(points, route as Wiring);
  const stats = layoutStats(points, order, 1);
  return {
    order,
    minimum: Math.max(100, Math.ceil(MIN_SPACING / stats.min)),
    maximum: Math.min(1000, Math.floor(MAX_JUMP / stats.longest)),
    stats,
  };
}
export function fitShape(n: number, d: number, route: Route) {
  const points = fibonacciSphere(n);
  const shape = routeShape(points, route);
  const within = d >= shape.minimum && d <= shape.maximum;
  return { points, within, ...shape };
}

const unit = (p: Point) => {
  const r = Math.hypot(p.x, p.y, p.z) || 1;
  return { x: p.x / r, y: p.y / r, z: p.z / r };
};
function shifted(p: Point, q: Point, k: number) {
  return { x: p.x + q.x * k, y: p.y + q.y * k, z: p.z + q.z * k };
}
// Orient inline beads along the tangent bisecting the incoming/outgoing wire.
// Offsetting both endpoints by at most 4.75 mm still fits the 90 mm lead
// even in the worst orientation at the 80 mm center limit.
export function sockets(points: Point[], order: number[], diameter: number) {
  const mounts = Array<{ axis: Point; entry: Point; exit: Point }>(
    points.length,
  );
  order.forEach((id, i) => {
    const p = points[id],
      before = points[order[Math.max(0, i - 1)]],
      after = points[order[Math.min(i + 1, order.length - 1)]];
    const dir = shifted(after, before, -1);
    const axis = unit(
      shifted(dir, p, -(dir.x * p.x + dir.y * p.y + dir.z * p.z)),
    );
    const center = shifted(
      { x: 0, y: 0, z: 0 },
      p,
      diameter / 2 - STRING.bodyWidth / 2 + STRING.exposure,
    );
    mounts[id] = {
      axis,
      entry: shifted(center, axis, -STRING.bodyLength / 2),
      exit: shifted(center, axis, STRING.bodyLength / 2),
    };
  });
  return mounts;
}
export function connectionLengths(
  points: Point[],
  order: number[],
  diameter: number,
) {
  const mounts = sockets(points, order, diameter);
  return order.slice(1).map((id, i) => {
    const from = order[i];
    const span = distance(mounts[from].exit, mounts[id].entry);
    return {
      fromLED: i,
      toLED: i + 1,
      centers: (distance(points[from], points[id]) * diameter) / 2,
      span,
      slack: STRING.freeWire - span,
    };
  });
}

// Draw the available lead folded toward the center. Match the length of
// the displayed polyline, including where the wire exits each bead.
export function slackLoop(a: Point, b: Point) {
  const inward = unit(shifted(a, b, 1));
  const segments = 12;
  const sample = (depth: number) => {
    const path = [a];
    let length = 0;
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      const p = shifted(
        {
          x: a.x * (1 - t) + b.x * t,
          y: a.y * (1 - t) + b.y * t,
          z: a.z * (1 - t) + b.z * t,
        },
        inward,
        -4 * t * (1 - t) * depth,
      );
      length += distance(path[i - 1], p);
      path.push(p);
    }
    return { path, length };
  };
  let low = 0,
    high = STRING.freeWire;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    if (sample(mid).length > STRING.freeWire) high = mid;
    else low = mid;
  }
  return sample((low + high) / 2).path;
}
