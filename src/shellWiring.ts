import { Vector3 } from "three";
import type { Lattice, Mount } from "./lattice.ts";

const above = (base: Vector3) => base.clone().setLength(base.length() + 1.5);

// Start with a serpentine order, then reverse runs to reduce long jumps.
// The cubic cost penalizes isolated long leads more than total wire length.
function chainOrder(pins: Vector3[]) {
  const n = pins.length;
  const order = pins.map((_, i) => i);
  const cost = (a: number, b: number) => {
    if (a < 0 || b >= n) return 0;
    const sq = pins[order[a]].distanceToSquared(pins[order[b]]);
    return sq * Math.sqrt(sq);
  };
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (let i = 0; i < n - 1; i++) {
      let best = 0,
        end = i;
      const old = cost(i - 1, i);
      for (let j = i + 1; j < n; j++) {
        const savings = old + cost(j, j + 1) - cost(i - 1, j) - cost(i, j + 1);
        if (savings > best + 1e-6) {
          end = j;
          best = savings;
        }
      }
      if (end !== i) {
        for (let a = i, b = end; a < b; a++, b--)
          [order[a], order[b]] = [order[b], order[a]];
        changed = true;
      }
    }
    if (!changed) break;
  }
  return order;
}

// The same crest vertices used to build the plastic form a connected graph.
// Locate the shortest rib path between successive pixel ties with A*.
function ribPaths(lattice: Lattice) {
  const nodes = new Map<number, { p: Vector3; neighbors: number[] }>();
  function node(id: number) {
    if (!nodes.has(id))
      nodes.set(id, {
        p: above(new Vector3().fromArray(lattice.vertices, id * 3)),
        neighbors: [],
      });
    return nodes.get(id)!;
  }
  for (const [a, b] of lattice.ribs) {
    node(a).neighbors.push(b);
    node(b).neighbors.push(a);
  }
  return (start: number, end: number) => {
    const goal = node(end).p;
    const queue = new Set([start]);
    const distance = new Map([[start, 0]]);
    const priority = new Map([[start, 0]]);
    const parent = new Map<number, number>();
    while (queue.size) {
      let current = start,
        best = Infinity;
      for (const id of queue) {
        const score = priority.get(id)!;
        if (score < best) {
          best = score;
          current = id;
        }
      }
      if (current === end) {
        const path = [end];
        while (path[path.length - 1] !== start)
          path.push(parent.get(path[path.length - 1])!);
        path.reverse();
        // Support the cable at forks and at most about 40 mm along long ribs.
        const anchors = [node(start).p];
        let since = 0;
        for (let i = 1; i < path.length; i++) {
          const { p, neighbors } = node(path[i]);
          since += p.distanceTo(node(path[i - 1]).p);
          if (i === path.length - 1 || neighbors.length > 2 || since >= 40) {
            anchors.push(p);
            since = 0;
          }
        }
        return anchors;
      }
      queue.delete(current);
      const v = node(current);
      for (const next of v.neighbors) {
        const p = node(next).p;
        const d = distance.get(current)! + p.distanceTo(v.p);
        if (d >= (distance.get(next) ?? Infinity)) continue;
        parent.set(next, current);
        distance.set(next, d);
        priority.set(next, d + p.distanceTo(goal));
        queue.add(next);
      }
    }
    throw new Error("Disconnected shell rib graph");
  };
}

// Reverse nearby sections, skipping closely spaced mounts on the outbound
// run and picking them up on the return. Favor spare lead for bends, while
// prioritizing the number of gaps, then the amount of missing wire.
function doubleBack(
  order: number[],
  run: (a: number, b: number) => Vector3[],
  lead: number,
  pins: Vector3[],
) {
  const n = order.length;
  const cache = new Map<number, number>();
  // Prefer a little bend allowance over a marginally taut connection.
  const target = lead * 0.95;
  function cost(i: number, j: number) {
    if (i < 0 || j >= n) return 0;
    const a = order[Math.min(i, j)],
      b = order[Math.max(i, j)];
    const key = Math.min(a, b) * n + Math.max(a, b);
    let value = cache.get(key);
    if (value === undefined) {
      const distance = pathLength(run(a, b));
      const d = distance / lead;
      value =
        distance > lead
          ? 100 + 10 * Math.min(4, d - 1)
          : distance > target
            ? 1 + d
            : (d - 0.78) ** 2;
      cache.set(key, value);
    }
    return value;
  }

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < n - 1; i++) {
      const before = cost(i - 1, i);
      let best = 1e-6,
        end = i;
      // A tight link can reconnect anywhere in the chain. For ordinary
      // folds look locally so dense runs stay in the same neighborhood.
      const limit = before >= 1 ? n : Math.min(n, i + 10);
      for (let j = i + 1; j < limit; j++) {
        // Avoid spreading a shortage to another link just to use spare wire.
        if (
          i > 0 &&
          pins[order[i - 1]].distanceToSquared(pins[order[j]]) > lead ** 2
        )
          continue;
        if (
          j < n - 1 &&
          pins[order[i]].distanceToSquared(pins[order[j + 1]]) > lead ** 2
        )
          continue;
        const next = cost(i - 1, j) + cost(i, j + 1);
        if (next >= 100 || (next >= 1 && before < 100 && cost(j, j + 1) < 100))
          continue;
        const gain = before + cost(j, j + 1) - next;
        if (gain > best) {
          best = gain;
          end = j;
        }
      }
      if (end > i) {
        for (let a = i, b = end; a < b; a++, b--)
          [order[a], order[b]] = [order[b], order[a]];

        changed = true;
      }
    }
    // On a dense shell a nearby bullet from a return run can bridge a
    // remaining gap, provided bypassing that bullet leaves its old run intact.
    for (let i = 1; i < n; i++) {
      const old = cost(i - 1, i);
      if (old < 1) continue;
      let best = 0,
        bridge = -1;
      for (let j = 0; j < n; j++) {
        if (j === i - 1 || j === i) continue;
        if (
          pins[order[i - 1]].distanceToSquared(pins[order[j]]) > lead ** 2 ||
          pins[order[i]].distanceToSquared(pins[order[j]]) > lead ** 2
        )
          continue;
        const next = cost(i - 1, j) + cost(j, i) + cost(j - 1, j + 1);
        if (next >= 100 || (old < 100 && next >= 1)) continue;
        const gain = old + cost(j - 1, j) + cost(j, j + 1) - next;
        if (gain > best) {
          best = gain;
          bridge = j;
        }
      }
      if (bridge !== -1) {
        const [id] = order.splice(bridge, 1);
        order.splice(bridge < i ? i - 1 : i, 0, id);
        changed = true;
      }
    }
    // Inspect tight links from the opposite direction on the next pass.
    order.reverse();
    if (!changed && pass > 0) break;
  }
  if (order[0] > order[n - 1]) order.reverse();
}

export function planShellChain(
  lattice: Lattice,
  mounts: Mount[],
  ribTies: boolean,
  lead = 100,
  allowReturns = true,
) {
  const pins = mounts.map((m) => above(m.base));
  const order = chainOrder(pins);
  const path = ribTies && order.length > 1 ? ribPaths(lattice) : null;
  function run(from: number, to: number) {
    if (!path) return [pins[from], pins[to]];
    // Keep the same support locations when a run is traversed in reverse.
    const a = mounts[from].node,
      b = mounts[to].node;
    return a < b ? path(a, b) : path(b, a).reverse();
  }
  if (allowReturns) doubleBack(order, run, lead, pins);
  const supports = order.slice(1).map((to, i) => run(order[i], to));
  const address: number[] = [];
  order.forEach((id, i) => (address[id] = i));
  const points = mounts.map((m) => m.base.clone().normalize());
  return { order, address, points, pins, supports };
}
export type ShellChain = ReturnType<typeof planShellChain>;

export function pathLength(path: Vector3[]) {
  let length = 0;
  for (let i = 1; i < path.length; i++)
    length += path[i - 1].distanceTo(path[i]);
  return length;
}

// Approximate a hanging flexible lead with a gravity-directed parabola.
// Near vertical, bias the loop outward to keep it from folding back on itself.
// Project samples outside the inner sphere before solving for actual arc length.
function drape(a: Vector3, b: Vector3, clearance: number) {
  const tangent = b.clone().sub(a).normalize();
  const outward = a.clone().add(b).normalize();
  const down = new Vector3(0, -1, 0).addScaledVector(tangent, tangent.y);
  const side = outward.clone().addScaledVector(tangent, -outward.dot(tangent));
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  const sag = down
    .addScaledVector(side.normalize(), 0.12 + 0.4 * Math.pow(tangent.y, 8))
    .normalize();
  if (sag.lengthSq() < 1e-8) sag.copy(side);
  // Gather excess into alternating folds beside the rib on dense sections.
  const lateral = new Vector3().crossVectors(side, tangent).normalize();
  if (lateral.y > 0) lateral.negate();
  const steps = 24;
  let folds = 0;
  const path = Array.from({ length: steps + 1 }, () => new Vector3());
  function sample(depth: number) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = path[i].lerpVectors(a, b, t);
      const bow = 4 * t * (1 - t) * depth;
      if (folds) {
        p.addScaledVector(lateral, depth * Math.sin(folds * Math.PI * t));
        p.addScaledVector(side, 0.33 * bow).addScaledVector(sag, 0.18 * bow);
      } else p.addScaledVector(sag, bow);
      if (p.length() < clearance) {
        if (p.lengthSq() < 1e-8) p.copy(side);
        p.setLength(clearance);
      }
    }
    return pathLength(path);
  }
  const required = sample(0);
  return {
    required,
    get folded() {
      return folds > 0;
    },
    fit(extra: number) {
      if (extra > 28 && extra > 0.55 * required)
        folds = Math.min(6, Math.max(2, Math.ceil(extra / 37)));
      if (extra > 1e-6) {
        const goal = required + extra;
        let low = 0,
          high = goal;
        while (sample(high) < goal) high *= 2;
        for (let i = 0; i < 19; i++) {
          const mid = (low + high) / 2;
          if (sample(mid) > goal) high = mid;
          else low = mid;
        }
      }
      return path;
    },
  };
}

export function shellLeads(chain: ShellChain, lead: number, diameter: number) {
  return chain.supports.map((anchors, i) => {
    const spans = anchors
      .slice(1)
      .map((b, j) => drape(anchors[j], b, diameter / 2 + 5));
    const required = spans.reduce((s, span) => s + span.required, 0);
    const slack = lead - required;
    const path = spans.flatMap((span) =>
      span.fit((Math.max(0, slack) * span.required) / required).slice(1),
    );
    path.unshift(anchors[0]);
    return {
      fromLED: i,
      toLED: i + 1,
      required,
      slack,
      path,
      anchors,
      folded: spans.some((span) => span.folded),
    };
  });
}
export type ShellLead = ReturnType<typeof shellLeads>[number];
