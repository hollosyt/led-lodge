// JS interface to the WLED 16.0.1 C++ simulator. See firmware/build.py and firmware/NOTICE.
import type { EffectSettings, Point, RGB } from "./core.ts";
import { byId, substitutes, settingsFor } from "./catalog.ts";

type Firmware = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  init(w: number, h: number, seed: number): number;
  set(...args: number[]): void;
  tick(ms: number): number;
  input(): number;
  modeData(id: number): number;
};
const env: Record<string, Function> = {
  js_fmod: (a: number, b: number) => a % b,
};
for (const k of [
  "sin",
  "cos",
  "tan",
  "exp",
  "log",
  "log2",
  "log10",
  "pow",
  "atan2",
  "acos",
  "asin",
] as const)
  env["js_" + k] = Math[k];
const pack = ([r, g, b]: RGB) => (r << 16) | (g << 8) | b;
export function gridSize(count: number) {
  const height = Math.max(8, Math.round(Math.sqrt(count / 2)));
  return { width: Math.max(16, Math.ceil(count / height)), height };
}
// Sample a rectangular WLED matrix by longitude and latitude. Keep strip mode in wire order.
export function projectGrid(
  points: Point[],
  order: number[],
  reverse: boolean,
) {
  const { width, height } = gridSize(points.length);
  return order.map((id) => {
    const { x, y, z } = points[id];
    const col =
      Math.floor((0.5 + Math.atan2(x, z) / (2 * Math.PI)) * width) % width;
    const row = Math.min(
      height - 1,
      Math.floor((Math.acos(y) * height) / Math.PI),
    );
    return row * width + (reverse ? width - 1 - col : col);
  });
}
export class WledEngine {
  api: Firmware;
  first = true;
  source?: WledEngine;
  sourceId?: number;
  constructor(module: WebAssembly.Module, w: number, h: number) {
    this.api = new WebAssembly.Instance(module, { env })
      .exports as unknown as Firmware;
    this.api.__wasm_call_ctors();
    if (!this.api.init(w, h, 1))
      throw new Error("WLED could not allocate this layout.");
  }
  apply(s: EffectSettings) {
    const d = byId.get(s.fx)!.defaults;
    const copy = s.fx === 77;
    const pal =
      substitutes.get(s.pal) ?? (s.pal === 0 && d.pal === 35 ? 8 : s.pal);
    this.api.set(
      s.fx,
      s.sx,
      s.ix,
      pal,
      ...s.colors.map(pack),
      s.c1 ?? d.c1 ?? 128,
      s.c2 ?? d.c2 ?? 128,
      copy ? 0 : (s.c3 ?? d.c3 ?? 16),
      +(s.o1 ?? d.o1 ?? 0),
      copy ? 1 : +(s.o2 ?? d.o2 ?? 0),
      +(s.o3 ?? d.o3 ?? 0),
      0,
    );
  }
  tick(ms: number, n: number) {
    // Use a fixed uptime so multiple sine oscillators don't all start in phase.
    const ptr = this.api.tick(this.first ? 65537500 + ms : ms);
    this.first = false;
    return new Uint32Array(this.api.memory.buffer, ptr, n);
  }
}

export class EffectPlayer {
  module: WebAssembly.Module;
  engine?: WledEngine;
  settings?: EffectSettings;
  order?: number[];
  mapping?: number[];
  pixels?: Uint32Array;
  last = 0;
  start = 0;
  canvas?: HTMLCanvasElement;
  image?: HTMLImageElement;
  constructor(module: WebAssembly.Module) {
    this.module = module;
  }
  render(
    time: number,
    points: Point[],
    order: number[],
    s: EffectSettings,
    out: Float32Array,
    image?: HTMLImageElement,
  ) {
    const n = points.length;
    const effect = byId.get(s.fx)!;
    const { width, height } = effect.matrix
      ? gridSize(n)
      : { width: n, height: 1 };
    const entries = width * height;
    const reset =
      !this.engine || s.fx !== this.settings?.fx || this.order?.length !== n;
    const changed = reset || s !== this.settings || this.image !== image;
    if (reset) {
      this.engine = new WledEngine(this.module, width, height);
      this.canvas = undefined;
      this.last = this.start = time;
    }
    const engine = this.engine!;
    if (changed || this.order !== order) {
      if (effect.matrix) this.mapping = projectGrid(points, order, s.reverse);
      else this.mapping = undefined;
      this.order = order;
      this.settings = s;
      this.image = image;
      if (!effect.browser) engine.apply(s);
      if (reset && effect.particle) {
        for (let i = 0; i < 60; i++) engine.tick(23, entries);
      }
      if (s.fx === 77) {
        const sourceId = s.sourceFx ?? 9;
        if (engine.sourceId !== sourceId) {
          engine.source = new WledEngine(this.module, width, 1);
          engine.sourceId = sourceId;
        }
        engine.source!.apply(settingsFor(sourceId, s));
      }
    }
    const elapsed = Math.floor(time - this.last);
    if (changed || elapsed >= 23) {
      if (effect.browser) {
        this.pixels = this.drawMedia(time - this.start, width, height, s);
        this.last = time;
      } else {
        // A fixed cadence matters for stateful particles, trails and audio simulation.
        let steps = Math.max(1, Math.min(5, Math.floor(elapsed / 23)));
        while (steps--) {
          const ms = elapsed < 23 ? elapsed : 23;
          if (engine.source) {
            const input = engine.source.tick(ms, entries);
            new Uint32Array(
              engine.api.memory.buffer,
              engine.api.input(),
              entries,
            ).set(input);
          }
          this.pixels = engine.tick(ms, entries);
          this.last += ms;
        }
      }
    }
    const scale = s.bri / (255 * 255);
    for (let i = 0; i < n; i++) {
      const color =
        this.pixels![this.mapping?.[i] ?? (s.reverse ? n - 1 - i : i)];
      out[3 * i] = ((color >>> 16) & 255) * scale;
      out[3 * i + 1] = ((color >>> 8) & 255) * scale;
      out[3 * i + 2] = (color & 255) * scale;
    }
  }
  // The firmware's filesystem and font manager aren't available in WebAssembly.
  // Use a local image or text raster, with WLED's scroll timing and Y offset.
  drawMedia(time: number, w: number, h: number, s: EffectSettings) {
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.save();
    ctx.fillStyle = "rgb(" + s.colors[1].join(",") + ")";
    ctx.globalAlpha = s.fx === 122 ? 1 - (s.c1 ?? 0) / 270 : 1;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    if (s.fx === 53) {
      if (this.image) {
        ctx.filter = "blur(" + s.ix / 64 + "px)";
        ctx.drawImage(this.image, 0, 0, w, h);
      }
    } else {
      ctx.font =
        "bold " +
        Math.round(5 + ((s.c2 ?? 128) / 255) * (h - 4)) +
        "px sans-serif";
      const text = s.name || "LED Lodge",
        width = ctx.measureText(text).width;
      const step = Math.floor(time / (250 - (s.sx * 200) / 255));
      const x =
        width <= w
          ? (w - width) / 2
          : s.o3
            ? (step % (w + width)) - width
            : w - (step % (w + width));
      ctx.textBaseline = "middle";
      ctx.translate(x + width / 2, (s.ix * h) / 255);
      ctx.rotate(((Math.floor(((s.c3 ?? 16) * 4) / 31) - 2) * Math.PI) / 2);
      const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      grad.addColorStop(0, "rgb(" + s.colors[0].join(",") + ")");
      grad.addColorStop(1, "rgb(" + s.colors[s.o1 ? 2 : 0].join(",") + ")");
      ctx.fillStyle = grad;
      ctx.fillText(text, -width / 2, 0);
    }
    ctx.restore();
    const bytes = ctx.getImageData(0, 0, w, h).data;
    return Uint32Array.from(
      { length: w * h },
      (_, i) =>
        (bytes[i * 4] << 16) | (bytes[i * 4 + 1] << 8) | bytes[i * 4 + 2],
    );
  }
}
