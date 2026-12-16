import test from "node:test";
import assert from "node:assert/strict";
import {
  countForSpacing,
  fibonacciSphere,
  distance,
  layoutStats,
  wiringOrder,
  DEFAULT_EFFECT,
  STARTER_PRESETS,
  toWledPreset,
  parsePresets,
} from "./core.ts";
import { EffectPlayer, WledEngine, projectGrid, gridSize } from "./effects.ts";
import { EFFECTS, settingsFor } from "./catalog.ts";
import { readFileSync } from "node:fs";
const wasm = new WebAssembly.Module(
  readFileSync(new URL("./firmware/effects.wasm", import.meta.url)),
);

test("Fibonacci LEDs and spacing agree with exhaustive chord measurements", () => {
  for (const n of [12, 150, 600, 1347]) {
    const points = fibonacciSphere(n);
    const distances = points.map((p, i) => {
      assert.ok(Math.abs(Math.hypot(p.x, p.y, p.z) - 1) < 1e-12);
      return Math.min(
        ...points.map((q, j) => (i === j ? Infinity : distance(p, q) * 200)),
      );
    });
    const stats = layoutStats(points, wiringOrder(points, "latitude"), 400);
    assert.ok(Math.abs(stats.min - Math.min(...distances)) < 1e-9);
    assert.ok(
      Math.abs(stats.average - distances.reduce((a, b) => a + b) / n) < 1e-9,
    );
    assert.equal(countForSpacing(400, stats.average), n);
  }
  assert.equal(countForSpacing(100, 500), 12);
  assert.equal(countForSpacing(1000, 1), 2500);
});
test("All paths visit each socket once and straight wire is measured in meters", () => {
  const points = fibonacciSphere(600);
  for (const mode of ["fibonacci", "nearest", "latitude"] as const) {
    const route = wiringOrder(points, mode);
    assert.deepEqual(
      [...route].sort((a, b) => a - b),
      points.map((_, i) => i),
    );
    const stats = layoutStats(points, route, 400);
    assert.ok(stats.longest <= 400);
    if (mode === "fibonacci") assert.ok(stats.wire > 175 && stats.wire < 176);
    else assert.ok(stats.wire > 17 && stats.wire < 22);
  }
});
test("Round trips WLED presets, skips deleted segment slots and reports unsupported effects", () => {
  for (const { name, settings } of STARTER_PRESETS) {
    const p = toWledPreset(name, settings, 600);
    assert.equal(p.seg[0].stop, 600);
    const skipped: string[] = [];
    const result = parsePresets(
      {
        0: {},
        1: { ...p, seg: [...p.seg, { stop: 0 }] },
        2: { seg: [{ fx: 142 }] },
      },
      skipped,
    );
    assert.deepEqual(result[0].settings, settings);
    assert.equal(result.length, 1);
    assert.match(skipped[0], /#142/);
  }
  assert.throws(
    () => parsePresets({ seg: [{ fx: 0 }, { fx: 1 }] }),
    /multiple segments/,
  );
});
test("Metadata and controls match the compiled WLED registry", () => {
  const api = new WledEngine(wasm, 12, 1).api;
  assert.equal(EFFECTS.length, 216);
  const names = new Set();
  for (const e of EFFECTS) {
    assert.ok(!names.has(e.id));
    names.add(e.id);
    if (e.browser) continue;
    const addr = api.modeData(e.id);
    const data = new Uint8Array(api.memory.buffer);
    assert.equal(
      new TextDecoder().decode(data.subarray(addr, data.indexOf(0, addr))),
      e.raw,
    );
    const settings = settingsFor(e.id, DEFAULT_EFFECT);
    assert.deepEqual(
      parsePresets(toWledPreset(e.name, settings, 600))[0].settings,
      settings,
    );
  }
  assert.deepEqual(
    EFFECTS.filter((e) => e.browser).map((e) => e.id),
    [53, 122],
  );
});
test("All compiled effects run at 12, 600 and 2,500 LEDs without trapping", () => {
  for (const n of [12, 600, 2500]) {
    const points = fibonacciSphere(n),
      order = wiringOrder(points, "latitude");
    for (const effect of EFFECTS) {
      if (effect.browser) continue;
      const player = new EffectPlayer(wasm),
        out = new Float32Array(3 * n);
      const s = settingsFor(effect.id, DEFAULT_EFFECT);
      for (let i = 0; i < 10; i++) player.render(i * 23, points, order, s, out);
      assert.ok(
        out.every((c) => c >= 0 && c <= 1),
        effect.name,
      );
      assert.equal(
        player.pixels!.length,
        effect.matrix ? gridSize(n).width * gridSize(n).height : n,
      );
    }
  }
});
test("Wire direction, pause and animation work at the full chain length", () => {
  const points = fibonacciSphere(2500),
    order = wiringOrder(points, "latitude");
  const player = new EffectPlayer(wasm);
  const sample = (time: number, s = DEFAULT_EFFECT) => {
    const out = new Float32Array(7500);
    player.render(time, points, order, s, out);
    return out;
  };
  const first = sample(0);
  assert.deepEqual(sample(0), first);
  assert.notDeepEqual(sample(92), first);
  const forward = sample(92);
  const reverse = sample(92, { ...DEFAULT_EFFECT, reverse: true });
  assert.deepEqual(forward.slice(0, 3), reverse.slice(-3));
  assert.ok(reverse.slice(3072).some((v) => v > 0));
});
test("A matrix stays on the sphere when changing wiring order", () => {
  const points = fibonacciSphere(600),
    order = wiringOrder(points, "latitude");
  const cells = projectGrid(points, order, false);
  const natural = projectGrid(points, wiringOrder(points, "fibonacci"), false);
  assert.deepEqual(
    cells,
    order.map((id) => natural[id]),
  );
  const { width, height } = gridSize(600);
  assert.ok(cells.every((i) => i >= 0 && i < width * height));
});

import {
  fitShape,
  sockets,
  slackLoop,
  connectionLengths,
  MIN_SPACING,
  MAX_JUMP,
  STRING,
  routeNames,
  type Route,
} from "./hardware.ts";

test("stock BTF leads reject long hops and crowded sockets", () => {
  assert.equal(fitShape(12, 400, "short").within, false);
  assert.equal(fitShape(2500, 100, "short").within, false);
  assert.equal(fitShape(600, 400, "short").within, true);
  for (const route of ["latitude", "nearest", "fibonacci"] as const) {
    assert.equal(fitShape(600, 400, route).within, false);
  }
  assert.equal(fitShape(600, 350, "latitude").within, true);
});

test("accepted routes preserve each bead, shell clearance and fixed lead length", () => {
  for (const n of [12, 50, 151, 250, 600, 1500, 2500]) {
    for (const route of Object.keys(routeNames) as Route[]) {
      const shape = fitShape(n, 400, route);
      if (route === "short") assert.ok(shape.maximum >= shape.minimum);
      if (shape.maximum < shape.minimum) continue;
      const { points, order } = shape;
      assert.deepEqual(
        [...order].sort((a, b) => a - b),
        points.map((_, i) => i),
      );
      for (const d of [shape.minimum, shape.maximum]) {
        const mounts = sockets(points, order, d);
        const stats = layoutStats(points, order, d);
        assert.ok(stats.min >= MIN_SPACING);
        assert.ok(stats.longest <= MAX_JUMP);
        const links = connectionLengths(points, order, d);
        assert.equal(links.length, n - 1);
        for (const [i, link] of links.entries()) {
          assert.ok(link.slack >= 0);
          const m = mounts[order[i]],
            next = mounts[order[i + 1]];
          assert.ok(
            Math.abs(distance(m.entry, m.exit) - STRING.bodyLength) < 1e-7,
          );
          if (i % 25) continue;
          const loop = slackLoop(m.exit, next.entry);
          const length = loop
            .slice(1)
            .reduce((sum, p, j) => sum + distance(loop[j], p), 0);
          assert.ok(Math.abs(length - STRING.freeWire) < 0.01);
          for (const p of loop) assert.ok(Math.hypot(p.x, p.y, p.z) < d / 2);
        }
      }
    }
  }
});

import {
  buildLattice,
  placeBullets,
  initialShape,
  patterns,
  bullet,
} from "./lattice.ts";

test("Every lattice closes its seams and has the expected number of windows", () => {
  for (const pattern of patterns) {
    const { vertices, indices, windows, candidates } = buildLattice(
      { ...initialShape, pattern, density: 2 },
      400,
    );
    const count = vertices.length / 3;
    assert.ok(vertices.every(Number.isFinite));
    // A closed, consistently wound surface has one reverse edge per directed edge.
    const edges = new Set<number>();
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i],
        b = indices[i % 3 === 2 ? i - 2 : i + 1];
      assert.ok(a >= 0 && a < count && a !== b, pattern);
      assert.ok(!edges.has(a * count + b), pattern);
      edges.add(a * count + b);
    }
    for (const edge of edges)
      assert.ok(
        edges.has((edge % count) * count + Math.floor(edge / count)),
        pattern,
      );
    // A hollow sphere with N through-holes has Euler characteristic 4 - 2N.
    assert.equal(
      count - edges.size / 2 + indices.length / 3,
      4 - 2 * windows,
      pattern,
    );
    assert.ok(candidates.length >= 72);
  }
});

test("A round shell includes both radial gaps and rib depths in its diameter", () => {
  const shape = { ...initialShape, stretch: 0, bloom: 0, ripple: 0 };
  for (const diameter of [200, 400, 720]) {
    const lattice = buildLattice(shape, diameter);
    assert.ok(
      Math.abs(
        2 * lattice.extent - (diameter + 2 * (shape.gap + shape.depth)),
      ) < 1e-8,
    );
    for (const { base } of placeBullets(lattice, 72)) {
      assert.ok(Math.abs(base.length() - lattice.extent) < 1e-8);
    }
  }
});

test("Sculpted ribs keep nominal vertex clearance, with deterministic spaced mounts", () => {
  const shape = {
    ...initialShape,
    twist: 180,
    waist: 30,
    taper: -40,
    bloom: 35,
    warp: 85,
    gap: 12,
  };
  const lattice = buildLattice(shape, 400);
  const mounts = placeBullets(lattice, 72);
  assert.equal(mounts.length, 72);
  assert.deepEqual(mounts, placeBullets(buildLattice(shape, 400), 72));
  assert.notDeepEqual(
    mounts,
    placeBullets(buildLattice({ ...shape, seed: 55 }, 400), 72),
  );
  const points = new Set<string>();
  const v = lattice.vertices;
  for (let i = 0; i < v.length; i += 3) {
    assert.ok(Math.hypot(v[i], v[i + 1], v[i + 2]) >= 210 - 1e-8);
    points.add(
      v
        .slice(i, i + 3)
        .map((x) => x.toFixed(6))
        .join(),
    );
  }
  for (const [i, { base, tangent }] of mounts.entries()) {
    assert.ok(
      points.has(
        base
          .toArray()
          .map((x) => x.toFixed(6))
          .join(),
      ),
    );
    assert.ok(Math.abs(tangent.length() - 1) < 1e-8);
    for (const other of mounts.slice(0, i))
      assert.ok(base.distanceTo(other.base) >= bullet.diameter + 2);
  }
  const compact = buildLattice({ ...initialShape, density: 1, gap: 12 }, 100);
  assert.ok(placeBullets(compact, 300).length < 300);
});

test("Resizing preserves the rib locations of bullets on a sculpted frame", () => {
  const original = buildLattice(initialShape, 400);
  const gap = initialShape.gap + (600 - 2 * original.extent) / 2;
  const resized = buildLattice({ ...initialShape, gap }, 400);
  assert.ok(Math.abs(2 * resized.extent - 600) < 1e-8);
  const locations = (l: typeof original) =>
    placeBullets(l, 72).map((m) => m.direction);
  assert.deepEqual(locations(resized), locations(original));
});

test("Drop brings a rib junction to a pointed tip above the round body on every net", () => {
  for (const pattern of patterns) {
    const l = buildLattice(
      {
        ...initialShape,
        pattern,
        drop: 155,
        stretch: 0,
        ripple: 0,
        bloom: 0,
        twist: 0,
      },
      400,
    );
    assert.ok(Math.abs(l.maxY - 563) < 0.01, pattern);
    assert.ok(Math.abs(l.bodyWidth - 506) < 0.1, pattern);
    assert.ok(l.minY < -250 && l.maxY - l.minY > 810);
    assert.ok(l.vertices.every(Number.isFinite));
    for (let i = 0; i < l.vertices.length; i += 3) {
      const r = Math.hypot(
        l.vertices[i],
        l.vertices[i + 1] - l.centerY,
        l.vertices[i + 2],
      );
      assert.ok(r <= l.viewRadius + 1e-8);
    }
  }
});

test("Spacing mode fills physical gaps and responds to shell size and target spacing", () => {
  const shell = buildLattice(initialShape, 400);
  const larger = buildLattice({ ...initialShape, gap: 150 }, 400);
  const sparse = placeBullets(shell, 1000, 90);
  const dense = placeBullets(shell, 1000, 50);
  assert.ok(sparse.length < dense.length);
  assert.ok(placeBullets(larger, 1000, 90).length > sparse.length);
  assert.equal(placeBullets(shell, 100, 14).length, 100);
  for (const [i, m] of dense.entries()) {
    for (const other of dense.slice(0, i))
      assert.ok(m.base.distanceTo(other.base) >= 50);
  }
  assert.ok(
    shell.candidates.every((c) =>
      dense.some((m) => c.base.distanceTo(m.base) < 50),
    ),
  );
});

import { pathLength, planShellChain, shellLeads } from "./shellWiring.ts";
test("The shell uses its own WLED player, brightness, mount order and projection", () => {
  const lattice = buildLattice(initialShape, 400);
  const mounts = placeBullets(lattice, 72);
  const chain = planShellChain(lattice, mounts, false);
  const sphere = new EffectPlayer(wasm),
    shell = new EffectPlayer(wasm);
  const spherePoints = fibonacciSphere(600),
    order = wiringOrder(spherePoints, "latitude");
  const inner = new Float32Array(1800),
    outer = new Float32Array(mounts.length * 3);
  sphere.render(0, spherePoints, order, DEFAULT_EFFECT, inner);
  const previous = inner.slice();
  const solid = {
    ...settingsFor(0, DEFAULT_EFFECT),
    bri: 127,
    colors: [
      [255, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ] as [number, number, number][],
  };
  shell.render(0, chain.points, chain.order, solid, outer);
  assert.ok(outer[0] > 0 && !outer[1] && !outer[2]);
  shell.render(23, chain.points, chain.order, { ...solid, bri: 0 }, outer);
  assert.ok(outer.every((v) => v === 0));
  sphere.render(0, spherePoints, order, DEFAULT_EFFECT, inner);
  assert.deepEqual(previous, inner);
  const matrix = settingsFor(
    EFFECTS.find((e) => e.matrix && !e.browser)!.id,
    DEFAULT_EFFECT,
  );
  shell.render(46, chain.points, chain.order, matrix, outer);
  assert.deepEqual(
    shell.mapping,
    projectGrid(chain.points, chain.order, matrix.reverse),
  );
  assert.notEqual(sphere.engine, shell.engine);
});

test("Each shell lead owns its length, including dense return runs and folded slack", () => {
  const l = buildLattice(initialShape, 400);
  const mounts = placeBullets(l, 300);
  const chain = planShellChain(l, mounts, false, 100, true);
  const plain = planShellChain(l, mounts, false, 100, false);
  assert.notDeepEqual(chain.order, plain.order);
  assert.equal(new Set(chain.order).size, mounts.length);
  chain.order.forEach((id, i) => assert.equal(chain.address[id], i));
  const links = shellLeads(chain, 100, 400);
  assert.equal(links.length, 299);
  assert.ok(links.some((l) => l.folded));
  assert.ok(links.every((l) => l.slack >= 0));
  const spare = (ls: typeof links) =>
    ls.reduce((sum, l) => sum + Math.max(0, l.slack), 0);
  assert.ok(spare(links) < spare(shellLeads(plain, 100, 400)));
  for (const [i, link] of links.entries()) {
    assert.ok(Math.abs(pathLength(link.path) - 100) < 0.01);
    assert.ok(link.path[0].distanceTo(chain.pins[chain.order[i]]) < 1e-6);
    assert.ok(
      link.path.at(-1)!.distanceTo(chain.pins[chain.order[i + 1]]) < 1e-6,
    );
    assert.ok(link.path.every((p) => p.length() >= 205 - 1e-6));
  }
});
test("Rib routes pass through tie anchors on all drop lattices and account for gaps", () => {
  for (const pattern of patterns) {
    const l = buildLattice({ ...initialShape, pattern, drop: 155 }, 400);
    const mounts = placeBullets(l, 120);
    const chain = planShellChain(l, mounts, true);
    const links = shellLeads(chain, 100, 400);
    assert.ok(links.some((l) => l.anchors.length > 2));
    assert.ok(links.some((l) => l.slack < 0));
    for (const [i, link] of links.entries()) {
      assert.ok(
        link.path[0].distanceTo(chain.pins[chain.order[i]]) < 1e-6,
        pattern,
      );
      assert.ok(
        link.path.at(-1)!.distanceTo(chain.pins[chain.order[i + 1]]) < 1e-6,
      );
      assert.ok(Math.abs(link.required + link.slack - 100) < 1e-6);
      assert.ok(
        Math.abs(pathLength(link.path) - Math.max(100, link.required)) < 0.01,
      );
      assert.ok(
        link.anchors.every((a) =>
          link.path.some((p) => a.distanceTo(p) < 1e-6),
        ),
      );
    }
    for (const count of [0, 1])
      assert.deepEqual(
        shellLeads(planShellChain(l, mounts.slice(0, count), true), 100, 400),
        [],
      );
  }
});

import { Vector3 } from "three";
import {
  outerDefault,
  finishDefault,
  middleShapeDefault,
  middleFinishDefault,
  bloomDefault,
  bloomDiameterDefault,
  shellDefault,
  middleDefault,
  sphereDefault,
} from "./defaults.ts";

test("Captured design starts with the Peony glow, translucent shell and cyan middle layer", () => {
  assert.equal(bloomDiameterDefault, 114.3);
  assert.deepEqual(bloomDefault.shape, forms.Peony);
  assert.deepEqual(
    [sphereDefault.fx, shellDefault.fx, shellDefault.pal, middleDefault.fx],
    [9, 36, 22, 0],
  );
  const outer = buildLattice(outerDefault, bloomDiameterDefault);
  assert.equal(outer.windows, 104);
  assert.equal(placeBullets(outer, finishDefault.count).length, 500);
  const inside = buildLattice(middleShapeDefault, bloomDiameterDefault, {
    gap: outerDefault.gap,
    innerRadius: outer.innerRadius,
    pixels: true,
  });
  assert.ok(Math.abs(inside.extent * 2 - 252.3) < 1e-6);
  const mounts = placeBullets(inside, middleFinishDefault.count);
  assert.equal(mounts.length, 136);
  const chain = planShellChain(inside, mounts, false);
  assert.equal(new Set(chain.order).size, 136);
  const leads = shellLeads(chain, 100, bloomDiameterDefault);
  assert.equal(leads.length, 135);
  assert.ok(leads.every((l) => l.slack >= 0));
});

test("Nested lattices track a twisted drop, with clearance for the frame and mounted pixels", () => {
  const outer = {
    ...initialShape,
    drop: 165,
    twist: 195,
    rotation: 65,
    bloom: 35,
    taper: 18,
    waist: 26,
    gap: 26,
  };
  const lattice = buildLattice(outer, 400);
  for (const { base } of lattice.candidates)
    assert.ok(
      Math.abs(
        lattice.innerRadius(base.clone().normalize()) +
          outer.depth -
          base.length(),
      ) < 1e-6,
    );
  const enclosure = {
    innerRadius: lattice.innerRadius,
    gap: outer.gap,
    pixels: true,
  };
  for (const pattern of patterns) {
    const frame = buildLattice(
      { ...middleShapeDefault, pattern, drop: 100, depth: 19, width: 20 },
      400,
      enclosure,
    );
    assert.ok(frame.limited && frame.blocked > 0);
    const p = new Vector3();
    for (let i = 0; i < frame.vertices.length; i += 3) {
      p.fromArray(frame.vertices, i);
      const r = p.length();
      assert.ok(
        r >= 204 - 1e-6 && r <= lattice.innerRadius(p.normalize()) - 2 + 1e-6,
      );
    }
    const mounts = placeBullets(frame, 60);
    assert.ok(mounts.length > 1);
    for (const m of mounts) {
      assert.ok(
        m.base.length() + bullet.barrel + bullet.lens <=
          lattice.innerRadius(m.base.clone().normalize()) - 2 + 1e-6,
      );
      assert.ok(
        m.base.distanceTo(p.fromArray(frame.vertices, 3 * m.node)) < 1e-6,
      );
    }
    assert.equal(
      planShellChain(frame, mounts, true).supports.length,
      mounts.length - 1,
    );
  }
});

test("A tight shell can suppress every inner bullet without losing its lattice", () => {
  const gap = 12;
  const frame = buildLattice(middleShapeDefault, 400, {
    gap,
    pixels: true,
    innerRadius: () => 212,
  });
  const mounts = placeBullets(frame, 136);
  assert.deepEqual(mounts, []);
  assert.ok(frame.extent <= 210 + 1e-6 && frame.indices.length);
  const chain = planShellChain(frame, mounts, false);
  assert.deepEqual(shellLeads(chain, 100, 400), []);
});

test("Relative rotation and following the shell work independently", () => {
  const shell = buildLattice({ ...initialShape, gap: 140, stretch: 50 }, 400);
  const enclosing = { gap: 140, innerRadius: shell.innerRadius, pixels: false };
  const shape = { ...middleShapeDefault, follow: 0, rotation: 0 };
  const a = buildLattice(shape, 400, enclosing),
    b = buildLattice({ ...shape, rotation: 90 }, 400, enclosing),
    c = buildLattice({ ...shape, follow: 100 }, 400, enclosing);
  assert.ok(Math.abs(a.extent - b.extent) < 1e-6);
  assert.ok(
    a.candidates.some(
      ({ base }, i) => base.distanceTo(b.candidates[i].base) > 100,
    ),
  );
  assert.ok(c.extent > a.extent + 80);
});

import {
  anchors,
  buildBloom,
  forms,
  initialBotanical,
  linerRadius,
} from "./botanical.ts";
import { diffuseField } from "./BotanicalLayer.ts";

test("All botanical forms use finite, indexed blades inside the reserved diameter", () => {
  for (const shape of Object.values(forms)) {
    for (const layout of ["rings", "spiral", "rosettes"] as const) {
      const s = { ...shape, layout };
      const { vertices, uv, indices, count } = buildBloom(s);
      assert.equal(
        count,
        layout === "rosettes" ? s.rows * s.petals : anchors(s).length,
      );
      assert.equal(vertices.length / 3, uv.length / 2);
      assert.ok(indices.every((i) => i < vertices.length / 3));
      assert.ok(uv.every((x) => x >= 0 && x <= 1));
      let radius = 0;
      for (let i = 0; i < vertices.length; i += 3) {
        const r = Math.hypot(vertices[i], vertices[i + 1], vertices[i + 2]);
        assert.ok(r > 0.65 && r <= 1.000001);
        radius = Math.max(r, radius);
      }
      assert.ok(Math.abs(radius - 1) < 1e-6);
    }
  }
});

test("Organic variation is repeatable and the LED globe clears the liner", () => {
  const { shape, count, depth } = initialBotanical;
  const first = buildBloom(shape);
  assert.deepEqual(buildBloom({ ...shape }).vertices, first.vertices);
  assert.notDeepEqual(
    buildBloom({ ...shape, seed: shape.seed + 1 }).vertices,
    first.vertices,
  );
  assert.ok((100 * (linerRadius - 0.62)) / 2 > STRING.exposure);
  const d = (400 * depth) / 100;
  assert.ok(fitShape(count, d, "short").within);
});

test("Diffuser preserves uniform light at coarse and dense LED counts and follows address order", () => {
  for (const count of [12, 260, 2500]) {
    const points = fibonacciSphere(count);
    const order = points.map((_, i) => count - 1 - i);
    const field = diffuseField(points, order, 62, 0);
    const rgb = new Float32Array(count * 3).fill(1);
    field.update(rgb);
    const image = field.map.image;
    assert.ok(image.data.every((v) => v >= 254));
    rgb.fill(0);
    rgb[0] = 1;
    field.update(rgb);
    // Scattered light can cross the equator. Its peak must follow the
    // first wire address to the last (southernmost) Fibonacci point.
    const red = image.data.filter((_, i) => i % 4 === 0);
    const peak = red.indexOf(Math.max(...red));
    const direction = new Vector3().setFromSphericalCoords(
      1,
      (Math.PI * (Math.floor(peak / image.width) + 0.5)) / image.height,
      2 * Math.PI * (((peak % image.width) + 0.5) / image.width - 0.5),
    );
    const expected = points[order[0]];
    assert.ok(red[peak] > 0);
    assert.ok(
      direction.dot(new Vector3(expected.x, expected.y, expected.z)) > 0.96,
    );
    field.map.dispose();
  }
});

import { planBridges, bridgeDefault, footRatio } from "./bridges.ts";

test("All eight default bridges connect actual opposing rib seams and avoid inner pixel bases", () => {
  const outer = buildLattice(outerDefault, bloomDiameterDefault);
  const middle = buildLattice(middleShapeDefault, bloomDiameterDefault, {
    gap: outerDefault.gap,
    innerRadius: outer.innerRadius,
    pixels: true,
  });
  const mounts = placeBullets(middle, middleFinishDefault.count);
  const plan = planBridges(middle, outer, mounts, bridgeDefault);
  assert.equal(plan.length, 8);
  assert.deepEqual(plan, planBridges(middle, outer, mounts, bridgeDefault));
  const seams = (ids: Iterable<number>, vertices: number[]) =>
    new Set(Array.from(ids, (i) => vertices.slice(3 * i, 3 * i + 3).join()));
  const from = seams(middle.ribSeams.keys(), middle.vertices);
  const to = seams(outer.ribSeams.values(), outer.vertices);
  for (const b of plan) {
    assert.ok(from.delete(b.inner.toArray().join()));
    assert.ok(to.delete(b.outer.toArray().join()));
    assert.ok(b.length > b.inner.distanceTo(b.outer));
    assert.ok(
      mounts.every(
        (m) =>
          m.base.distanceTo(b.inner) >
          bridgeDefault.diameter * footRatio + bullet.diameter / 2,
      ),
    );
  }
  assert.equal(
    planBridges(middle, outer, mounts, { ...bridgeDefault, count: 0 }).length,
    0,
  );
  const rings = planBridges(middle, outer, mounts, {
    ...bridgeDefault,
    placement: "Twin rings",
    count: 11,
    bow: 0,
    rotation: 40,
  });
  assert.equal(rings.length, 11);
  for (const [i, b] of rings.entries()) {
    assert.equal(b.inner.y > 0, i < 6);
    assert.ok(Math.abs(b.inner.distanceTo(b.outer) - b.length) < 1e-6);
  }
});

test("Bridge fitting adapts to sculpted patterns and reports a fully occupied frame", () => {
  const outer = buildLattice(
    { ...outerDefault, drop: 135, stretch: 10, rotation: 91 },
    200,
  );
  for (const pattern of patterns) {
    const middle = buildLattice({ ...middleShapeDefault, pattern }, 200, {
      innerRadius: outer.innerRadius,
      gap: outerDefault.gap,
      pixels: false,
    });
    const contacts = planBridges(middle, outer, [], {
      ...bridgeDefault,
      placement: "Ring",
      count: 6,
    });
    assert.equal(contacts.length, 6);
    assert.ok(
      contacts.every(
        (b) => b.length > 0 && b.outer.length() > b.inner.length(),
      ),
    );
  }
  const middle = buildLattice({ ...middleShapeDefault, density: 1 }, 200);
  const occupied = Array.from(middle.ribSeams.keys(), (node) => ({
    node,
    base: new Vector3().fromArray(middle.vertices, 3 * node),
    tangent: new Vector3(),
  }));
  assert.equal(planBridges(middle, outer, occupied, bridgeDefault).length, 0);
});

import { bridgePatterns } from "./bridges.ts";
import { bridgeMesh, bridgeTemplate, profile } from "./bridgeMesh.ts";
import { Line3 } from "three";

test("Bridge profile flares independently on each side of a movable waist", () => {
  const s = {
    ...bridgeDefault,
    waistPosition: 60,
    innerFlare: 25,
    outerFlare: 70,
  };
  const diam = (y: number) => 2 * profile(s, 180, y).radius;
  assert.equal(diam(0), s.waist + 25);
  assert.equal(diam(s.rows * 0.6), s.waist);
  assert.equal(diam(s.rows), s.waist + 70);
  assert.ok(profile(s, 20, s.rows).radius <= 10);
  assert.ok(Math.abs(profile(s, 180, s.rows + 1).along - 1) < 1e-6);
  assert.equal(profile(s, 180, 0).along, 0);
  assert.ok(profile(s, 180, 0.2).radius < profile(s, 180, 0).radius);
});

test("All open bridge patterns form closed walls with paired edges on the wrap and ends", () => {
  for (const pattern of bridgePatterns) {
    if (pattern === "Rod") continue;
    for (const rows of [3, 6]) {
      const settings = { ...bridgeDefault, rows, pattern };
      const template = bridgeTemplate(settings);
      const { indices, vertices } = template;
      assert.ok(
        vertices.every((v) => v.y >= 0),
        "No return to a center pin",
      );
      const edges = new Set<number>();
      for (let i = 0; i < indices.length; i++) {
        const a = indices[i],
          b = indices[i % 3 === 2 ? i - 2 : i + 1];
        assert.notEqual(a, b);
        if (!edges.delete(b * vertices.length + a))
          edges.add(a * vertices.length + b);
      }
      assert.equal(edges.size, 0, pattern);
      const b = {
        inner: new Vector3(0, 120, 0),
        outer: new Vector3(0, 121, 0),
        control: new Vector3(0.2, 120.5, 0),
        length: 1,
        innerRise: 0,
        roots: [new Vector3(0, 120, 0)],
        shellRoots: [new Vector3(0, 121, 0)],
      };
      const mesh = bridgeMesh(b, settings, template, []);
      for (const attribute of ["position", "normal"])
        assert.ok(mesh.getAttribute(attribute).array.every(Number.isFinite));
      mesh.dispose();
    }
  }
});

test("Default bridge web samples clear the inner pixel bodies and retain the original eight contacts", () => {
  const outer = buildLattice(outerDefault, bloomDiameterDefault);
  const middle = buildLattice(middleShapeDefault, bloomDiameterDefault, {
    gap: outerDefault.gap,
    innerRadius: outer.innerRadius,
    pixels: true,
  });
  const mounts = placeBullets(middle, middleFinishDefault.count);
  const rods = planBridges(middle, outer, mounts, {
    ...bridgeDefault,
    pattern: "Rod",
  });
  const plan = planBridges(middle, outer, mounts, bridgeDefault);
  const template = bridgeTemplate(bridgeDefault);
  const v = new Vector3(),
    nearest = new Vector3();
  for (const [i, b] of plan.entries()) {
    assert.deepEqual(b.inner, rods[i].inner);
    assert.deepEqual(b.outer, rods[i].outer);
    const bulbs = mounts
      .filter((m) => m.base.distanceTo(b.inner) < 80)
      .map(
        ({ base }) =>
          new Line3(
            base,
            base.clone().setLength(base.length() + bullet.barrel + bullet.lens),
          ),
      );
    const mesh = bridgeMesh(b, bridgeDefault, template, mounts);
    const pos = mesh.getAttribute("position");
    assert.ok(b.roots.length >= 2);
    const axis = b.outer.clone().sub(b.inner).normalize();
    for (const root of b.roots) {
      assert.ok(
        Array.from(middle.ribSeams.keys()).some((id) =>
          v.fromArray(middle.vertices, 3 * id).equals(root),
        ),
      );
      assert.ok(
        template.vertices.some(({ y }, j) => {
          if (y !== 0) return false;
          v.fromBufferAttribute(pos, j);
          return v.distanceTo(root) < 4 && v.length() < root.length() - 1;
        }),
        "The rim overlaps each adjacent crest",
      );
    }
    for (let j = 0; j < pos.count; j++) {
      v.fromBufferAttribute(pos, j);
      if (template.vertices[j].y === 0)
        assert.ok(
          nearest.copy(v).sub(b.inner).projectOnPlane(axis).length() >
            bridgeDefault.waist / 2,
        );
      if (v.distanceTo(b.inner) > 60) continue;
      for (const bulb of bulbs) {
        bulb.closestPointToPoint(v, true, nearest);
        assert.ok(nearest.distanceTo(v) > bullet.diameter / 2 + 0.8);
      }
    }
    mesh.dispose();
  }
});

import { grownRibs, blendJunctions } from "./bridgeJoints.ts";

test("Solid bridge ends meet both frames and pull the neighboring ribs into the join", () => {
  const s = bridgeDefault;
  const outer = buildLattice(outerDefault, bloomDiameterDefault);
  const inner = buildLattice(middleShapeDefault, bloomDiameterDefault, {
    gap: outerDefault.gap,
    innerRadius: outer.innerRadius,
    pixels: true,
  });
  const mounts = placeBullets(inner, middleFinishDefault.count);
  const bridges = planBridges(inner, outer, mounts, s);
  const template = bridgeTemplate(s);
  const walls = bridges.map((b) => bridgeMesh(b, s, template, mounts));
  const p = new Vector3();
  for (const shell of [false, true]) {
    const frame = shell ? outer : inner;
    const original = Float32Array.from(frame.vertices);
    const patch = grownRibs(frame, mounts, bridges, s, shell);
    const raw = grownRibs(frame, mounts, bridges, { ...s, blend: 0 }, shell);
    assert.deepEqual(raw.getAttribute("position").array, original);
    const pos = patch.getAttribute("position");
    const ids = new Map(
      Array.from(frame.ribSeams, ([crest, seam]) => {
        const id = shell ? seam : crest;
        return [
          p
            .fromArray(frame.vertices, id * 3)
            .toArray()
            .join(),
          id,
        ] as const;
      }),
    );
    for (const [i, b] of bridges.entries()) {
      const roots = shell ? b.shellRoots : b.roots;
      assert.ok(roots.length >= 2);
      for (const root of roots) {
        const id = ids.get(root.toArray().join())!;
        p.fromBufferAttribute(pos, id);
        assert.ok((shell ? -1 : 1) * (p.length() - root.length()) > 1);
        const wall = walls[i].getAttribute("position");
        assert.ok(
          template.vertices.some(
            ({ y }, j) =>
              y === (shell ? s.rows : 0) &&
              p.fromBufferAttribute(wall, j).distanceTo(root) < 5,
          ),
        );
      }
    }
    blendJunctions(patch, walls, bridges, s, shell);
    assert.ok(patch.getAttribute("normal").array.every(Number.isFinite));
    assert.deepEqual(Float32Array.from(frame.vertices), original);
    patch.dispose();
    raw.dispose();
  }
  for (const wall of walls) wall.dispose();
});

test("Solid ends grow inward while leaving a perforated center", () => {
  const open = bridgeTemplate({ ...bridgeDefault, solid: 8 });
  const fuller = bridgeTemplate({ ...bridgeDefault, solid: 30 });
  assert.deepEqual(open.indices, fuller.indices);
  const edges = (t: typeof open) =>
    t.vertices.filter((v) => v.y === 0 || v.y === bridgeDefault.rows);
  assert.equal(edges(open).length, edges(fuller).length);
  assert.ok(edges(open).length > 30);
  const latticeBand = (t: typeof open) =>
    t.vertices.filter((v) => Math.abs(v.y / bridgeDefault.rows - 0.5) < 0.22)
      .length;
  assert.ok(latticeBand(fuller) > latticeBand(open));
});

import { initialProject, parseProject, serializeProject } from "./project.ts";

test("Project settings round-trip both cores, all three effects, wiring and display options", () => {
  const project = structuredClone(initialProject);
  project.sphere.type = "fibonacci";
  project.sphere.botanical.bloom.shape = forms.Agave;
  project.sphere.botanical.bloom.finish.texture = "Frost";
  project.sphere.fibonacci.mode = "spacing";
  project.sphere.fibonacci.spacing = 31.592;
  project.shell.shape.drop = 155;
  project.shell.finish.mode = "spacing";
  project.shell.finish.lead = 103.25;
  project.lattice.finish.ribTies = true;
  project.lattice.bridges.pattern = "Diamond";
  project.lattice.bridges.blend = 18.75;
  project.sphere.lighting = {
    ...settingsFor(122, DEFAULT_EFFECT),
    name: "Happy holidays ❄️",
  };
  project.lattice.lighting = {
    ...settingsFor(77, DEFAULT_EFFECT),
    sourceFx: 8,
  };
  project.shell.lighting.reverse = true;
  project.view.lights = false;
  project.view.solo = "shell";
  const serialized = serializeProject(project);
  assert.ok(serialized.length < 10000);
  const parsed = parseProject(JSON.parse(serialized));
  assert.deepEqual(parsed, project);
  assert.deepEqual(parseProject(JSON.parse(serializeProject(parsed))), project);
});

test("Settings support all catalog effects and built-in shapes", () => {
  const file = JSON.parse(serializeProject(initialProject));
  for (const [i, effect] of EFFECTS.entries()) {
    file.shell.lighting = settingsFor(effect.id, DEFAULT_EFFECT);
    file.lattice.bridges.pattern = bridgePatterns[i % bridgePatterns.length];
    file.lattice.shape.pattern = patterns[i % patterns.length];
    const shapes = Object.values(forms);
    file.sphere.botanical.bloom.shape = shapes[i % shapes.length];
    assert.deepEqual(parseProject(file).shell.lighting, file.shell.lighting);
  }
});

test("Settings reject unrelated, incompatible or unsafe values before loading", () => {
  const file = JSON.parse(serializeProject(initialProject));
  assert.throws(
    () => parseProject({ 1: toWledPreset("Test", DEFAULT_EFFECT, 20) }),
    /project settings/,
  );
  assert.throws(() => parseProject({ ...file, version: 999 }), /version/);
  assert.throws(() => parseProject({ ...file, sphere: null }), /sphere/);
  file.shell.shape.density = 100000;
  assert.throws(() => parseProject(file), /shell.shape.density/);
  file.shell.shape.density = 2;
  file.lattice.bridges.rows = 3.25;
  assert.throws(() => parseProject(file), /lattice.bridges.rows/);
  file.lattice.bridges.rows = 3;
  file.sphere.lighting.fx = -1;
  assert.throws(() => parseProject(file), /sphere.lighting.fx/);
  file.sphere.lighting.fx = 8;
  file.shell.lighting.colors[1][2] = 256;
  assert.throws(() => parseProject(file), /shell.lighting.colors/);
  file.shell.lighting.colors[1][2] = 255;
  file.sphere.fibonacci.count = 12;
  assert.throws(() => parseProject(file), /wire reach/);
});
