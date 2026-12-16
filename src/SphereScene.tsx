import { bridgeLayer } from "./BridgeLayer";
import type { Bridge, BridgeSettings, BridgePreview } from "./bridges";
import { botanicalLayer } from "./BotanicalLayer";
import type { Botanical } from "./botanical";
import type { FrameView } from "./useFrame";
import { STRING, sockets, slackLoop } from "./hardware";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { printedShell, socketSpill, type Filament } from "./PrintedShell";
import { halos, lensGeometry, lensMaterial } from "./lighting";
import type { EffectSettings, Point } from "./core";
import { outerShell } from "./OuterShell";
import { bullet } from "./lattice";
import { EffectPlayer } from "./effects";
import wasmUrl from "./firmware/effects.wasm?url&inline";
const wasm = fetch(wasmUrl)
  .then((r) => r.arrayBuffer())
  .then((bytes) => WebAssembly.compile(bytes));
const frameKeys = ["outerView", "middleView"] as const;
type FrameKey = (typeof frameKeys)[number];
type FrameState = {
  mesh?: ReturnType<typeof outerShell>;
  player?: EffectPlayer;
  failed?: EffectSettings;
};
export type SceneProps = {
  bridges: Bridge[];
  bridgeSettings: BridgeSettings;
  previewBridges: BridgePreview;
  outerView: FrameView;
  middleView: FrameView;
  solo: "shell" | "lattice" | "sphere" | null;
  botanical: Botanical | null;
  coreDiameter: number;
  points: Point[];
  image?: HTMLImageElement;
  order: number[];
  diameter: number;
  ledSize: number;
  protrusion: number;
  settings: EffectSettings;
  playing: boolean;
  rotate: boolean;
  wire: boolean;
  showSlack: boolean;
  links: { centers: number; slack: number }[];
  shell: boolean;
  filament: Filament;
  layerHeight: number;
  inspect: boolean;
  grid: boolean;
  lights: boolean;
  home: number;
  onError: (message: string) => void;
};
export default function SphereScene(props: SceneProps) {
  const host = useRef<HTMLDivElement>(null),
    latest = useRef(props);
  latest.current = props;
  const [hover, setHover] = useState<{
    frame?: FrameKey;
    index: number;
    wire: number;
    x: number;
    y: number;
  } | null>(null);
  const frameLink = hover?.frame
    ? props[hover.frame].frame.leads[hover.wire]
    : undefined;
  const link =
    hover && !hover.frame && props.wire ? props.links[hover.wire] : null;
  const sceneRef = useRef<{
    rebuild: () => void;
    rebuildFrame: (key: FrameKey) => void;
    rebuildBridges: () => void;
    home: () => void;
  } | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const container = host.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      latest.current.onError(
        "WebGL is unavailable. Enable browser hardware acceleration to view the sphere.",
      );
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0, 0);
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2("#070912", 0.09);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.012, 80);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.minDistance = 1.09;
    controls.maxDistance = 9;
    controls.autoRotateSpeed = 0.48;
    controls.enablePan = true;
    const home = () => {
      if (latest.current.inspect) {
        const p = latest.current;
        const front = p.points.reduce((a, b) => (b.z > a.z ? b : a));
        const distance =
          1 +
          Math.max(
            0.07,
            (2 * p.protrusion + Math.max(36, 6 * p.ledSize)) / p.diameter,
          );
        camera.position.set(front.x, front.y, front.z).multiplyScalar(distance);
      } else camera.position.set(1.45, 0.72, 3.8);
      controls.target.set(0, 0, 0);
      controls.update();
    };
    home();
    scene.add(new THREE.HemisphereLight("#d8e4ff", "#1c1623", 2.4));
    const key = new THREE.DirectionalLight("#b4c5e9", 3.3);
    key.position.set(-3, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#8a6bc4", 2);
    rim.position.set(3, 0, -3);
    scene.add(rim);
    const grid = new THREE.GridHelper(16, 64, "#454d70", "#333950");
    grid.position.y = -1.21;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.28;
    scene.add(grid);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.02, 1.027, 100),
      new THREE.MeshBasicMaterial({
        color: "#4d5866",
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.205;
    scene.add(ring);
    const print = printedShell();
    const shellMaterial = print.material;
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 192, 128),
      shellMaterial,
    );
    const model = new THREE.Group();
    const group = new THREE.Group();
    scene.add(model);
    const bloom = botanicalLayer();
    model.add(shell, group, bloom.group);
    const connectors = bridgeLayer();
    model.add(connectors.group);
    scene.add(connectors.detail);
    const rebuildBridges = () => {
      const p = latest.current;
      connectors.rebuild(
        p.bridges,
        p.bridgeSettings,
        p.middleView.frame.mounts,
        p.middleView.frame.lattice,
        p.outerView.frame.lattice,
        p.outerView.frame.mounts,
      );
      connectors.group.scale.setScalar(2 / p.diameter);
    };
    const frames: Record<FrameKey, FrameState> = {
      outerView: {},
      middleView: {},
    };
    const rebuildFrame = (key: FrameKey) => {
      const state = frames[key];
      state.mesh?.dispose();
      const p = latest.current;
      const { lattice, shape, mounts, chain, leads } = p[key].frame;
      const mesh = (state.mesh = outerShell(
        lattice,
        shape,
        mounts,
        chain,
        leads,
      ));
      mesh.group.scale.setScalar(2 / p.diameter);
      model.add(mesh.group);
      state.failed = undefined;
    };
    let leds: THREE.InstancedMesh,
      collars: THREE.InstancedMesh,
      wires: THREE.Line,
      endpoints: THREE.Points;
    const objects: THREE.Object3D[] = [];
    let spill: ReturnType<typeof socketSpill>;
    let glow: ReturnType<typeof halos>;
    let colors = new Float32Array(0),
      pointToWire: number[] = [];
    const disposeObject = (o: THREE.Object3D) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      const obj = o as THREE.Mesh;
      obj.geometry?.dispose();
      const materials = Array.isArray(obj.material)
        ? obj.material
        : [obj.material];
      materials.forEach((m) => m?.dispose());
      group.remove(o);
    };
    const rebuild = () => {
      objects.forEach(disposeObject);
      objects.length = 0;
      const p = latest.current,
        count = p.points.length,
        radius = p.ledSize / p.coreDiameter,
        height = (p.protrusion * 2) / p.coreDiameter;
      colors = new Float32Array(count * 3);
      pointToWire = Array(count);
      p.order.forEach((id, i) => (pointToWire[id] = i));
      leds = new THREE.InstancedMesh(
        lensGeometry(radius, height, p.inspect),
        lensMaterial(),
        count,
      );
      collars = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1, 1, 1, p.inspect ? 64 : 16),
        new THREE.MeshStandardMaterial({ color: "#080a0e", roughness: 0.75 }),
        count,
      );
      const dummy = new THREE.Object3D(),
        mounts = sockets(p.points, p.order, p.coreDiameter),
        ratio = STRING.bodyLength / STRING.bodyWidth,
        basis = new THREE.Matrix4(),
        axis = new THREE.Vector3(),
        across = new THREE.Vector3(),
        normal = new THREE.Vector3();
      p.points.forEach((point, i) => {
        normal.set(point.x, point.y, point.z);
        axis.copy(mounts[i].axis);
        dummy.quaternion.setFromRotationMatrix(
          basis.makeBasis(axis, normal, across.crossVectors(axis, normal)),
        );
        dummy.position.copy(normal);
        dummy.scale.set(ratio, 1, 1);
        dummy.updateMatrix();
        leds.setMatrixAt(i, dummy.matrix);
        leds.setColorAt(i, new THREE.Color("#a58cf4"));
        dummy.position.copy(normal).multiplyScalar(1 - 0.08 / p.coreDiameter);
        dummy.scale.set(
          radius * 1.07 * ratio,
          0.35 / p.coreDiameter,
          radius * 1.07,
        );
        dummy.updateMatrix();
        collars.setMatrixAt(i, dummy.matrix);
      });
      const path: THREE.Vector3[] = [];
      const add = (v: Point) =>
        path.push(
          new THREE.Vector3(v.x, v.y, v.z).multiplyScalar(2 / p.coreDiameter),
        );
      p.order.forEach((id, i) => {
        const m = mounts[id];
        if (i && p.showSlack) {
          slackLoop(mounts[p.order[i - 1]].exit, m.entry)
            .slice(1)
            .forEach(add);
        } else add(m.entry);
        add(m.exit);
      });
      const geom = new THREE.BufferGeometry().setFromPoints(path);
      const wireColors = new Float32Array(path.length * 3);
      const c = new THREE.Color();
      for (let i = 0; i < path.length; i++) {
        c.setHSL(0.46 + (i / path.length) * 0.32, 0.6, 0.5);
        wireColors.set([c.r, c.g, c.b], i * 3);
      }
      geom.setAttribute("color", new THREE.BufferAttribute(wireColors, 3));
      wires = new THREE.Line(
        geom,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          vertexColors: true,
          vertexShader: `
          varying vec3 wireColor;
          varying float alpha;
          void main(){
            vec4 mv=modelViewMatrix*vec4(position,1.);
            float facing=dot(normalize(normalMatrix*position),normalize(-mv.xyz));
            alpha=mix(.13,.9,smoothstep(-.1,.3,facing));
            wireColor=color;
            gl_Position=projectionMatrix*mv;
          }`,
          fragmentShader: `
          varying vec3 wireColor;
          varying float alpha;
          void main(){
            gl_FragColor=vec4(wireColor,alpha);
            #include <colorspace_fragment>
          }`,
        }),
      );
      wires.renderOrder = 2;
      const endpointGeom = new THREE.BufferGeometry().setFromPoints([
        path[0].clone().multiplyScalar(1.03),
        path[path.length - 1].clone().multiplyScalar(1.03),
      ]);
      endpointGeom.setAttribute(
        "color",
        new THREE.Float32BufferAttribute([0.23, 0.95, 0.65, 1, 0.27, 0.45], 3),
      );
      endpoints = new THREE.Points(
        endpointGeom,
        new THREE.ShaderMaterial({
          vertexColors: true,
          depthTest: false,
          transparent: true,
          vertexShader: `
          varying vec3 tint;
          void main(){
            tint=color;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            gl_PointSize=${(renderer.getPixelRatio() * 15).toFixed(2)};
          }`,
          fragmentShader: `
          varying vec3 tint;
          void main(){
            float d=length(gl_PointCoord-.5);
            if(d>.5)discard;
            gl_FragColor=vec4(d>.36?vec3(1.):tint,1.);
          }`,
        }),
      );
      endpoints.renderOrder = 3;
      glow = halos(
        p.points.map((v) =>
          new THREE.Vector3(v.x, v.y, v.z).multiplyScalar(1 + height),
        ),
        Math.min(0.28, radius * 6.4),
      );
      spill = socketSpill(leds, radius, height);
      objects.push(leds, collars, wires, endpoints, glow.mesh, spill);
      objects.forEach((o) => group.add(o));
    };
    sceneRef.current = { rebuild, rebuildFrame, rebuildBridges, home };
    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.fov = THREE.MathUtils.radToDeg(
        2 * Math.atan(0.325 / Math.min(1, camera.aspect)),
      );
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    const raycaster = new THREE.Raycaster(),
      pointer = new THREE.Vector2();
    let mouseMoveTime = 0;
    const onMove = (event: PointerEvent) => {
      if (event.buttons || performance.now() - mouseMoveTime < 80) return;
      mouseMoveTime = performance.now();
      const rect = container.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        (-(event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const hit =
        group.visible && leds.visible
          ? raycaster.intersectObject(leds)[0]
          : undefined;
      const shellHit =
        shell.visible && !latest.current.wire
          ? raycaster.intersectObject(shell)[0]
          : bloom.group.visible
            ? raycaster.intersectObject(bloom.liner)[0]
            : undefined;
      let nearest = Math.min(
        hit?.distance ?? Infinity,
        shellHit?.distance ?? Infinity,
      );
      let target: { frame: FrameKey; index: number; wire: number } | undefined;
      for (const key of frameKeys) {
        const mesh = frames[key].mesh;
        if (!mesh?.group.visible || !mesh.lens.visible || !mesh.lens.count)
          continue;
        const pixel = raycaster.intersectObjects([mesh.lens, mesh.barrel])[0];
        if (
          pixel &&
          pixel.instanceId !== undefined &&
          pixel.distance < nearest
        ) {
          nearest = pixel.distance;
          target = {
            frame: key,
            index: pixel.instanceId,
            wire: mesh.chain.address[pixel.instanceId],
          };
        }
      }
      if (target)
        setHover({
          ...target,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      else if (
        hit &&
        hit.instanceId !== undefined &&
        (!shellHit || hit.distance < shellHit.distance)
      )
        setHover({
          index: hit.instanceId,
          wire: pointToWire[hit.instanceId],
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      else setHover(null);
    };
    const onLeave = () => setHover(null);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerleave", onLeave);
    let player: EffectPlayer | undefined, failed: EffectSettings | undefined;
    wasm
      .then((module) => {
        player = new EffectPlayer(module);
        for (const key of frameKeys)
          frames[key].player = new EffectPlayer(module);
      })
      .catch(() => latest.current.onError("Could not load the WLED engine."));
    function clearError() {
      if (!failed && !frames.outerView.failed && !frames.middleView.failed)
        latest.current.onError("");
    }
    let frame = 0,
      last = performance.now(),
      time = 0;
    const color = new THREE.Color();
    const animate = (now: number) => {
      frame = requestAnimationFrame(animate);
      const p = latest.current;
      if (p.playing) time += Math.min(now - last, 100);
      last = now;
      if (player && failed !== p.settings && p.points.length === leds.count) {
        try {
          player.render(time, p.points, p.order, p.settings, colors, p.image);
          if (failed) {
            failed = undefined;
            clearError();
          }
        } catch (error) {
          failed = p.settings;
          console.error(error);
          colors.fill(0);
          p.onError(
            "WLED could not render this effect at this size. Select another effect or reset the layout.",
          );
        }
      }
      for (let i = 0; i < p.points.length; i++) {
        const w = pointToWire[i] * 3;
        color.setRGB(
          colors[w],
          colors[w + 1],
          colors[w + 2],
          THREE.SRGBColorSpace,
        );
        glow.tint.setXYZ(i, colors[w], colors[w + 1], colors[w + 2]);
        leds.setColorAt(i, color);
      }
      glow.tint.needsUpdate = true;
      glow.mesh.material.uniforms.xray.value = p.wire;
      if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
      print.update(p.filament, p.diameter, p.layerHeight);
      spill.visible = p.lights && p.shell && !p.wire && !p.botanical;
      spill.material.uniforms.reflectance.value =
        p.filament === "white" ? 1.6 : 0.21;
      controls.minDistance =
        1 + Math.max(0.065, (2 * p.protrusion) / p.diameter + 0.04);
      const assembly = !p.inspect && !p.wire;
      const bothFrames = p.middleView.visible && p.outerView.visible;
      const preview = !!p.previewBridges && bothFrames;
      const detail =
        preview && p.previewBridges === "detail" && p.bridges.length > 0;
      connectors.group.visible = bothFrames && !detail;
      connectors.detail.visible = detail;
      group.visible = !preview && (!assembly || !p.solo || p.solo === "sphere");
      group.scale.setScalar(p.wire ? 1 : p.coreDiameter / p.diameter);
      bloom.group.visible =
        !!p.botanical && p.shell && group.visible && !p.wire;
      if (bloom.group.visible && p.botanical && p.points.length === leds.count)
        bloom.update(p.botanical, p.points, p.order, colors, p.lights);
      leds.visible = glow.mesh.visible = p.lights && !bloom.group.visible;

      shell.visible = p.shell && group.visible && (!p.botanical || p.wire);
      let extent = p.diameter / 2,
        centerY = 0;
      for (const key of frameKeys) {
        const {
          frame: layout,
          settings,
          visible,
          finish,
          image,
          wire,
        } = p[key];
        const state = frames[key];
        const { mesh, player } = state;
        if (!mesh) continue;
        mesh.setJointGeometry(bothFrames ? connectors.joints[key] : undefined);
        mesh.group.visible = visible && !detail;
        const { chain, mounts, lattice } = layout;
        if (
          player &&
          mesh.chain === chain &&
          mounts.length &&
          state.failed !== settings
        ) {
          try {
            player.render(
              time,
              chain.points,
              chain.order,
              settings,
              mesh.colors,
              image,
            );
            if (state.failed) {
              state.failed = undefined;
              clearError();
            }
          } catch (error) {
            state.failed = settings;
            console.error(error);
            mesh.colors.fill(0);
            p.onError(
              (key === "middleView" ? "Lattice" : "Shell") +
                " effect unavailable at this size. Try another effect.",
            );
          }
        }
        if (visible) {
          mesh.update(
            finish,
            wire,
            preview && p.previewBridges === "highlight"
              ? key === "outerView"
                ? 0.26
                : 0.7
              : undefined,
            p.lights && !preview,
            preview && p.previewBridges === "structure",
          );
          // Frame the outermost visible layer, even when the other is hidden.
          if (key === "outerView" || !p.outerView.visible) {
            centerY = lattice.centerY;
            extent =
              lattice.viewRadius +
              (mounts.length ? bullet.barrel + bullet.lens : 0);
          }
        }
      }
      if (bothFrames)
        connectors.update(
          p.middleView.finish,
          preview ? p.previewBridges : false,
          frames.middleView.mesh?.spill,
          frames.outerView.mesh?.spill,
        );
      model.scale.setScalar(p.diameter / (2 * extent));
      model.position.y = -centerY / extent;
      if (shellMaterial.transparent !== p.wire) {
        shellMaterial.transparent = p.wire;
        shellMaterial.needsUpdate = true;
      }
      shellMaterial.opacity = p.wire ? 0.13 : 1;
      shellMaterial.depthWrite = !p.wire;
      wires.visible = p.wire;
      endpoints.visible = p.wire;
      collars.visible = p.lights && !p.wire && !bloom.group.visible;
      grid.visible = p.grid;
      ring.visible = p.grid;
      controls.autoRotate = p.rotate && p.playing && !p.inspect;
      controls.update();
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      controls.dispose();
      objects.forEach(disposeObject);
      for (const key of frameKeys) frames[key].mesh?.dispose();
      connectors.dispose();
      bloom.dispose();
      shell.geometry.dispose();
      shellMaterial.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
      renderer.dispose();
      container.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, []);
  useEffect(() => {
    sceneRef.current?.rebuild();
    setHover(null);
  }, [
    props.points,
    props.order,
    props.ledSize,
    props.protrusion,
    props.showSlack,
    props.inspect,
    props.coreDiameter,
  ]);
  useEffect(() => {
    sceneRef.current?.rebuildBridges();
  }, [
    props.bridges,
    props.bridgeSettings,
    props.diameter,
    props.outerView.frame.mounts,
  ]);
  useEffect(() => {
    sceneRef.current?.rebuildFrame("outerView");
    setHover(null);
  }, [props.outerView.frame]);
  useEffect(() => {
    sceneRef.current?.rebuildFrame("middleView");
    setHover(null);
  }, [props.middleView.frame]);
  useEffect(() => {
    setHover(null);
  }, [
    props.outerView.visible,
    props.middleView.visible,
    props.previewBridges,
    props.lights,
    props.solo,
    props.wire,
    props.shell,
    props.botanical,
  ]);
  useEffect(() => {
    sceneRef.current?.home();
  }, [props.home, props.inspect]);
  return (
    <div
      className="scene"
      ref={host}
      aria-label="Interactive 3D Fibonacci LED sphere. Drag to orbit, scroll to zoom."
    >
      {hover && (
        <div
          className="led-tooltip"
          style={{
            left: Math.min(
              hover.x + 14,
              (host.current?.clientWidth ?? 500) -
                (link || frameLink ? 230 : 160),
            ),
            top: Math.max(12, hover.y - (link || frameLink ? 96 : 54)),
          }}
        >
          {hover.frame ? (
            <>
              {hover.frame === "middleView" ? "Lattice" : "Shell"} · WS2811 ·
              Bullet {hover.wire}
              <span>
                Mount {hover.index} ·{" "}
                {hover.wire === 0 ? "start" : frameLink ? "WS2811" : "end"}
              </span>
              {frameLink && (
                <>
                  <span>
                    To {frameLink.toLED} · {frameLink.required.toFixed(1)} mm
                    required
                  </span>
                  <span>
                    {frameLink.slack < 0
                      ? "Short"
                      : frameLink.folded
                        ? "Folded slack"
                        : "Slack"}{" "}
                    · {Math.abs(frameLink.slack).toFixed(1)} mm
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              LED {hover.wire}
              <span>Fibonacci point {hover.index}</span>
            </>
          )}
          {link && (
            <>
              <span>
                Jump {link.centers.toFixed(1)} mm ·{" "}
                {(link.centers / 25.4).toFixed(3)} in
              </span>
              <span>
                Spare {link.slack.toFixed(1)} mm ·{" "}
                {(link.slack / 25.4).toFixed(3)} in
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
