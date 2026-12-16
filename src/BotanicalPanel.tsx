import { useState } from "react";
import {
  ChevronRight,
  Lightbulb,
  Route,
  Scan,
  Shuffle,
  Sparkles,
  Undo2,
} from "lucide-react";
import { Range, lengths } from "./Controls";
import {
  forms,
  initialBotanical,
  textures,
  type Botanical,
  type BloomShape,
  type Diffuser,
} from "./botanical";
import SavedDesigns from "./SavedDesigns";
import { MAX_LEDS } from "./core";
import { MAX_JUMP, MIN_SPACING } from "./hardware";

type Props = {
  value: Botanical;
  change: (next: Botanical) => void;
  diameter: number;
  resize: (n: number) => void;
  solo: boolean;
  isolate: () => void;
  effect: string;
  open: (panel: "wiring" | "effects") => void;
  min: number;
  longest: number;
};
const storageKey = "led-lodge-botanical-v1";
function loadDesigns(): { name: string; value: Botanical }[] {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "[]").filter(
      ({ name, value: b }: { name: string; value: Botanical }) => {
        const valid = (o: Record<string, unknown>, defaults: object) =>
          o &&
          Object.entries(defaults).every(([key, v]) =>
            typeof v === "number"
              ? Number.isFinite(o[key])
              : typeof o[key] === typeof v,
          );
        return (
          typeof name === "string" &&
          b &&
          valid(b.shape, initialBotanical.shape) &&
          valid(b.finish, initialBotanical.finish) &&
          ["rings", "spiral", "rosettes"].includes(b.shape.layout) &&
          textures.includes(b.finish.texture) &&
          [b.shape.rows, b.shape.petals, b.shape.ripples].every(
            Number.isInteger,
          ) &&
          Number.isInteger(b.count) &&
          b.count >= 12 &&
          b.count <= MAX_LEDS &&
          b.depth >= 35 &&
          b.depth <= 62 &&
          b.shape.rows >= 3 &&
          b.shape.rows <= 15 &&
          b.shape.petals >= 5 &&
          b.shape.petals <= 32 &&
          b.shape.ripples >= 1 &&
          b.shape.ripples <= 9
        );
      },
    );
  } catch {
    return [];
  }
}
function glyph(s: BloomShape) {
  const path: string[] = [];
  for (const direction of [-1, 1]) {
    for (let i = 0; i <= 40; i++) {
      const t = direction === 1 ? i / 40 : 1 - i / 40;
      const width =
        9 *
        (s.width / 155) ** 0.8 *
        Math.sin(Math.PI * t) ** (s.point / 100) *
        (1 + ((2 * t - 1) * s.fullness) / 100) *
        (1 -
          (s.serration / 100) * (0.5 - 0.5 * Math.sin(t * 6.28 * s.ripples)));
      path.push(
        (26 + direction * width + s.sweep * 0.1 * t * t).toFixed(2) +
          "," +
          (
            29 -
            t * 28 +
            s.ruffle * 0.02 * Math.sin(t * s.ripples * 6.28)
          ).toFixed(2),
      );
    }
  }
  return "M" + path.join("L") + "Z";
}
const designs = Object.entries(forms).map(([name, shape]) => ({
  name,
  shape,
  path: glyph(shape),
}));
export function FitWarning({ min, longest }: { min: number; longest: number }) {
  if (min >= MIN_SPACING && longest <= MAX_JUMP) return null;
  return (
    <p className="warning">
      {min < MIN_SPACING
        ? "Internal LEDs are too close for the modeled beads. Enlarge the core or lower the count."
        : "The longest jump exceeds the modeled lead allowance. Shrink the core, increase the count or change the route."}
    </p>
  );
}
export default function BotanicalPanel({
  value,
  change,
  diameter,
  resize,
  solo,
  isolate,
  effect,
  open,
  min,
  longest,
}: Props) {
  const [page, setPage] = useState("Shape");
  const [previous, setPrevious] = useState<BloomShape>();
  const { shape: s, finish: f } = value;
  const patch = (p: Partial<BloomShape>) =>
    change({ ...value, shape: { ...s, ...p } });
  const finish = (p: Partial<Diffuser>) =>
    change({ ...value, finish: { ...f, ...p } });
  function slider(
    k: Exclude<keyof BloomShape, "layout">,
    label: string,
    min: number,
    max: number,
    unit = "%",
  ) {
    return (
      <Range
        label={label}
        min={min}
        max={max}
        value={s[k]}
        unit={unit}
        onChange={(v) => patch({ [k]: v })}
      />
    );
  }
  function material(
    k: Exclude<keyof Diffuser, "texture">,
    label: string,
    min = 0,
    max = 100,
  ) {
    return (
      <Range
        label={label}
        min={min}
        max={max}
        value={f[k]}
        unit="%"
        onChange={(v) => finish({ [k]: v })}
      />
    );
  }
  function shuffle() {
    const draw = (a: number, b: number) =>
      a + Math.floor(Math.random() * (b - a + 1));
    setPrevious(s);
    patch({
      ...designs[draw(0, designs.length - 1)].shape,
      lean: draw(-68, 68),
      sweep: draw(-60, 60),
      rows: draw(5, 11),
      petals: draw(9, 24),
      tilt: draw(5, 85),
      cup: draw(-65, 95),
      fold: draw(-35, 80),
      curl: draw(-65, 80),
      ruffle: draw(0, 75),
      variation: draw(0, 38),
      seed: draw(1, 999),
    });
  }
  return (
    <div className="shell-panel">
      <div className="section-heading">
        Botanical
        <div className="shell-tools">
          {previous && (
            <button
              title="Undo shuffle"
              onClick={() => {
                patch(previous);
                setPrevious(undefined);
              }}
            >
              <Undo2 size={15} />
            </button>
          )}
          <button
            title="Randomize petals"
            className="shuffle"
            onClick={shuffle}
          >
            <Shuffle size={14} />
            Shuffle
          </button>
          <button
            title={solo ? "Restore layer visibility" : "Isolate sphere"}
            aria-pressed={solo}
            onClick={isolate}
          >
            <Scan size={15} />
            {solo ? "Show all" : "Isolate"}
          </button>
        </div>
      </div>
      <div className="shell-size">
        <Range
          label="Sphere diameter"
          min={100}
          max={1000}
          unit="mm"
          value={diameter}
          onChange={resize}
        />
      </div>
      <div className="segmented botanical-tabs">
        {["Shape", "Sculpt", "Finish", "Lights", "Saved"].map((name) => (
          <button
            key={name}
            aria-pressed={page === name}
            className={page === name ? "active" : ""}
            onClick={() => setPage(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <FitWarning min={min} longest={longest} />
      {page === "Shape" && (
        <>
          <div
            className="pattern-grid"
            role="group"
            aria-label="Botanical shapes"
          >
            {designs.map(({ name, shape, path }) => (
              <button
                key={name}
                aria-pressed={JSON.stringify(shape) === JSON.stringify(s)}
                onClick={() => patch(shape)}
              >
                <svg
                  viewBox="0 0 52 32"
                  width="52"
                  height="32"
                  aria-hidden="true"
                >
                  {[-39, 39, 0].map((a) => (
                    <path
                      key={a}
                      transform={"rotate(" + a + " 26 29)"}
                      d={path}
                      fill="currentColor"
                      fillOpacity=".1"
                      stroke="currentColor"
                      strokeWidth="1.35"
                    />
                  ))}
                </svg>
                {name}
              </button>
            ))}
          </div>
          <div className="segmented petal-layout">
            {(["rings", "spiral", "rosettes"] as const).map((layout) => (
              <button
                key={layout}
                className={layout === s.layout ? "active" : ""}
                aria-pressed={layout === s.layout}
                onClick={() => patch({ layout })}
              >
                {layout === "rings"
                  ? "Rings"
                  : layout === "spiral"
                    ? "Golden spiral"
                    : "Rosettes"}
              </button>
            ))}
          </div>
          {slider(
            "rows",
            s.layout === "rosettes" ? "Flowers" : "Layers",
            3,
            15,
            "",
          )}
          {slider(
            "petals",
            s.layout === "rosettes" ? "Petals per flower" : "Petals at equator",
            5,
            32,
            "",
          )}
          {slider(
            "stagger",
            s.layout === "rings"
              ? "Ring offset"
              : s.layout === "rosettes"
                ? "Flower opening"
                : "Spiral twist",
            0,
            100,
          )}
          {slider("lean", "Petal angle", -110, 110, "°")}
          {slider("tilt", "Bloom tilt", -90, 90, "°")}
          {slider("rotation", "Rotation", 0, 360, "°")}
        </>
      )}
      {page === "Sculpt" && (
        <>
          <div className="section-heading">Overlap & profile</div>
          {slider("length", "Petal length", 75, 300)}
          {slider("width", "Petal width", 50, 255)}
          {slider("point", "Pointed tips", 18, 125)}
          {slider("fullness", "Fullness toward tip", -85, 85)}
          {slider("sweep", "Side sweep", -80, 80, "°")}
          <div className="section-heading">Folds & edges</div>
          {slider("lift", "Petal lift", 0, 100)}
          {slider("cup", "Cupping", -100, 100)}
          {slider("fold", "Center fold", -100, 100)}
          {slider("curl", "Tip curl", -100, 100)}
          {slider("ruffle", "Ruffle", 0, 100)}
          {slider("serration", "Serration", 0, 88)}
          {slider("ripples", "Edge waves", 1, 9, "")}
          {slider("variation", "Organic variation", 0, 80)}
          {slider("seed", "Pattern seed", 1, 999, "")}
          <p className="hint">
            Petals fit within the sphere diameter. Overlap is visual, so check
            intersections and thickness before fabrication.
          </p>
        </>
      )}
      {page === "Finish" && (
        <>
          <div className="section-heading">Diffuser texture</div>
          <div
            className="pattern-grid"
            role="group"
            aria-label="Diffuser texture"
          >
            {textures.map((texture) => (
              <button
                key={texture}
                aria-pressed={texture === f.texture}
                onClick={() => finish({ texture })}
              >
                <i className={"sample " + texture.toLowerCase()} />
                {texture}
              </button>
            ))}
          </div>
          {f.texture !== "Opal" && (
            <>
              {material("scale", "Pattern frequency", 25, 240)}
              {material("relief", "Texture strength")}
            </>
          )}
          {material("diffusion", "Diffusion")}
          {material("transmission", "Light transmission")}
          {material("pearl", "Iridescence")}
          {material("edge", "Edge glow")}
          {material("contrast", "Overlap shading")}
          <p className="hint">
            Zoom in to inspect the texture. These are visual approximations of a
            milky diffuser.
          </p>
        </>
      )}
      {page === "Lights" && (
        <>
          <div className="section-heading">
            Internal LEDs
            <Lightbulb size={15} />
          </div>
          <p className="hint">
            A smaller Fibonacci globe lights the petal liner from inside. The
            sphere WLED effect drives this globe.
          </p>
          <Range
            label="Internal LEDs"
            value={value.count}
            min={12}
            max={MAX_LEDS}
            onChange={(count) => change({ ...value, count })}
          />
          <Range
            label="Core diameter"
            value={(diameter * value.depth) / 100}
            min={diameter * 0.35}
            max={diameter * 0.62}
            unit="mm"
            onChange={(d) =>
              change({
                ...value,
                depth: Math.max(35, Math.min(62, (100 * d) / diameter)),
              })
            }
          />
          {material("diffusion", "Diffusion")}
          {material("transmission", "Light transmission")}
          <div className="spacing-note">
            <span>Minimum spacing</span>
            <strong>{lengths(min)}</strong>
          </div>
          <button
            className="selected-effect picker shell-shortcut"
            onClick={() => open("effects")}
          >
            <Sparkles size={16} />
            <span>
              <strong>Sphere WLED effect</strong>
              <small>{effect}</small>
            </span>
            <ChevronRight size={15} />
          </button>
          <button
            className="selected-effect picker shell-shortcut"
            onClick={() => open("wiring")}
          >
            <Route size={16} />
            <span>
              <strong>Inspect internal wiring</strong>
              <small>{lengths(longest)} longest jump</small>
            </span>
            <ChevronRight size={15} />
          </button>
        </>
      )}
      {page === "Saved" && (
        <SavedDesigns
          title="Bloom"
          hint="Saved in this browser. Restore the petals, diffuser and internal lights at the current sphere diameter."
          storageKey={storageKey}
          value={{ value }}
          loadDesigns={loadDesigns}
          restore={(d) => {
            change(d.value);
            setPrevious(undefined);
          }}
          describe={({ value: b }) => (
            <>
              {b.shape.rows}{" "}
              {b.shape.layout === "rosettes" ? "flowers" : "layers"} ·{" "}
              {b.finish.texture} · {b.count} LEDs
            </>
          )}
        />
      )}
    </div>
  );
}
