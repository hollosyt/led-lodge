import {
  bridgeDefault,
  bridgePatterns,
  type BridgePreview,
  type Bridge,
  type BridgeSettings,
} from "./bridges";
import SavedDesigns from "./SavedDesigns";
import { useState } from "react";
import {
  Check,
  Shuffle,
  Undo2,
  Eye,
  EyeOff,
  Scan,
  Route,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import {
  latticeBounds,
  patterns,
  MAX_BULLETS,
  initialFinish,
  initialShape,
  type Finish,
  type Pattern,
  type ShellShape,
} from "./lattice";
import { Range, Toggle } from "./Controls";

const paths: Record<Pattern, string> = {
  Voronoi:
    "M-2 9 8 12 16 4 14 -2 M8 12 6 22 15 28 25 21 23 10 16 4 M23 10 36 6 43 14 39 24 25 21 M36 6 38 -2 M43 14 55 11 M39 24 47 31 M6 22 -2 24 M15 28 15 32",
  Honeycomb:
    "M0 4 9 9 18 4 27 9 36 4 45 9 54 4 M0 25 9 20 18 25 27 20 36 25 45 20 54 25 M9 9V20 M27 9V20 M45 9V20 M0 4V0 M18 4V0 M36 4V0 M0 25V30 M18 25V30 M36 25V30",
  Geodesic:
    "M0 7.5H52 M0 22.5H52 M-5.5 30 12.5 0 M12.5 30 30.5 0 M30.5 30 48.5 0 M48.5 30 66.5 0 M-5.5 0 12.5 30 M12.5 0 30.5 30 M30.5 0 48.5 30 M48.5 0 66.5 30",
  Kagome:
    "M0 7H54 M0 23H54 M-1 30 17 0 M26 30 44 0 M53 30 71 0 M-10 0 8 30 M17 0 35 30 M44 0 62 30",
  Diamond:
    "M-7 30 17 0 M9 30 33 0 M25 30 49 0 M41 30 65 0 M-7 0 17 30 M9 0 33 30 M25 0 49 30 M41 0 65 30",
  Ribs: "M4 0 Q0 15 4 30 M15 0 Q12 15 15 30 M26 0V30 M37 0 Q40 15 37 30 M48 0 Q52 15 48 30 M0 6 Q26 11 52 6 M0 20 Q26 25 52 20",
};
const round = {
  drop: 0,
  stretch: 0,
  taper: 0,
  waist: 0,
  bloom: 0,
  lobes: 5,
  twist: 0,
  ripple: 0,
};
const forms = {
  Sphere: round,
  Drop: { ...round, drop: 155 },
  Lantern: { ...round, stretch: 43, waist: 5, bloom: 12, lobes: 8 },
  Bloom: { ...round, bloom: 40, lobes: 6, twist: 50, stretch: 6 },
  Cocoon: { ...round, stretch: 64, taper: 12, ripple: 8, twist: -92 },
  "Sea urchin": { ...round, waist: -15, bloom: 24, lobes: 12, ripple: 15 },
  Vortex: { ...round, stretch: 22, bloom: 28, lobes: 4, twist: 165 },
};

type Props = {
  openWiring: () => void;
  openLighting: () => void;
  shellEffect: string;
  shortLeads: number;
  shape: ShellShape;
  finish: Finish;
  setShape: (s: ShellShape) => void;
  setFinish: (f: Finish) => void;
  count: number;
  frameDiameter: number;
  frameHeight: number;
  bodyWidth: number;
  innerDiameter: number;
  visible: boolean;
  enclosure?: {
    gap: number;
    limited: boolean;
    blocked: number;
    settings: BridgeSettings;
    bridges: Bridge[];
    change: (settings: BridgeSettings) => void;
    preview: BridgePreview;
    setPreview: (on: BridgePreview) => void;
  };
  solo: boolean;
  setView: (show: boolean, solo: boolean) => void;
};

export default function ShellPanel({
  openWiring,
  openLighting,
  shellEffect,
  shortLeads,
  shape,
  finish,
  setShape,
  setFinish,
  count,
  visible,
  enclosure,
  solo,
  setView,
  frameDiameter,
  frameHeight,
  bodyWidth,
  innerDiameter,
}: Props) {
  const title = enclosure ? "Inner lattice" : "Outer shell";
  const label = enclosure ? "Lattice" : "Shell";
  const bounds = enclosure
    ? latticeBounds(enclosure.gap, shape.depth, finish.pixels)
    : null;
  const [page, setPage] = useState("Lattice");
  const [lastBridge, setLastBridge] = useState<BridgeSettings>();
  const editingBridges = page === "Bridges" && enclosure;
  const [previous, setPrevious] = useState<ShellShape>();
  const patch = (values: Partial<ShellShape>) =>
    setShape({ ...shape, ...values });
  const change = (values: Partial<Finish>) =>
    setFinish({ ...finish, ...values });
  // Changing the radial allowance moves the frame on both sides of the center.
  const diameterOffset = frameDiameter - 2 * shape.gap;
  const minDiameter = Math.ceil(
    Math.max(innerDiameter + 2 * (shape.depth + 10), diameterOffset + 24) -
      1e-6,
  );
  function shuffle() {
    const draw = (min: number, max: number) =>
      Math.floor(min + Math.random() * (max - min + 1));
    if (editingBridges) {
      setLastBridge(enclosure.settings);
      enclosure.change({
        ...enclosure.settings,
        pattern: bridgePatterns[draw(0, 4)],
        columns: draw(3, 7),
        rows: draw(3, 7),
        solid: draw(12, 28),
        joint: draw(8, 17),
        innerFlare: draw(16, 65),
        outerFlare: draw(24, 90),
        waist: draw(12, 31),
        waistPosition: draw(32, 64),
        pinch: draw(22, 96),
        width: draw(15, 46),
        rounding: draw(30, 100),
        twist: draw(-145, 145),
        warp: draw(0, 90),
        seed: draw(1, 999),
      });
      return;
    }
    setPrevious(shape);
    patch({
      seed: draw(1, 999),
      pattern: patterns[draw(0, patterns.length - 1)],
      density: draw(2, 4),
      rounding: draw(10, 100),
      warp: draw(0, 90),
      twist: draw(-130, 130),
      lobes: draw(3, 9),
      bloom: draw(0, 35),
      stretch: draw(-10, 42),
      taper: draw(-12, 12),
      waist: draw(-12, 12),
      ripple: draw(0, 18),
      drop: draw(0, 5) === 0 ? draw(70, 170) : 0,
    });
  }
  function slider(
    key: Exclude<keyof ShellShape, "pattern">,
    label: string,
    min: number,
    max: number,
    unit = "",
    step = 1,
  ) {
    return (
      <Range
        key={key}
        label={label}
        min={min}
        max={max}
        unit={unit}
        step={step}
        value={shape[key]}
        onChange={(value) => patch({ [key]: value })}
      />
    );
  }
  return (
    <div className="shell-panel">
      <div className="section-heading">
        {title}
        <div className="shell-tools">
          {(editingBridges ? lastBridge : previous) && (
            <button
              title="Undo shuffle"
              aria-label="Undo shuffle"
              onClick={() => {
                if (editingBridges && lastBridge) {
                  enclosure.change(lastBridge);
                  setLastBridge(undefined);
                  return;
                }
                if (previous) setShape(previous);
                setPrevious(undefined);
              }}
            >
              <Undo2 size={15} />
            </button>
          )}
          <button
            className="shuffle"
            title={
              editingBridges
                ? "Randomize bridge style"
                : "Randomize lattice and form"
            }
            onClick={shuffle}
          >
            <Shuffle size={14} />
            Shuffle
          </button>
          <button
            title={"Isolate " + title.toLowerCase()}
            aria-label={"Isolate " + title.toLowerCase()}
            aria-pressed={visible && solo}
            onClick={() => setView(true, !solo)}
          >
            <Scan size={16} />
          </button>
          <button
            title={(visible ? "Hide " : "Show ") + title.toLowerCase()}
            aria-label={(visible ? "Hide " : "Show ") + title.toLowerCase()}
            aria-pressed={visible}
            onClick={() => setView(!visible, false)}
          >
            {visible ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
        </div>
      </div>
      {!editingBridges && (
        <div className="shell-size">
          {bounds ? (
            <>
              {bounds.max > bounds.min ? (
                <Range
                  label="Base diameter"
                  unit="mm"
                  min={innerDiameter + 2 * (bounds.min + bounds.thickness)}
                  max={innerDiameter + 2 * (bounds.max + bounds.thickness)}
                  value={
                    innerDiameter +
                    2 * (Math.min(shape.gap, bounds.max) + bounds.thickness)
                  }
                  onChange={(d) =>
                    patch({ gap: (d - innerDiameter) / 2 - bounds.thickness })
                  }
                />
              ) : (
                <p className="hint">
                  Increase the outer shell gap or reduce rib depth to resize
                  this lattice.
                </p>
              )}
              <div className="spacing-note drop-size">
                <span>Fitted diameter</span>
                <strong>
                  {Math.round(frameDiameter * 10) / 10} mm ·{" "}
                  {Number((frameDiameter / 25.4).toFixed(3))} in
                </strong>
              </div>
            </>
          ) : (
            <Range
              label="Shell diameter"
              value={frameDiameter}
              min={Math.min(minDiameter, frameDiameter)}
              max={Math.ceil(diameterOffset + 1200)}
              unit="mm"
              onChange={(value) =>
                patch({ gap: Math.max(12, (value - diameterOffset) / 2) })
              }
            />
          )}
          {shape.drop > 0 && (
            <div className="spacing-note drop-size">
              <span>Body width × height</span>
              <strong>
                {Math.round(bodyWidth)} × {Math.round(frameHeight)} mm
              </strong>
            </div>
          )}
        </div>
      )}
      <div className="segmented">
        {[
          "Lattice",
          "Form",
          ...(enclosure ? ["Bridges"] : []),
          "Pixels",
          "Saved",
        ].map((name) => (
          <button
            key={name}
            aria-pressed={page === name}
            className={page === name ? "active" : ""}
            onClick={() => {
              setPage(name);
              enclosure?.setPreview(name === "Bridges" ? "structure" : false);
            }}
          >
            {enclosure && name === "Lattice" ? "Pattern" : name}
            {!enclosure && name === "Pixels" && (
              <small aria-hidden="true">{count}</small>
            )}
          </button>
        ))}
      </div>
      {enclosure && finish.pixels && enclosure.blocked > 0 ? (
        <p className="warning">
          Some ribs lack space for the 20 mm bullets. Only mounts with enough
          radial clearance are used. Increase the shell gap to fit more.
        </p>
      ) : enclosure?.limited ? (
        <p className="hint">
          The frame is fitted to the available gap. Increase the shell diameter
          for more room.
        </p>
      ) : null}
      {!visible && (
        <p className="hint">{label} hidden. Edit any setting to show it.</p>
      )}
      {page === "Lattice" && (
        <>
          <div className="pattern-grid" role="group" aria-label="Lattice type">
            {patterns.map((name) => (
              <button
                key={name}
                aria-pressed={shape.pattern === name}
                onClick={() => patch({ pattern: name })}
              >
                <svg
                  viewBox="0 0 52 30"
                  width="52"
                  height="30"
                  aria-hidden="true"
                >
                  <path
                    d={paths[name]}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.55"
                    strokeLinejoin="round"
                  />
                </svg>
                {name}
              </button>
            ))}
          </div>
          <div className="section-heading">Plastic</div>
          <div
            className="filaments"
            role="group"
            aria-label={title + " plastic"}
          >
            {(["white", "translucent"] as const).map((plastic) => (
              <button
                key={plastic}
                aria-pressed={finish.plastic === plastic}
                onClick={() => change({ plastic })}
              >
                <i className={plastic} />
                {plastic === "white" ? "White" : "Translucent"}
                {finish.plastic === plastic && <Check size={13} />}
              </button>
            ))}
          </div>
          {finish.plastic === "translucent" && (
            <Range
              label="Opacity"
              min={12}
              max={92}
              value={finish.opacity}
              unit="%"
              onChange={(opacity) => change({ opacity })}
            />
          )}
          {slider("density", "Lattice density", 1, 6)}
          {slider("width", "Rib width", 3, 26, "mm", 0.5)}
          {slider("rounding", "Corner rounding", 0, 100, "%")}
          {slider("depth", "Rib depth", 3, 22, "mm", 0.5)}
          {slider("warp", "Cell distortion", 0, 100, "%")}
          {slider("rotation", "Rotation", 0, 360, "°")}
          {slider("seed", "Pattern seed", 1, 999)}
          <p className="hint">
            Rib width is approximate and varies around each opening. Use Form to
            sculpt the whole frame.
          </p>
        </>
      )}
      {page === "Form" && (
        <>
          <div className="section-heading">Starting shapes</div>
          <div className="form-grid">
            {Object.entries(forms).map(([name, values]) => (
              <button
                key={name}
                aria-pressed={Object.entries(values).every(
                  ([k, v]) => shape[k as keyof ShellShape] === v,
                )}
                onClick={() => patch(values)}
              >
                {name}
              </button>
            ))}
          </div>
          {slider("drop", "Drop height", 0, 210, "%")}
          {enclosure ? (
            <>
              {slider("follow", "Follow shell", 0, 100, "%")}
              <p className="hint">
                Follow shell adds the outer profile to your shape. Base diameter
                includes rib depth before shaping. Bullet height is reserved
                separately.
              </p>
            </>
          ) : (
            <>
              {slider("gap", "Base gap", 12, 600, "mm")}
              <p className="hint">
                Diameter is twice the distance from center to the farthest rib,
                excluding pixels. The base gap sets the radius before shaping.
              </p>
            </>
          )}
          {slider("stretch", "Polar stretch", -32, 75, "%")}
          {slider("taper", "Taper", -40, 40, "%")}
          {slider("waist", "Waist", -40, 30, "%")}
          {slider("lobes", "Lobes", 2, 14)}
          {slider("bloom", "Lobe depth", 0, 52, "%")}
          {slider("twist", "Twist", -240, 240, "°")}
          {slider("ripple", "Surface ripple", 0, 40, "%")}
          <p className="hint">
            Deformations scale with the inner radius.{" "}
            {enclosure
              ? "The lattice stays inside the nominal shell profile."
              : "Inward curves stop at a nominal 10 mm gap."}
          </p>
        </>
      )}
      {page === "Bridges" && enclosure && <BridgePanel {...enclosure} />}
      {page === "Saved" && (
        <SavedShells
          bridges={enclosure?.settings}
          shape={shape}
          finish={finish}
          restore={(design) => {
            setPrevious(undefined);
            setLastBridge(undefined);
            setShape(design.shape);
            setFinish(design.finish);
            enclosure?.change(design.bridges ?? bridgeDefault);
          }}
        />
      )}
      {page === "Pixels" && (
        <>
          <Toggle
            label="WS2811 bullet pixels"
            checked={finish.pixels}
            description="12 mm bodies on the ribs"
            onChange={() => change({ pixels: !finish.pixels })}
          />
          {finish.pixels && (
            <>
              <div className="section-heading pixel-density">
                Light density <strong>{count} mounted</strong>
              </div>
              <div className="segmented">
                <button
                  className={finish.mode === "count" ? "active" : ""}
                  aria-pressed={finish.mode === "count"}
                  onClick={() => change({ mode: "count" })}
                >
                  By count
                </button>
                <button
                  className={finish.mode === "spacing" ? "active" : ""}
                  aria-pressed={finish.mode === "spacing"}
                  onClick={() => change({ mode: "spacing" })}
                >
                  By spacing
                </button>
              </div>
              {finish.mode === "count" ? (
                <>
                  <Range
                    label="Pixel count"
                    value={finish.count}
                    min={1}
                    max={MAX_BULLETS}
                    unit="LEDs"
                    onChange={(count) => change({ count })}
                  />
                  {count < finish.count && (
                    <p className="warning">
                      Placed {count} of {finish.count} pixels at least 14 mm
                      apart. Increase lattice density or shell diameter to fit
                      more.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <Range
                    label="Min. spacing"
                    value={finish.spacing}
                    min={14}
                    max={250}
                    unit="mm"
                    onChange={(spacing) => change({ spacing })}
                  />
                  <p className="hint">
                    Smaller spacing fits more lights. Count adjusts with the
                    shell, up to {MAX_BULLETS.toLocaleString()} pixels. Measured
                    between mount centers in a straight line.
                  </p>
                </>
              )}
              <div className="section-divider" />
              <button
                className="selected-effect picker shell-shortcut"
                onClick={openLighting}
              >
                <Sparkles size={16} />
                <span>
                  <strong>{label} WLED effect</strong>
                  <small>{shellEffect}</small>
                </span>
                <ChevronRight size={15} />
              </button>
              <button
                className="selected-effect picker shell-shortcut"
                onClick={openWiring}
              >
                <Route size={16} />
                <span>
                  <strong>{label} wiring</strong>
                  <small>
                    {finish.lead} mm leads ·{" "}
                    {shortLeads ? shortLeads + " short" : "No gaps"}
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
              <Toggle
                label={"Show " + label.toLowerCase() + " wires"}
                checked={finish.wires}
                onChange={() => change({ wires: !finish.wires })}
              />
              <Toggle
                label="Show zip ties"
                checked={finish.ties}
                onChange={() => change({ ties: !finish.ties })}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function BridgePanel({
  settings,
  bridges,
  change,
  preview,
  setPreview,
}: NonNullable<Props["enclosure"]>) {
  const patch = (values: Partial<BridgeSettings>) =>
    change({ ...settings, ...values });
  const spans = bridges.map((b) => b.length);
  const open = settings.pattern !== "Rod";
  function slider(
    key: Exclude<keyof BridgeSettings, "pattern" | "placement">,
    label: string,
    min: number,
    max: number,
    unit = "",
    step = 1,
  ) {
    return (
      <Range
        label={label}
        min={min}
        max={max}
        unit={unit}
        step={step}
        value={settings[key]}
        onChange={(v) => patch({ [key]: v })}
      />
    );
  }
  return (
    <>
      <div className="section-heading pixel-density">
        Shell bridges{" "}
        <strong>
          {bridges.length} of {settings.count} fitted
        </strong>
      </div>
      <div className="segmented" role="group" aria-label="Bridge view">
        {(
          [
            ["Assembly", false],
            ["Structure", "structure"],
            ["Highlight", "highlight"],
            ["Detail", "detail"],
          ] as const
        ).map(([label, mode]) => (
          <button
            key={label}
            aria-pressed={preview === mode}
            className={preview === mode ? "active" : ""}
            onClick={() => setPreview(mode)}
            disabled={mode === "detail" && !spans.length}
          >
            {label}
          </button>
        ))}
      </div>
      {preview === "detail" && spans.length > 0 && (
        <p className="hint">
          First bridge with the shell ribs above and inner lattice below.
        </p>
      )}
      {slider("count", "Contact points", 0, 24)}
      {settings.count > 0 && (
        <>
          {bridges.length < settings.count && (
            <p className="warning">
              Some contacts lack clear rib space. Try smaller contact pads,
              fewer pixels or a different placement.
            </p>
          )}
          <div
            className="pattern-grid"
            role="group"
            aria-label="Bridge pattern"
          >
            {bridgePatterns.map((pattern) => (
              <button
                key={pattern}
                aria-pressed={settings.pattern === pattern}
                onClick={() => patch({ pattern })}
              >
                <svg
                  viewBox="0 0 52 30"
                  width="52"
                  height="30"
                  aria-hidden="true"
                >
                  <path
                    d={
                      pattern === "Rod" ? "M-2 12H54M-2 18H54" : paths[pattern]
                    }
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.55"
                    strokeLinejoin="round"
                  />
                </svg>
                {pattern}
              </button>
            ))}
          </div>
          {open && (
            <>
              <div className="section-heading">Bridge profile</div>
              {slider("solid", "Solid ends", 5, 35, "%")}
              {slider("joint", "Joint thickness", 4, 24, "mm", 0.5)}
              {slider("blend", "Rib blend length", 0, 46, "mm")}
              {slider("outerFlare", "Shell flare", 0, 150, "mm")}
              {slider("waist", "Waist diameter", 6, 60, "mm")}
              {slider("innerFlare", "Inner flare", 0, 150, "mm")}
              <p className="hint">
                Rib blend length controls how far the supporting ribs curve into
                each bridge. Zero leaves the ribs unchanged.
              </p>
              {slider("lift", "Pixel clearance lift", 0, 40, "mm")}
              <p className="hint">
                Raise the spaces between rib contacts for nearby LEDs. The rim
                stays open at the base.
              </p>
              {slider("waistPosition", "Waist position", 20, 80, "%")}
              {slider("pinch", "Pinch", 0, 100, "%")}
              <div className="section-heading">Openings</div>
              {slider("columns", "Cells around", 3, 10)}
              {slider("rows", "Rows along", 2, 10)}
              {slider("width", "Rib width", 10, 65, "%")}
              {slider("depth", "Rib depth", 1, 8, "mm", 0.5)}
              {slider("rounding", "Corner rounding", 0, 100, "%")}
              {slider("twist", "Bridge twist", -240, 240, "°")}
              {slider("warp", "Distortion", 0, 100, "%")}
              {slider("seed", "Bridge seed", 1, 999)}
            </>
          )}
          <div className="section-heading">Placement</div>
          <div className="segmented" role="group" aria-label="Bridge placement">
            {(["Globe", "Ring", "Twin rings"] as const).map((placement) => (
              <button
                key={placement}
                className={placement === settings.placement ? "active" : ""}
                aria-pressed={placement === settings.placement}
                onClick={() => patch({ placement })}
              >
                {placement}
              </button>
            ))}
          </div>
          {slider(
            "diameter",
            open ? "Center clearance" : "Bridge diameter",
            2,
            18,
            "mm",
            0.5,
          )}
          {slider("rotation", "Placement rotation", 0, 360, "°")}
          {settings.placement !== "Ring" &&
            slider("spread", "Vertical spread", 10, 100, "%")}
          {slider("bow", "Side bend", -25, 25, "%")}
          {spans.length > 0 && (
            <div className="spacing-note drop-size">
              <span>Centerline lengths</span>
              <strong>
                {Math.min(...spans).toFixed(1)}–{Math.max(...spans).toFixed(1)}{" "}
                mm
              </strong>
            </div>
          )}
        </>
      )}
      <p className="hint">
        The count measures bridges. Each end can meet several ribs. Check
        hardware clearance and strength separately.
      </p>
    </>
  );
}

type Design = {
  name: string;
  shape: ShellShape;
  finish: Finish;
  bridges?: BridgeSettings;
};

function loadDesigns(storageKey: string): Design[] {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return items
      .filter(
        (d: Design) =>
          typeof d?.name === "string" &&
          d.finish &&
          patterns.includes(d.shape?.pattern) &&
          Number.isInteger(d.shape.density) &&
          d.shape.density >= 1 &&
          d.shape.density <= 6 &&
          d.finish.count >= 1 &&
          d.finish.count <= MAX_BULLETS,
      )
      .map((d: Design) => ({
        ...d,
        ...(d.bridges && {
          bridges: {
            ...bridgeDefault,
            ...d.bridges,
            pattern: d.bridges.pattern ?? "Rod",
          },
        }),
        shape: { ...initialShape, ...d.shape },
        finish: { ...initialFinish, ...d.finish },
      }));
  } catch {
    return [];
  }
}
function SavedShells({
  bridges,
  shape,
  finish,
  restore,
}: Pick<Props, "shape" | "finish"> & {
  bridges?: BridgeSettings;
  restore: (design: Design) => void;
}) {
  const inner = !!bridges;
  const storageKey = inner
    ? "led-lodge-inner-lattices-v1"
    : "led-lodge-shells-v1";
  return (
    <SavedDesigns
      title={inner ? "Lattice" : "Shell"}
      storageKey={storageKey}
      loadDesigns={() => loadDesigns(storageKey)}
      value={{ shape, finish, ...(bridges && { bridges }) }}
      restore={restore}
      describe={(d) => (
        <>
          {" "}
          {d.shape.pattern} · {d.finish.plastic} ·{" "}
          {inner && (d.bridges?.count ?? bridgeDefault.count) + " bridges · "}
          {!d.finish.pixels
            ? "Unlit"
            : d.finish.mode === "count"
              ? d.finish.count + " pixels"
              : d.finish.spacing + " mm spacing"}
        </>
      )}
    />
  );
}
