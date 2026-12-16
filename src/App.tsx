import { planBridges, type BridgePreview } from "./bridges";
import {
  initialProject,
  layerHeights,
  parseProject,
  projectFormat,
  serializeProject,
  type Project,
} from "./project";
import ProjectPreview from "./ProjectPreview";
import BotanicalPanel, { FitWarning } from "./BotanicalPanel";
import { anchors, linerRadius } from "./botanical";
import { useFrame, frameLayout } from "./useFrame";
import ShellWiringPanel from "./ShellWiringPanel";
import { Range, Toggle, inches, displayMm, lengths, feet } from "./Controls";
import ShellPanel from "./ShellPanel";
import {
  STRING,
  MAX_JUMP,
  MIN_SPACING,
  fitShape,
  routeShape,
  routeNames,
  sockets,
  connectionLengths,
  type Route as RouteId,
} from "./hardware";
import { useMemo, useRef, useState, useEffect } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  Box,
  Network,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Code2,
  Expand,
  FileJson,
  Grid2X2,
  Flower2,
  Layers3,
  Lightbulb,
  LightbulbOff,
  Maximize2,
  MousePointer2,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Route,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Hexagon,
  Trash2,
  X,
} from "lucide-react";
import { Logo, EffectArt } from "./Artwork";
import { sliders, toggles, settingsFor, byId, substitutes } from "./catalog";
import { gridSize, projectGrid } from "./effects";
import EffectBrowser from "./EffectBrowser";
import SphereScene from "./SphereScene";
import {
  EFFECTS,
  PALETTES,
  STARTER_PRESETS,
  MAX_LEDS,
  meanSpacing,
  countForSpacing,
  fibonacciSphere,
  layoutStats,
  parsePresets,
  toWledPreset,
} from "./core";
import type { EffectSettings, Preset, RGB } from "./core";
function download(name: string, data: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const hex = (color: RGB) =>
  `#${color.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const fromHex = (color: string): RGB => [
  parseInt(color.slice(1, 3), 16),
  parseInt(color.slice(3, 5), 16),
  parseInt(color.slice(5, 7), 16),
];
function loadSaved(): Preset[] {
  try {
    const v = JSON.parse(localStorage.getItem("led-lodge-presets") || "[]");
    return Array.isArray(v)
      ? v.filter(
          (p: Preset) =>
            p?.id &&
            p?.name &&
            p?.settings &&
            EFFECTS.some((e) => e.id === p.settings.fx) &&
            PALETTES.some((e) => e.id === p.settings.pal) &&
            Array.isArray(p.settings.colors) &&
            p.settings.colors.length === 3 &&
            p.settings.colors.every(
              (c) =>
                Array.isArray(c) &&
                c.length === 3 &&
                c.every((v) => Number.isFinite(v) && v >= 0 && v <= 255),
            ) &&
            ["sx", "ix", "bri"].every(
              (k) =>
                Number.isFinite(p.settings[k as keyof EffectSettings]) &&
                Number(p.settings[k as keyof EffectSettings]) >= 0 &&
                Number(p.settings[k as keyof EffectSettings]) <= 255,
            ),
        )
      : [];
  } catch {
    return [];
  }
}
type Layer = "sphere" | "lattice" | "shell";
function useLighting(initial: EffectSettings, preset: string) {
  const [settings, setSettings] = useState(initial);
  const [activePreset, setActivePreset] = useState(preset);
  const [media, setMedia] = useState<{
    name: string;
    image: HTMLImageElement;
  }>();
  return {
    settings,
    setSettings,
    activePreset,
    setActivePreset,
    setMedia,
    image: media?.name === settings.name ? media?.image : undefined,
    restore(value: EffectSettings) {
      setSettings(value);
      setActivePreset(value === initial ? preset : "");
      setMedia(undefined);
    },
  };
}

const {
  sphere: startSphere,
  lattice: startLattice,
  shell: startShell,
  view: startView,
} = initialProject;
const startClassic = startSphere.fibonacci;
export default function App() {
  const [resetId, setResetId] = useState(0);
  const [outerShape, setOuterShape] = useState(startShell.shape);
  const [finish, setFinish] = useState(startShell.finish);
  const [outer, setOuter] = useState(startShell.visible);
  const [solo, setSolo] = useState(startView.solo);
  const [middleShape, setMiddleShape] = useState(startLattice.shape);
  const [middleFinish, setMiddleFinish] = useState(startLattice.finish);
  const [bridgeSettings, setBridgeSettings] = useState(startLattice.bridges);
  const [bridgeView, setBridgeView] = useState<BridgePreview>(false);
  const [showMiddle, setShowMiddle] = useState(startLattice.visible);
  const [filament, setFilament] = useState(startClassic.filament);
  const [layerHeight, setLayerHeight] = useState(startClassic.layerHeight);
  const [inspect, setInspect] = useState(false);
  const [botanical, setBotanical] = useState(startSphere.type === "botanical");
  const [bloom, setBloom] = useState(startSphere.botanical.bloom);
  const [bloomDiameter, setBloomDiameter] = useState<number>(
    startSphere.botanical.diameter,
  );
  const [bloomWiring, setBloomWiring] = useState(startSphere.botanical.wiring);
  const [classicDiameter, setDiameter] = useState(startClassic.diameter),
    [classicCount, setCount] = useState(startClassic.count),
    [spacing, setSpacing] = useState(startClassic.spacing),
    [mode, setMode] = useState(startClassic.mode);
  const ledSize = STRING.bodyWidth,
    protrusion = STRING.exposure;
  const [classicWiring, setClassicWiring] = useState(startClassic.wiring);
  const diameter = botanical ? bloomDiameter : classicDiameter;
  const coreDiameter = botanical ? (diameter * bloom.depth) / 100 : diameter;
  const count = botanical ? bloom.count : classicCount;
  const wiring = botanical ? bloomWiring : classicWiring;
  const setWiring = botanical ? setBloomWiring : setClassicWiring;
  const [fitNote, setFitNote] = useState("");
  const [showSlack, setShowSlack] = useState(startView.showSlack);
  const sphereLight = useLighting(startSphere.lighting, "polar");
  const shellLight = useLighting(startShell.lighting, "");
  const middleLight = useLighting(startLattice.lighting, "");
  const [layer, setLayer] = useState(startView.layer);
  const isMiddle = layer === "lattice";
  const isShell = layer === "shell";
  const { settings, setSettings, activePreset, setActivePreset, setMedia } =
    isShell ? shellLight : isMiddle ? middleLight : sphereLight;
  const [playing, setPlaying] = useState(startView.playing),
    [rotate, setRotate] = useState(startView.rotate),
    [wire, setWire] = useState(false),
    [shell, setShell] = useState(startSphere.surface),
    [lights, setLights] = useState(startView.lights),
    [grid, setGrid] = useState(startView.grid),
    [home, setHome] = useState(0);
  const outerFrame = useFrame(outerShape, finish, diameter);
  const middleFrame = useFrame(middleShape, middleFinish, diameter, outerFrame);
  const bridges = useMemo(
    () =>
      planBridges(
        middleFrame.lattice,
        outerFrame.lattice,
        middleFrame.mounts,
        bridgeSettings,
      ),
    [
      middleFrame.lattice,
      outerFrame.lattice,
      middleFrame.mounts,
      bridgeSettings,
    ],
  );
  const [tab, setTab] = useState<
      "shell" | "lattice" | "geometry" | "wiring" | "effects"
    >("lattice"),
    [library, setLibrary] = useState<"effects" | "presets">("effects");
  useEffect(() => {
    setBridgeView(false);
  }, [tab]);
  const [saved, setSaved] = useState<Preset[]>(loadSaved),
    [modal, setModal] = useState<
      | "save"
      | "export"
      | "about"
      | { filename: string; project: Project }
      | null
    >(null),
    [presetName, setPresetName] = useState("My sphere preset"),
    [message, setMessage] = useState(""),
    [sceneError, setSceneError] = useState("");
  const projectInput = useRef<HTMLInputElement>(null),
    fileInput = useRef<HTMLInputElement>(null),
    viewport = useRef<HTMLDivElement>(null);
  const actualCount = count;
  const selectedCount =
    layer === "sphere"
      ? actualCount
      : (isShell ? outerFrame : middleFrame).mounts.length;
  const outerWire = tab === "wiring" && isShell;
  const middleWire = tab === "wiring" && isMiddle;
  const layerName = isShell ? "Shell" : isMiddle ? "Lattice" : "Sphere";
  const middleEffect = byId.get(middleLight.settings.fx)!;
  const middleVisible =
    showMiddle && (!solo || solo === "lattice") && !wire && !inspect;
  const outerVisible =
    outer && (!solo || solo === "shell") && !wire && !inspect;
  const activeBridgeView =
    tab === "lattice" && middleVisible && outerVisible && bridgeView;
  const lightsVisible =
    (lights || tab === "wiring" || wire) && !activeBridgeView;
  const sphereEffect = byId.get(sphereLight.settings.fx)!;
  const shellEffect = byId.get(shellLight.settings.fx)!;
  function selectLayer(next: Layer) {
    setLayer(next);
    setWire(tab === "wiring" && next === "sphere");
    if (next !== solo) setSolo(null);
    if (next === "shell") setOuter(true);
    if (next === "lattice") setShowMiddle(true);
    if (next !== "sphere") setInspect(false);
  }
  // Geometry panels stay on their own layer when the library is targeting another one.
  const editingMiddle =
    tab === "lattice" || ((tab === "wiring" || tab === "effects") && isMiddle);
  const frameLayer = editingMiddle ? "lattice" : "shell";
  const frame = editingMiddle ? middleFrame : outerFrame;
  const { lattice, mounts, leads, shortLeads } = frame;
  const frameFinish = editingMiddle ? middleFinish : finish;
  const setFrameFinish = editingMiddle ? setMiddleFinish : setFinish;
  const setFrameVisible = editingMiddle ? setShowMiddle : setOuter;
  function openFramePanel(
    target: "shell" | "lattice",
    panel: "wiring" | "effects",
  ) {
    selectLayer(target);
    setTab(panel);
    if (panel === "wiring")
      (target === "shell" ? setFinish : setMiddleFinish)((f) => ({
        ...f,
        wires: true,
      }));
  }
  function layerPicker(label: string) {
    return (
      <div className="segmented layer-picker" role="group" aria-label={label}>
        <button
          className={layer === "sphere" ? "active" : ""}
          aria-pressed={layer === "sphere"}
          onClick={() => selectLayer("sphere")}
        >
          <Orbit size={14} />
          Sphere
        </button>
        <button
          className={isMiddle ? "active" : ""}
          aria-pressed={isMiddle}
          onClick={() => selectLayer("lattice")}
        >
          <Hexagon size={14} />
          Lattice
        </button>
        <button
          className={isShell ? "active" : ""}
          aria-pressed={isShell}
          onClick={() => selectLayer("shell")}
        >
          <Network size={14} />
          Shell
        </button>
      </div>
    );
  }
  const points = useMemo(() => fibonacciSphere(count), [count]);
  const shape = useMemo(() => routeShape(points, wiring), [points, wiring]);
  const order = shape.order;
  const stats = useMemo(
    () => layoutStats(points, order, coreDiameter),
    [points, order, coreDiameter],
  );
  const links = useMemo(
    () => connectionLengths(points, order, coreDiameter),
    [points, order, coreDiameter],
  );
  const looseMeters = links.reduce((sum, l) => sum + l.slack, 0) / 1000;
  const stringMeters = ((count - 1) * STRING.pitch) / 1000;
  const routes = useMemo(
    () =>
      tab === "wiring"
        ? (Object.keys(routeNames) as RouteId[]).map((id) => {
            const option = id === wiring ? shape : routeShape(points, id);
            const allowed =
              (botanical
                ? option.stats.min * coreDiameter >= MIN_SPACING
                : coreDiameter >= option.minimum) &&
              coreDiameter <= option.maximum;
            return {
              id,
              name: routeNames[id],
              allowed,
              desc:
                botanical && option.stats.min * coreDiameter < MIN_SPACING
                  ? "Beads too close"
                  : (allowed ? "Max " : "Too far · ") +
                    lengths(option.stats.longest * coreDiameter),
            };
          })
        : [],
    [points, coreDiameter, tab, shape, wiring, botanical],
  );
  function changeGeometry(d: number, n: number, target?: number) {
    if (!Number.isFinite(d) || !Number.isInteger(n) || n < 12 || n > MAX_LEDS)
      return false;
    let route = wiring;
    let next = n === count ? shape : fitShape(n, d, route);
    if (d > next.maximum && route !== "short") {
      next = fitShape(n, d, "short");
      route = "short";
    }
    if (d < next.minimum || d > next.maximum) {
      const issue =
        d < next.minimum
          ? "Beads too close. Use fewer LEDs or a diameter of at least " +
            lengths(next.minimum)
          : "Wire too short. Use more LEDs or a diameter up to " +
            lengths(next.maximum);
      setFitNote("Kept previous layout. " + issue + " for " + n + " LEDs.");
      return false;
    }
    setFitNote(
      wiring !== route
        ? "Switched to Short jumps to keep each connection within reach."
        : "",
    );
    setWiring(route);
    setDiameter(d);
    setCount(n);
    if (target !== undefined) setSpacing(target);
    return true;
  }
  const effect = byId.get(settings.fx)!;
  useEffect(() => {
    if (sphereEffect.matrix || shellEffect.matrix || middleEffect.matrix)
      setHome((v) => v + 1);
  }, [sphereEffect.id, shellEffect.id, middleEffect.id]);
  const [browse, setBrowse] = useState(false);
  const featured = [
    9, 8, 2, 15, 10, 11, 12, 0, 1, 38, 66, 67, 97, 101, 124, 187, 218,
  ];
  if (!featured.includes(effect.id)) featured.unshift(effect.id);
  const matrix = gridSize(Math.max(1, selectedCount));
  const patch = (p: Partial<EffectSettings>) => {
    setSettings((s) => ({ ...s, ...p }));
    setActivePreset("");
  };
  useEffect(() => {
    try {
      localStorage.setItem("led-lodge-presets", JSON.stringify(saved));
    } catch {
      setMessage("Browser storage is full. Export your presets to keep them.");
    }
  }, [saved]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 6500);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModal(null);
        setBrowse(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const allPresets = [...STARTER_PRESETS, ...saved];
  const exportProject = () => {
    const project: Project = {
      sphere: {
        type: botanical ? "botanical" : "fibonacci",
        surface: shell,
        botanical: { diameter: bloomDiameter, wiring: bloomWiring, bloom },
        fibonacci: {
          diameter: classicDiameter,
          count: classicCount,
          mode,
          spacing,
          wiring: classicWiring,
          filament,
          layerHeight,
        },
        lighting: sphereLight.settings,
      },
      lattice: {
        visible: showMiddle,
        shape: middleShape,
        finish: middleFinish,
        bridges: bridgeSettings,
        lighting: middleLight.settings,
      },
      shell: {
        visible: outer,
        shape: outerShape,
        finish,
        lighting: shellLight.settings,
      },
      view: { layer, solo, lights, grid, playing, rotate, showSlack },
    };
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
    download(
      "led-lodge-settings-" + stamp + ".json",
      serializeProject(project),
    );
    if (modal === "export") setModal(null);
    setMessage(
      "Project settings exported. Share the JSON file to open this design in LED Lodge.",
    );
  };
  const exportPresets = () => {
    const presets = Object.fromEntries(
      allPresets.map((p, i) => [
        String(i + 1),
        toWledPreset(p.name, p.settings, selectedCount),
      ]),
    );
    download("presets.json", JSON.stringify(presets, null, 2));
    setMessage("WLED presets.json exported.");
  };
  const exportLayout = () => {
    const index = Array(actualCount);
    order.forEach((id, i) => (index[id] = i));
    download(
      "fibonacci-sphere.json",
      JSON.stringify(
        {
          units: "mm",
          shell: botanical
            ? {
                type: "Botanical diffuser",
                ...bloom,
                withinSpacingAndReach:
                  stats.min >= MIN_SPACING && stats.longest <= MAX_JUMP,
                ledGlobeDiameter: coreDiameter,
                linerDiameter: diameter * linerRadius,
                petalCount: anchors(bloom.shape).length,
              }
            : { finish: "matte FDM", filament, layerHeight },
          innerLattice: {
            bridges: { ...bridgeSettings, contacts: bridges },
            ...frameLayout(
              middleFrame,
              middleFinish,
              showMiddle,
              middleLight.settings,
              middleEffect.matrix,
              "Lattice",
            ),
          },
          outerShell: frameLayout(
            outerFrame,
            finish,
            outer,
            shellLight.settings,
            shellEffect.matrix,
            "Shell",
          ),
          inches: {
            ...(botanical
              ? { ledGlobeDiameter: coreDiameter / 25.4 }
              : { layerHeight: layerHeight / 25.4 }),
            diameter: diameter / 25.4,
            ledDiameter: ledSize / 25.4,
            protrusion: protrusion / 25.4,
            meanSpacing: stats.average / 25.4,
            minimumSpacing: stats.min / 25.4,
            longestJump: stats.longest / 25.4,
            stringLength: (stringMeters * 1000) / 25.4,
            beadLength: STRING.bodyLength / 25.4,
            pitch: STRING.pitch / 25.4,
            freeWire: STRING.freeWire / 25.4,
            points: points.map((p, i) => ({
              point: i,
              led: index[i],
              x: (p.x * coreDiameter) / 50.8,
              y: (p.y * coreDiameter) / 50.8,
              z: (p.z * coreDiameter) / 50.8,
            })),
          },
          diameter,
          ledDiameter: ledSize,
          protrusion,
          goldenAngle: 137.507764,
          wiring,
          stringLengthMeters: stringMeters,
          excessLeadMeters: looseMeters,
          straightChordsMeters: stats.wire,
          hardware: {
            ...STRING,
            maxCenterJump: MAX_JUMP,
            minimumCenterSpacing: MIN_SPACING,
          },
          mountsByPoint: sockets(points, order, coreDiameter),
          connections: links,
          minimumSpacing: stats.min,
          meanSpacing: stats.average,
          longestJump: stats.longest,
          ...(sphereEffect.matrix
            ? {
                virtualMatrix: {
                  ...gridSize(actualCount),
                  cellByWireIndex: projectGrid(
                    points,
                    order,
                    sphereLight.settings.reverse,
                  ),
                },
              }
            : {}),
          coordinateSystem: "Y-up, origin at sphere center",
          points: points.map((p, i) => ({
            point: i,
            led: index[i],
            x: (p.x * coreDiameter) / 2,
            y: (p.y * coreDiameter) / 2,
            z: (p.z * coreDiameter) / 2,
          })),
          order,
          preset: toWledPreset(
            "Sphere prototype",
            sphereLight.settings,
            actualCount,
          ),
        },
        null,
        2,
      ),
    );
    setMessage("Sphere, lattice and outer shell exported.");
  };
  const importFile = async (file: File, kind: "project" | "presets") => {
    try {
      if (kind === "project" && file.size > 1024 * 1024)
        throw new Error(
          "Choose a project settings JSON file under 1 MB. Sphere layouts contain coordinates and cannot be loaded here.",
        );
      const data = JSON.parse(await file.text());
      if (kind === "project" || data?.format === projectFormat) {
        const project = parseProject(data);
        setMessage("");
        setModal({ filename: file.name, project });
        return;
      }
      const skipped: string[] = [];
      const presets = parsePresets(data, skipped);
      if (presets.length + allPresets.length > 250)
        throw new Error("Too many presets. The WLED file limit is 250.");
      setSaved((prev) => [...prev, ...presets]);
      setLibrary("presets");
      requestAnimationFrame(() =>
        rail.current?.scrollTo({ left: rail.current.scrollWidth }),
      );
      setMessage(
        `Imported ${presets.length} preset${presets.length === 1 ? "" : "s"}. ${skipped.length ? "Skipped " + skipped.length + ". " + skipped[0] : "Choose a layer before applying a preset."}`,
      );
    } catch (e) {
      setMessage(
        e instanceof SyntaxError
          ? "This file isn’t valid JSON. Your design is unchanged."
          : e instanceof Error
            ? e.message
            : "Could not import this file.",
      );
    }
  };
  const setDensity = (n: number) => {
    if (changeGeometry(diameter, n)) setMode("count");
  };
  const rail = useRef<HTMLDivElement>(null);
  const chooseEffect = (fx: number) => {
    if (fx !== settings.fx) {
      const next = settingsFor(fx, settings);
      if (settings.fx === 9 && settings.pal === 4)
        next.colors = [
          [165, 114, 255],
          [0, 0, 0],
          [15, 236, 241],
        ];
      if (fx === 77)
        next.sourceFx = effect.matrix || effect.browser ? 9 : effect.id;
      setSettings(next);
      setActivePreset("");
    }
    setBrowse(false);
    setInspect(false);
    if (
      (tab !== "shell" &&
        tab !== "lattice" &&
        !(botanical && tab === "geometry")) ||
      byId.get(fx)?.browser
    )
      setTab("effects");
    setWire(false);
    setLibrary("effects");
    requestAnimationFrame(() => {
      rail.current
        ?.querySelector<HTMLElement>("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  };
  async function loadImage(file: File) {
    const image = new Image(),
      url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      setMedia({ name: file.name, image });
      patch({ name: file.name });
    } catch {
      setMessage("Could not open this image. Choose a PNG or JPEG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const savePreset = () => {
    if (!presetName.trim()) return;
    if (allPresets.length >= 250) {
      setMessage("The WLED file limit is 250 presets.");
      return;
    }
    const id = crypto.randomUUID?.() ?? String(Date.now());
    setSaved((prev) => [
      ...prev,
      { id, name: presetName.trim(), settings: structuredClone(settings) },
    ]);
    setActivePreset(id);
    setModal(null);
    setLibrary("presets");
    setMessage("Preset saved in this browser.");
    requestAnimationFrame(() =>
      rail.current?.scrollTo({
        left: rail.current.scrollWidth,
        behavior: "smooth",
      }),
    );
  };
  const applyProject = ({ sphere, lattice, shell, view }: Project) => {
    const { botanical, fibonacci } = sphere;
    setBotanical(sphere.type === "botanical");
    setShell(sphere.surface);
    setBloom(botanical.bloom);
    setBloomDiameter(botanical.diameter);
    setBloomWiring(botanical.wiring);
    setMode(fibonacci.mode);
    setSpacing(fibonacci.spacing);
    setCount(fibonacci.count);
    setDiameter(fibonacci.diameter);
    setFilament(fibonacci.filament);
    setLayerHeight(fibonacci.layerHeight);
    setClassicWiring(fibonacci.wiring);
    setOuterShape(shell.shape);
    setFinish(shell.finish);
    setOuter(shell.visible);
    setMiddleShape(lattice.shape);
    setMiddleFinish(lattice.finish);
    setBridgeSettings(lattice.bridges);
    setShowMiddle(lattice.visible);
    sphereLight.restore(sphere.lighting);
    shellLight.restore(shell.lighting);
    middleLight.restore(lattice.lighting);
    setSolo(view.solo);
    setLayer(view.layer);
    setShowSlack(view.showSlack);
    setGrid(view.grid);
    setLights(view.lights);
    setRotate(view.rotate);
    setPlaying(view.playing);
    // Start in the assembly view even if the sender was inspecting a joint.
    setTab(view.layer === "sphere" ? "geometry" : view.layer);
    setLibrary("effects");
    setBridgeView(false);
    setInspect(false);
    setWire(false);
    setFitNote("");
    setResetId((id) => id + 1);
    setHome((v) => v + 1);
  };
  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <Logo />
          LED Lodge
        </div>
        <div className="header-divider" />
        <h1>Fibonacci Sphere</h1>
        <div className="header-right">
          <button
            className="icon-button help"
            onClick={() => setModal("about")}
            aria-label="About this simulator"
          >
            <CircleHelp size={19} />
          </button>
          <button
            className="import-button"
            aria-label="Import project settings"
            title="Import project settings"
            onClick={() => projectInput.current?.click()}
          >
            <ArrowUpFromLine size={16} /> Import
          </button>
          <input
            ref={projectInput}
            hidden
            type="file"
            accept=".json,application/json"
            aria-label="Project settings file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f, "project");
              e.target.value = "";
            }}
          />
          <button className="export-button" onClick={() => setModal("export")}>
            <ArrowDownToLine size={16} /> Export <ChevronRight size={14} />
          </button>
        </div>
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-title">
            <Settings2 size={19} />
            Configuration
            <button
              className="icon-button"
              title="Reset configuration"
              aria-label="Reset configuration"
              onClick={() => applyProject(initialProject)}
            >
              <RotateCcw size={16} />
            </button>
          </div>
          <div
            className="inspector-tabs"
            role="tablist"
            aria-label="Sphere controls"
          >
            {(
              ["shell", "lattice", "geometry", "wiring", "effects"] as const
            ).map((t) => (
              <button
                role="tab"
                aria-selected={tab === t}
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => {
                  setTab(t);
                  if (t === "geometry") selectLayer("sphere");
                  if (t === "shell" || t === "lattice") selectLayer(t);
                  if (t === "wiring" || t === "effects") selectLayer(layer);
                  if (t !== "geometry") setInspect(false);
                  setWire(t === "wiring" && layer === "sphere");
                }}
              >
                {t === "shell" ? (
                  <Network size={15} />
                ) : t === "lattice" ? (
                  <Hexagon size={15} />
                ) : t === "geometry" ? (
                  <Box size={15} />
                ) : t === "wiring" ? (
                  <Route size={15} />
                ) : (
                  <Sparkles size={15} />
                )}{" "}
                {t === "geometry" ? "Sphere" : t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
          <div className="inspector-content" key={tab + resetId}>
            {(tab === "shell" || tab === "lattice") && (
              <ShellPanel
                enclosure={
                  editingMiddle
                    ? {
                        gap: outerShape.gap,
                        settings: bridgeSettings,
                        bridges,
                        change: setBridgeSettings,
                        preview: middleVisible && outerVisible && bridgeView,
                        setPreview: (on) => {
                          setBridgeView(on);
                          if (on) {
                            selectLayer("lattice");
                            setOuter(true);
                            setSolo(null);
                          }
                        },
                        limited: lattice.limited,
                        blocked: lattice.blocked,
                      }
                    : undefined
                }
                openWiring={() => openFramePanel(frameLayer, "wiring")}
                openLighting={() => openFramePanel(frameLayer, "effects")}
                shellEffect={
                  editingMiddle ? middleEffect.name : shellEffect.name
                }
                shortLeads={shortLeads}
                frameDiameter={2 * lattice.extent}
                bodyWidth={lattice.bodyWidth}
                frameHeight={lattice.maxY - lattice.minY}
                innerDiameter={diameter}
                shape={frame.shape}
                finish={frameFinish}
                setShape={(value) => {
                  (editingMiddle ? setMiddleShape : setOuterShape)(value);
                  selectLayer(frameLayer);
                }}
                setFinish={(value) => {
                  setFrameFinish(value);
                  selectLayer(frameLayer);
                }}
                count={mounts.length}
                visible={editingMiddle ? showMiddle : outer}
                solo={solo === frameLayer}
                setView={(show, isolate) => {
                  setFrameVisible(show);
                  setSolo(isolate ? frameLayer : null);
                }}
              />
            )}
            {tab === "geometry" && (
              <div
                className="segmented"
                role="group"
                aria-label="Inner sphere style"
              >
                {(["Fibonacci", "Botanical"] as const).map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={botanical === !!i}
                    className={botanical === !!i ? "active" : ""}
                    onClick={() => {
                      setBotanical(!!i);
                      setInspect(false);
                      setShell(true);
                      selectLayer("sphere");
                      setWire(false);
                      setFitNote("");
                      if (!i) setSolo(null);
                    }}
                  >
                    {i ? <Flower2 size={15} /> : <Orbit size={15} />}
                    {name}
                  </button>
                ))}
              </div>
            )}
            {tab === "geometry" && botanical && (
              <BotanicalPanel
                value={bloom}
                change={(next) => {
                  setBloom(next);
                  setShell(true);
                  selectLayer("sphere");
                }}
                diameter={diameter}
                resize={setBloomDiameter}
                solo={solo === "sphere"}
                isolate={() => {
                  selectLayer("sphere");
                  setShell(true);
                  setSolo(solo === "sphere" ? null : "sphere");
                }}
                effect={sphereEffect.name}
                open={(panel) => {
                  selectLayer("sphere");
                  setWire(panel === "wiring");
                  setTab(panel);
                }}
                min={stats.min}
                longest={stats.longest}
              />
            )}
            {tab === "geometry" && !botanical && (
              <>
                <div className="section-heading">
                  Inner sphere
                  <button
                    className="inspect"
                    aria-pressed={inspect}
                    onClick={() => {
                      setInspect(!inspect);
                      setShell(true);
                      setWire(false);
                    }}
                  >
                    <Search size={13} />
                    {inspect ? "Fit sphere" : "Inspect surface"}
                  </button>
                </div>
                <div
                  className="filaments"
                  role="group"
                  aria-label="Matte filament"
                >
                  {(["black", "white"] as const).map((f) => (
                    <button
                      key={f}
                      aria-pressed={filament === f}
                      onClick={() => {
                        setFilament(f);
                        setShell(true);
                        setWire(false);
                      }}
                    >
                      <i className={f} />
                      {f === "black" ? "Black" : "White"}
                      {filament === f && <Check size={13} />}
                    </button>
                  ))}
                </div>
                {inspect && (
                  <label className="layer-height">
                    Layer height
                    <select
                      aria-label="Layer height"
                      value={layerHeight}
                      onChange={(e) => setLayerHeight(Number(e.target.value))}
                    >
                      {layerHeights.map((h) => (
                        <option key={h} value={h}>
                          {h.toFixed(2)} mm · {(h / 25.4).toFixed(4)} in
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <Range
                  label="Sphere diameter"
                  value={diameter}
                  min={100}
                  max={1000}
                  step={1}
                  unit="mm"
                  onChange={(d) =>
                    changeGeometry(
                      d,
                      mode === "count" ? count : countForSpacing(d, spacing),
                    )
                  }
                />
                <div className="section-divider" />
                <div className="section-heading">LED spacing</div>
                {fitNote && (
                  <p className="warning" role="alert">
                    {fitNote}
                  </p>
                )}
                <div className="segmented">
                  <button
                    className={mode === "count" ? "active" : ""}
                    onClick={() => {
                      setFitNote("");
                      setMode("count");
                    }}
                  >
                    By count
                  </button>
                  <button
                    className={mode === "spacing" ? "active" : ""}
                    onClick={() => {
                      setFitNote("");
                      setSpacing(stats.average);
                      setMode("spacing");
                    }}
                  >
                    By spacing
                  </button>
                </div>
                {mode === "count" ? (
                  <Range
                    label="Number of LEDs"
                    value={count}
                    min={12}
                    max={MAX_LEDS}
                    step={1}
                    unit="LEDs"
                    onChange={(n) => changeGeometry(diameter, n)}
                  />
                ) : (
                  <Range
                    label="Target spacing"
                    value={spacing}
                    min={Math.min(
                      spacing,
                      Math.round(meanSpacing(diameter, MAX_LEDS) * 10) / 10,
                    )}
                    step={0.1}
                    max={Math.max(
                      spacing,
                      Math.round(meanSpacing(diameter, 12) * 10) / 10,
                    )}
                    unit="mm"
                    onChange={(v) =>
                      changeGeometry(diameter, countForSpacing(diameter, v), v)
                    }
                  />
                )}
                <div className="density-options">
                  {[
                    { n: 250, name: "Sparse" },
                    { n: 600, name: "Balanced" },
                    { n: 1500, name: "Dense" },
                  ].map((d) => (
                    <button
                      className={actualCount === d.n ? "active" : ""}
                      key={d.n}
                      onClick={() => setDensity(d.n)}
                    >
                      <span
                        className={`density-dots density-${d.name.toLowerCase()}`}
                      />
                      <span>{d.name}</span>
                      <small>{d.n}</small>
                    </button>
                  ))}
                </div>
                <div className="spacing-note">
                  <span>Minimum spacing</span>
                  <strong>{lengths(stats.min)}</strong>
                </div>
                <div className="spacing-note">
                  <span>Mean spacing</span>
                  <strong>{lengths(stats.average)}</strong>
                </div>
                {mode === "spacing" && (
                  <p className="hint">
                    Matches mean center spacing as closely as possible within
                    12–2,500 LEDs.
                  </p>
                )}
                <div className="section-divider" />
                <div className="section-heading">
                  BTF · WS2812B{" "}
                  <a
                    className="hardware-link"
                    href="https://www.amazon.com/dp/B0BVZKGYHH"
                    target="_blank"
                    rel="noreferrer"
                  >
                    5 V GRB ↗
                  </a>
                </div>
                <div className="spacing-note">
                  <span>Bead</span>
                  <strong>9.5 × 5.4 mm · 0.374 × 0.213 in</strong>
                </div>
                <div className="spacing-note">
                  <span>String pitch</span>
                  <strong>{lengths(STRING.pitch)}</strong>
                </div>
                <div className="spacing-note">
                  <span>Longest jump</span>
                  <strong>{lengths(stats.longest)}</strong>
                </div>
                <p className="hint">
                  Assumes oval recesses with {lengths(STRING.web)} of material
                  between beads and {lengths(protrusion)} exposed.{" "}
                  <a
                    className="hardware-link"
                    href="https://m.media-amazon.com/images/I/517z0JknOuL._AC_SL1100_.jpg"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Dimensions ↗
                  </a>
                </p>
              </>
            )}
            {(tab === "wiring" || tab === "effects") &&
              layerPicker(
                tab === "wiring" ? "Wiring layer" : "Effect settings layer",
              )}
            {(outerWire || middleWire) && (
              <ShellWiringPanel
                key={layer}
                inner={editingMiddle}
                finish={frameFinish}
                change={(patch) => {
                  setFrameVisible(true);
                  setFrameFinish((f) => ({ ...f, ...patch }));
                }}
                count={mounts.length}
                links={leads}
                solo={solo === frameLayer}
                setSolo={(on) => {
                  setFrameVisible(true);
                  setSolo(on ? frameLayer : null);
                }}
              />
            )}
            {tab === "wiring" && layer === "sphere" && (
              <>
                <div className="section-heading">
                  <span>Wiring order</span>
                  <Route size={14} />
                </div>
                <p className="intro-text">
                  {botanical && (
                    <>Internal globe · {lengths(coreDiameter)} diameter. </>
                  )}
                  Each bead has {lengths(STRING.freeWire)} of free wire.{" "}
                  {botanical ? "Aim for jumps up to" : "Jumps over"}{" "}
                  {lengths(MAX_JUMP)} {botanical ? "" : "are blocked "}to allow
                  for bead orientation.
                </p>
                {botanical && (
                  <FitWarning min={stats.min} longest={stats.longest} />
                )}
                <div className="wiring-options">
                  {routes.map((w) => (
                    <button
                      key={w.id}
                      className={wiring === w.id ? "active" : ""}
                      disabled={!w.allowed}
                      onClick={() => {
                        setWiring(w.id);
                        setFitNote("");
                      }}
                    >
                      <span className="radio-dot" />
                      <span>
                        <strong>{w.name}</strong>
                        <small>{w.desc}</small>
                      </span>
                      {wiring === w.id && <Check size={15} />}
                    </button>
                  ))}
                </div>
                <Toggle
                  label="Show wiring"
                  description="X-ray view of internal connections"
                  checked={wire}
                  onChange={() => setWire(!wire)}
                />
                {wire && (
                  <Toggle
                    label="Show slack"
                    description="Illustrative loops inside the shell"
                    checked={showSlack}
                    onChange={() => setShowSlack(!showSlack)}
                  />
                )}
                <Toggle
                  label="Reverse LED direction"
                  description="Reverse the effect along the chain"
                  checked={settings.reverse}
                  onChange={() => patch({ reverse: !settings.reverse })}
                />
                <div className="section-divider" />
                <div className="section-heading">
                  <span>First to last LED</span>
                  <Route size={14} />
                </div>
                <div className="metric-big">
                  {stringMeters.toFixed(2)}
                  <span>m · {feet(stringMeters)} ft</span>
                </div>
                <p className="hint">
                  At {lengths(STRING.pitch)} per pixel, excluding leads. Assumes
                  continuous stock.
                </p>
                <div className="spec-row">
                  <span>Longest jump</span>
                  <strong>{lengths(stats.longest)}</strong>
                </div>
                <div className="spec-row">
                  <span>Least spare wire</span>
                  <strong>
                    {lengths(Math.min(...links.map((l) => l.slack)))}
                  </strong>
                </div>
                <div className="spec-row">
                  <span>Total loose wire</span>
                  <strong>
                    {looseMeters.toFixed(1)} m · {feet(looseMeters)} ft
                  </strong>
                </div>
                <div className="spec-row">
                  <span>Connections</span>
                  <strong>{actualCount - 1}</strong>
                </div>
                <div className="wire-legend">
                  <span>
                    <i /> LED 0 · start
                  </span>
                  <span>
                    <i /> LED {actualCount - 1} · end
                  </span>
                </div>
                <div className="info-card">
                  <Lightbulb size={17} />
                  <p>
                    Mechanical reach only. Check recess fit, bends and room for
                    loops on a test print. Plan 5 V power separately. Voltage
                    drop and current are outside the simulation.
                  </p>
                </div>
              </>
            )}
            {tab === "effects" && (
              <>
                <div className="section-heading">
                  <span>{layerName} WLED effect</span>
                  <Sparkles size={14} />
                </div>
                {layer !== "sphere" && !frameFinish.pixels && (
                  <Toggle
                    label={"Enable " + layer + " pixels"}
                    checked={false}
                    onChange={() => {
                      setFrameVisible(true);
                      setFrameFinish((f) => ({ ...f, pixels: true }));
                    }}
                  />
                )}
                {isMiddle &&
                  middleFinish.pixels &&
                  !middleFrame.mounts.length && (
                    <p className="warning">
                      No mounted pixels. Increase the outer shell gap.
                    </p>
                  )}
                <button
                  className="selected-effect picker"
                  onClick={() => setBrowse(true)}
                >
                  <span>
                    <strong>{effect.name}</strong>
                    <small>
                      #{effect.id} ·{" "}
                      {effect.browser ? "Browser preview" : "WLED 16.0.1"} ·{" "}
                      {effect.matrix ? "2D" : "1D"}
                    </small>
                  </span>
                  <Search size={16} />
                </button>
                {effect.matrix && (
                  <p className="hint">
                    Virtual {matrix.width} × {matrix.height} matrix wrapped
                    around the {layer} by longitude and latitude.
                  </p>
                )}
                {effect.audio && (
                  <p className="hint">
                    This effect uses WLED’s simulated sound.
                  </p>
                )}
                {effect.id === 219 && (
                  <p className="hint">
                    Change the color or palette to start the transition. Zero
                    minutes runs a 10-second preview.
                  </p>
                )}
                {effect.id === 104 && (
                  <p className="hint">
                    Sunrise takes minutes. Set time to 0 to see the full glow.
                  </p>
                )}
                {effect.id === 53 && (
                  <>
                    <p className="hint">
                      Choose a still image. Presets store the filename. Reopen
                      the image after reloading.
                    </p>
                    <input
                      aria-label="Image file"
                      className="media-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        if (e.target.files?.[0])
                          void loadImage(e.target.files[0]);
                      }}
                    />
                  </>
                )}
                {effect.id === 122 && (
                  <label className="text-effect">
                    Scrolling text
                    <input
                      value={settings.name ?? ""}
                      maxLength={64}
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                  </label>
                )}
                {effect.id === 77 && (
                  <>
                    <p className="hint">
                      Preview a virtual source strip. WLED requires a separate
                      source segment with the selected ID.
                    </p>
                    <select
                      aria-label="Source effect"
                      value={settings.sourceFx ?? 9}
                      onChange={(e) =>
                        patch({ sourceFx: Number(e.target.value) })
                      }
                    >
                      {EFFECTS.filter((e) => !e.matrix && e.id !== 77).map(
                        (e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ),
                      )}
                    </select>
                  </>
                )}
                {sliders.map((key, i) =>
                  effect.controls[i] && !(effect.id === 53 && i === 0) ? (
                    <Range
                      key={key}
                      label={effect.controls[i]}
                      value={
                        settings[key] ??
                        effect.defaults[key] ??
                        (i === 4 ? 16 : 128)
                      }
                      min={0}
                      max={i === 4 ? 31 : 255}
                      onChange={(v) => patch({ [key]: v })}
                    />
                  ) : null,
                )}
                {toggles.map((key, i) =>
                  effect.controls[i + 5] &&
                  effect.id !== 77 &&
                  !(effect.id === 122 && i === 1) ? (
                    <Toggle
                      key={key}
                      label={effect.controls[i + 5]}
                      checked={settings[key] ?? !!effect.defaults[key]}
                      onChange={() =>
                        patch({
                          [key]: !(settings[key] ?? effect.defaults[key]),
                        })
                      }
                    />
                  ) : null,
                )}
                <div className="section-divider" />
                <div className="section-heading">
                  <span>Color palette</span>
                  <Sun size={14} />
                </div>
                <select
                  aria-label="WLED palette"
                  value={settings.pal}
                  onChange={(e) => patch({ pal: Number(e.target.value) })}
                  disabled={!effect.palette || effect.browser}
                >
                  {PALETTES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · #{p.id}
                    </option>
                  ))}
                </select>
                {substitutes.has(settings.pal) && (
                  <p className="hint">
                    Preview uses {PALETTES[substitutes.get(settings.pal)!].name}
                    . The preset keeps {PALETTES[settings.pal].name}.
                  </p>
                )}
                {(settings.fx === 9 || settings.fx === 8) && !settings.pal ? (
                  <p className="hint">
                    The default color wheel is automatic. Choose Color gradient
                    to use three custom colors.
                  </p>
                ) : null}
                <div className="color-inputs">
                  {settings.colors.map((c, i) => (
                    <label key={i}>
                      <input
                        type="color"
                        aria-label={`Color ${i + 1}`}
                        value={hex(c)}
                        onChange={(e) =>
                          patch({
                            pal:
                              ((settings.fx === 9 || settings.fx === 8) &&
                                !settings.pal) ||
                              (settings.pal === 11 &&
                                (settings.fx === 9 || settings.fx === 8))
                                ? 4
                                : settings.pal,
                            colors: settings.colors.map((v, j) =>
                              j === i ? fromHex(e.target.value) : v,
                            ),
                          })
                        }
                      />
                      <span>{["Primary", "Background", "Third"][i]}</span>
                    </label>
                  ))}
                </div>
                <Toggle
                  label="Reverse direction"
                  checked={settings.reverse}
                  onChange={() => patch({ reverse: !settings.reverse })}
                />
                <div className="info-card">
                  <Code2 size={17} />
                  <p>
                    WLED 16.0.1 ·{" "}
                    {effect.browser
                      ? "Browser rendering for media and text."
                      : "Firmware effects compiled to WebAssembly."}{" "}
                    <button onClick={() => setModal("about")}>
                      Read details <ArrowUpRight size={11} />
                    </button>
                  </p>
                </div>
              </>
            )}
          </div>
          <div className="sidebar-footer">
            <div className="field-label">
              <span>
                <Sun size={15} /> {layerName} brightness
              </span>
              <strong>{Math.round((settings.bri / 255) * 100)}%</strong>
            </div>
            <input
              aria-label={layerName + " brightness"}
              type="range"
              min={0}
              max={255}
              value={settings.bri}
              onChange={(e) => patch({ bri: Number(e.target.value) })}
              style={
                {
                  "--fill": `${(settings.bri / 255) * 100}%`,
                } as React.CSSProperties
              }
            />
          </div>
        </aside>
        <main>
          <div className="viewport" ref={viewport}>
            <SphereScene
              bridges={bridges}
              bridgeSettings={bridgeSettings}
              previewBridges={activeBridgeView}
              botanical={botanical ? bloom : null}
              coreDiameter={coreDiameter}
              middleView={{
                frame: middleFrame,
                finish: middleFinish,
                settings: middleLight.settings,
                image: middleLight.image,
                wire: middleWire,
                visible: middleVisible,
              }}
              outerView={{
                frame: outerFrame,
                finish,
                settings: shellLight.settings,
                image: shellLight.image,
                wire: outerWire,
                visible: outerVisible,
              }}
              image={sphereLight.image}
              solo={solo}
              points={points}
              order={order}
              diameter={diameter}
              ledSize={ledSize}
              protrusion={protrusion}
              settings={sphereLight.settings}
              playing={playing}
              rotate={rotate}
              wire={wire}
              showSlack={showSlack}
              links={links}
              shell={shell}
              filament={filament}
              layerHeight={layerHeight}
              inspect={inspect}
              grid={grid}
              lights={lightsVisible}
              home={home}
              onError={setSceneError}
            />
            <div className="viewport-header">
              <div className="view-title">
                <i className={playing ? "live" : ""} />
                {!lightsVisible
                  ? "Shells only"
                  : playing
                    ? "Live preview"
                    : "Paused"}
              </div>
              <div className="viewport-tools">
                <button
                  className={"lights-toggle" + (lightsVisible ? " active" : "")}
                  aria-label="Lights"
                  aria-pressed={lightsVisible}
                  title={
                    lightsVisible
                      ? "Hide LEDs and wiring"
                      : "Show LEDs and wiring"
                  }
                  onClick={() => {
                    setLights(!lightsVisible);
                    setBridgeView(false);
                    if (tab === "wiring" || wire) {
                      setWire(false);
                      setTab(layer === "sphere" ? "geometry" : layer);
                    }
                  }}
                >
                  {lightsVisible ? (
                    <Lightbulb size={16} />
                  ) : (
                    <LightbulbOff size={16} />
                  )}
                  <span>Lights</span>
                </button>
                {[
                  [
                    "Reset camera",
                    <Maximize2 size={17} />,
                    () => {
                      setInspect(false);
                      setHome((v) => v + 1);
                    },
                    undefined,
                  ],
                  [
                    "Floor grid",
                    <Grid2X2 size={17} />,
                    () => setGrid(!grid),
                    grid,
                  ],
                  [
                    "Outer shell",
                    <Network size={17} />,
                    () => {
                      setOuter(!outerVisible);
                      setWire(false);
                      setInspect(false);
                      setSolo(null);
                    },
                    outerVisible,
                  ],
                  [
                    "Inner lattice",
                    <Hexagon size={17} />,
                    () => {
                      setShowMiddle(!middleVisible);
                      setSolo(null);
                      setWire(false);
                      setInspect(false);
                    },
                    middleVisible,
                  ],
                  [
                    "Inner sphere surface",
                    <Layers3 size={17} />,
                    () => {
                      if (solo && solo !== "sphere") {
                        setSolo(null);
                        setShell(true);
                      } else setShell(!shell);
                    },
                    shell && !(solo && solo !== "sphere" && !wire && !inspect),
                  ],
                  [
                    "Show wiring",
                    <Route size={17} />,
                    () => {
                      if (middleWire) setTab("lattice");
                      else if (isMiddle) openFramePanel("lattice", "wiring");
                      else if (outerWire) {
                        setTab("shell");
                      } else if (isShell) openFramePanel("shell", "wiring");
                      else {
                        setWire(!wire);
                        if (!wire) {
                          setTab("wiring");
                          setInspect(false);
                        }
                      }
                    },
                    wire || outerWire || middleWire,
                  ],
                  [
                    "Fullscreen",
                    <Expand size={17} />,
                    () => {
                      if (document.fullscreenElement) document.exitFullscreen();
                      else
                        viewport.current
                          ?.requestFullscreen()
                          .catch(() => setMessage("Fullscreen unavailable."));
                    },
                    undefined,
                  ],
                ].map(([label, icon, action, on]) => (
                  <button
                    key={String(label)}
                    title={String(label)}
                    aria-label={String(label)}
                    aria-pressed={on as boolean | undefined}
                    className={on ? "active" : ""}
                    onClick={action as () => void}
                  >
                    {icon as React.ReactNode}
                  </button>
                ))}
              </div>
            </div>
            {sceneError && <div className="scene-error">{sceneError}</div>}
            <div className="viewport-bottom">
              <div className="playback">
                <button
                  aria-label={playing ? "Pause simulation" : "Play simulation"}
                  onClick={() => setPlaying(!playing)}
                >
                  {playing ? (
                    <Pause size={14} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                </button>
                {lightsVisible ? (
                  <span
                    title={
                      "Sphere · " +
                      sphereEffect.name +
                      " / Lattice · " +
                      middleEffect.name +
                      " / Shell · " +
                      shellEffect.name
                    }
                  >
                    {!solo || solo === "sphere" || wire || inspect ? (
                      <>
                        <Orbit size={13} />
                        {sphereEffect.name}
                      </>
                    ) : null}
                    {middleVisible && middleFrame.mounts.length > 0 && (
                      <>
                        <Hexagon size={13} />
                        {middleEffect.name}
                      </>
                    )}
                    {outerVisible && finish.pixels ? (
                      <>
                        <Network size={13} />
                        {shellEffect.name}
                      </>
                    ) : null}
                  </span>
                ) : (
                  <span>
                    {activeBridgeView === "detail"
                      ? "Bridge detail"
                      : activeBridgeView
                        ? "Bridge structure"
                        : "Lights off"}
                  </span>
                )}
              </div>
              {!inspect && (
                <div className="view-instructions">
                  <MousePointer2 size={13} /> Drag to orbit <i /> Scroll to zoom
                </div>
              )}
              {inspect ? (
                <button className="auto" onClick={() => setInspect(false)}>
                  <Maximize2 size={16} /> Fit sphere
                </button>
              ) : (
                <button
                  className={"auto " + (rotate ? "active" : "")}
                  aria-pressed={rotate}
                  onClick={() => setRotate(!rotate)}
                >
                  <Orbit size={16} />
                  Auto-rotate
                </button>
              )}
            </div>
          </div>
          <div className="stats-bar">
            {botanical &&
            (tab === "geometry" ||
              (tab === "effects" && layer === "sphere")) ? (
              <>
                <div>
                  <Flower2 size={16} />
                  <strong>{anchors(bloom.shape).length}</strong>
                  <span>petals</span>
                </div>
                <div>
                  <Maximize2 size={16} />
                  <strong>{displayMm(diameter)}</strong>
                  <span>
                    mm bloom <b>· {inches(diameter)} in</b>
                  </span>
                </div>
                <div>
                  <Lightbulb size={16} />
                  <strong>{count}</strong>
                  <span>internal LEDs</span>
                </div>
                <div>
                  <Orbit size={16} />
                  <strong>{displayMm(coreDiameter)}</strong>
                  <span>
                    mm core <b>· {inches(coreDiameter)} in</b>
                  </span>
                </div>
              </>
            ) : tab === "shell" ||
              tab === "lattice" ||
              ((tab === "wiring" || tab === "effects") &&
                layer !== "sphere") ? (
              <>
                <div>
                  {editingMiddle ? (
                    <Hexagon size={16} />
                  ) : (
                    <Network size={16} />
                  )}
                  <strong>{lattice.windows}</strong>
                  <span>openings</span>
                </div>
                <div>
                  <Maximize2 size={16} />
                  <strong>{Math.round(lattice.maxY - lattice.minY)}</strong>
                  <span>
                    mm frame height{" "}
                    <b>· {inches(lattice.maxY - lattice.minY)} in</b>
                  </span>
                </div>
                <div>
                  <Lightbulb size={16} />
                  <strong>{mounts.length}</strong>
                  <span>WS2811 pixels</span>
                </div>
                <div>
                  {shortLeads > 0 ? (
                    <button
                      className="short lead-alert"
                      title="Inspect connections"
                      onClick={() => openFramePanel(frameLayer, "wiring")}
                    >
                      <Route size={15} />
                      {shortLeads} short leads
                    </button>
                  ) : (
                    <>
                      <Orbit size={16} />
                      <strong>{actualCount}</strong>
                      <span>inner LEDs</span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div>
                  <Lightbulb size={16} />
                  <strong>{actualCount.toLocaleString()}</strong>
                  <span>LEDs</span>
                </div>
                <div>
                  <Orbit size={16} />
                  <strong>{displayMm(coreDiameter)}</strong>
                  <span>
                    mm diameter <b>· {inches(coreDiameter)} in</b>
                  </span>
                </div>
                <div>
                  <Maximize2 size={15} />
                  <strong>{stats.average.toFixed(1)}</strong>
                  <span>
                    mm avg. spacing <b>· {inches(stats.average)} in</b>
                  </span>
                </div>
                <div>
                  <Route size={16} />
                  <strong>{stringMeters.toFixed(1)}</strong>
                  <span>
                    m string <b>· {feet(stringMeters)} ft</b>
                  </span>
                </div>
              </>
            )}
          </div>
          <section className="effects-library">
            <div className="library-header">
              {layerPicker("WLED library layer")}
              <div className="library-tabs">
                <button
                  className={library === "effects" ? "active" : ""}
                  onClick={() => setLibrary("effects")}
                >
                  <Sparkles size={16} /> WLED effects
                </button>
                <button
                  className={library === "presets" ? "active" : ""}
                  onClick={() => setLibrary("presets")}
                >
                  <Layers3 size={16} /> Presets
                </button>
              </div>
              <div className="library-actions">
                <button
                  className="browse"
                  aria-label="Browse all 216 effects"
                  onClick={() => setBrowse(true)}
                >
                  <Search size={15} /> All {EFFECTS.length}
                </button>
                <button
                  className="import"
                  aria-label="Import WLED presets"
                  title="Import WLED presets"
                  onClick={() => fileInput.current?.click()}
                >
                  <ArrowUpFromLine size={15} />
                  <span>Import</span>
                </button>
                <button
                  onClick={() => {
                    setPresetName(effect.name + " " + layer);
                    setModal("save");
                  }}
                >
                  <Plus size={15} /> Save preset
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void importFile(f, "presets");
                    e.target.value = "";
                  }}
                />
                {[-1, 1].map((d) => (
                  <button
                    key={d}
                    className="arrow"
                    aria-label={d < 0 ? "Scroll left" : "Scroll right"}
                    onClick={() =>
                      rail.current?.scrollBy({
                        left: d * rail.current.clientWidth * 0.8,
                        behavior: "smooth",
                      })
                    }
                  >
                    {d < 0 ? (
                      <ChevronLeft size={15} />
                    ) : (
                      <ChevronRight size={15} />
                    )}
                  </button>
                ))}
              </div>
            </div>
            {library === "effects" ? (
              <div className="effect-cards" key="effects" ref={rail}>
                {featured
                  .map((id) => byId.get(id)!)
                  .map((e) => (
                    <button
                      key={e.id}
                      aria-pressed={settings.fx === e.id}
                      className={
                        "effect-card " +
                        (settings.fx === e.id ? "selected" : "")
                      }
                      onClick={() => chooseEffect(e.id)}
                    >
                      <EffectArt id={e.id} />
                      <span>{e.name}</span>
                      {settings.fx === e.id && (
                        <i className="selected-check">
                          <Check size={12} />
                        </i>
                      )}
                    </button>
                  ))}
              </div>
            ) : (
              <div className="preset-cards" key="presets" ref={rail}>
                {allPresets.map((p, i) => (
                  <div
                    key={p.id}
                    className={`preset-card ${activePreset === p.id ? "selected" : ""}`}
                  >
                    <button
                      className="preset-main"
                      onClick={() => {
                        setSettings(structuredClone(p.settings));
                        setWire(false);
                        setInspect(false);
                        setActivePreset(p.id);
                        if (
                          tab !== "shell" &&
                          tab !== "lattice" &&
                          !(botanical && tab === "geometry")
                        )
                          setTab("effects");
                      }}
                    >
                      <span
                        className="preset-orb"
                        style={{
                          background: `radial-gradient(circle at 35% 30%, ${hex(p.settings.colors[0])},#191822 75%)`,
                        }}
                      />
                      <span>
                        <strong>{p.name}</strong>
                        <small>
                          {EFFECTS.find((e) => e.id === p.settings.fx)?.name} ·{" "}
                          {i < STARTER_PRESETS.length ? "Starter" : "Saved"}
                        </small>
                      </span>
                      {activePreset === p.id ? (
                        <Check size={15} />
                      ) : (
                        <ChevronRight size={15} />
                      )}
                    </button>
                    {i >= STARTER_PRESETS.length && (
                      <button
                        className="delete-preset"
                        aria-label={`Delete ${p.name}`}
                        onClick={() =>
                          setSaved((prev) => prev.filter((s) => s.id !== p.id))
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>{" "}
        </main>
      </div>
      {browse && (
        <EffectBrowser
          layer={layerName}
          current={effect.id}
          close={() => setBrowse(false)}
          choose={chooseEffect}
        />
      )}
      {message && (
        <div className="toast" role="status">
          <span>{message}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setMessage("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close dialog"
              onClick={() => setModal(null)}
            >
              <X size={19} />
            </button>
            {typeof modal === "object" ? (
              <ProjectPreview
                {...modal}
                backup={exportProject}
                cancel={() => setModal(null)}
                apply={() => {
                  applyProject(modal.project);
                  setModal(null);
                  setMessage("Project settings loaded from " + modal.filename);
                }}
              />
            ) : modal === "save" ? (
              <>
                <span className="modal-symbol">
                  <Layers3 size={25} />
                </span>
                <h2 id="modal-title">Save preset</h2>
                <p>
                  Save your effect, colors, and brightness as a reusable preset.
                  Sphere geometry stays separate.
                </p>
                <label className="modal-label" htmlFor="preset-name">
                  Preset name
                </label>
                <input
                  id="preset-name"
                  autoFocus
                  maxLength={40}
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") savePreset();
                  }}
                />
                <button
                  className="primary-button"
                  disabled={!presetName.trim()}
                  onClick={savePreset}
                >
                  <Plus size={16} /> Save preset
                </button>
              </>
            ) : modal === "export" ? (
              <>
                <span className="modal-symbol">
                  <ArrowUpRight size={25} />
                </span>
                <h2 id="modal-title">Export project</h2>
                <button
                  className="export-option project-option"
                  onClick={exportProject}
                >
                  <FileJson size={23} />
                  <span>
                    <strong>Project settings</strong>
                    <small>
                      Share an editable JSON file with all three layers, wiring
                      and effects. Open it with Import.
                    </small>
                  </span>
                  <ArrowDownToLine size={17} />
                </button>
                {[sphereLight, shellLight, middleLight].some(
                  (l) => l.settings.fx === 53,
                ) && (
                  <p className="hint">
                    Image effects save the filename only. Share the image
                    separately.
                  </p>
                )}
                <button className="export-option" onClick={exportLayout}>
                  <Box size={23} />
                  <span>
                    <strong>Sphere layout</strong>
                    <small>
                      All three layers, effects, pixel positions and wiring
                    </small>
                  </span>
                  <ArrowDownToLine size={17} />
                </button>
                <h3>WLED presets</h3>
                {layerPicker("Export layer")}
                <button
                  className="export-option"
                  disabled={!selectedCount}
                  onClick={() => {
                    download(
                      layer + "-preset.json",
                      JSON.stringify(
                        {
                          "1": toWledPreset(
                            layerName + " prototype",
                            settings,
                            selectedCount,
                          ),
                        },
                        null,
                        2,
                      ),
                    );
                    setMessage("Current WLED preset exported.");
                  }}
                >
                  <Sparkles size={23} />
                  <span>
                    <strong>{layerName} WLED preset</strong>
                    <small>
                      {selectedCount
                        ? effect.name + " · " + selectedCount + " pixels"
                        : isMiddle && middleFinish.pixels
                          ? "Increase the shell gap to fit pixels"
                          : "Enable " + layer + " pixels to export"}
                    </small>
                  </span>
                  <ArrowDownToLine size={17} />
                </button>
                <button
                  className="export-option"
                  disabled={!selectedCount}
                  onClick={exportPresets}
                >
                  <Layers3 size={23} />
                  <span>
                    <strong>All WLED presets</strong>
                    <small>
                      Starter looks and saved presets in presets.json format
                    </small>
                  </span>
                  <ArrowDownToLine size={17} />
                </button>
                <p className="hint">
                  Back up existing presets before importing a full presets.json
                  on a device. The sphere layout is a design file, separate from
                  WLED ledmap files.
                </p>
              </>
            ) : (
              <>
                <span className="modal-symbol">
                  <Orbit size={25} />
                </span>
                <h2 id="modal-title">Fibonacci sphere simulator</h2>
                <p>
                  Each LED sits at a golden-angle step (137.508°) on an
                  equal-area Fibonacci sphere. Measurements use 25.4 millimeters
                  per inch. Spacing is measured between nearest LED centers.
                </p>
                <p>
                  The shell approximates opaque matte filament printed along the
                  Y axis. Inspect surface shows layer height and lens detail.
                  Reflections are illustrative and exclude light transmission
                  through the walls.
                </p>
                <h3>Botanical sphere</h3>
                <p>
                  Choose Botanical to wrap a smaller LED globe in a diffuser
                  with overlapping petals. Shape arranges the petals, Sculpt
                  changes their profiles and Finish textures the surface. Lights
                  controls the inner globe. Toggle the sphere surface off to see
                  the LEDs. The preview approximates scattering and shading. It
                  does not verify printability or collisions.
                </p>
                <h3>Lights</h3>
                <p>
                  Use Lights above the preview to hide LEDs, cables, ties and
                  glow on every layer. The design and lighting settings stay
                  intact. Wiring mode temporarily shows the hardware.
                </p>
                <h3>Outer shell</h3>
                <p>
                  Use Lattice to set the openings, Form to shape the envelope
                  and Pixels to mount lights. Wiring → Shell models black
                  three-conductor cable between zip ties. Pink dashes indicate a
                  short lead. Each bullet has its own address on the shell
                  chain. The frame hides during inner wiring and surface
                  inspection. Translucency, ties and light spill are visual
                  approximations. Check rigidity, clearances and routing on a
                  physical sample.
                </p>
                <h3>Inner lattice</h3>
                <p>
                  The middle lattice has independent patterns, shape, rotation,
                  lighting and wiring. Base diameter includes the ribs before
                  shaping. Follow shell adds the outer profile. The frame fits
                  the nominal gap and skips mounts without radial space for the
                  bullet. Open Bridges to flare the ends of each connection,
                  tune the waist and carve openings. Rib blend length curves
                  both frames into the bridge. Detail shows one bridge with the
                  outer shell end at the top. Check clearances between the
                  frames, wires and ties separately.
                </p>
                <h3>Continuous BTF string</h3>
                <p>
                  Short jumps rearranges the wiring order to reduce long
                  connections. Layouts need at least {lengths(MIN_SPACING)}{" "}
                  between centers and at most {lengths(MAX_JUMP)} per jump.
                  Loose wire is the free lead left over after a straight line
                  between bead ends. Loops illustrate the length. Check bends,
                  clearance, power and fit separately.
                </p>
                <h3>WLED 16.0.1</h3>
                <p>
                  All 216 built-in effects are listed by firmware ID. The
                  simulator runs 214 in WebAssembly using the WLED engine
                  adapted by MeowScript. Image and Scrolling Text use browser
                  rendering with still images and local fonts.
                </p>
                <p>
                  Strip effects follow wiring order. Matrix effects wrap a
                  virtual grid onto the sphere. Audio is simulated. Copy Segment
                  uses a virtual source. Ten palettes use substitutes in preview
                  and retain their original IDs in exports.
                </p>
                <p>
                  Each layer runs its own effect and brightness. WLED presets
                  fit the selected layer as one RGB segment. A physical matrix,
                  image file or source segment must be configured separately on
                  a controller.
                </p>
                <div className="about-links">
                  <a
                    href="https://kno.wled.ge/features/effects/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    WLED effects <ArrowUpRight size={13} />
                  </a>
                  <a
                    href="https://github.com/wled/WLED/tree/v16.0.1"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Source · EUPL 1.2 <ArrowUpRight size={13} />
                  </a>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
