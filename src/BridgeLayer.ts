import { grownRibs, blendJunctions } from "./bridgeJoints";
import * as THREE from "three";
import {
  mouthRadius,
  footRatio,
  type BridgePreview,
  type Bridge,
  type BridgeSettings,
} from "./bridges";
import { bridgeMesh, bridgeTemplate } from "./bridgeMesh";
import type { outerShell } from "./OuterShell";
import type { Finish, Mount, Lattice } from "./lattice";

type Spill = ReturnType<typeof outerShell>["spill"];

// Crop and feather a piece of the actual inner lattice in the zoomed view.
function latticePatch(
  lattice: THREE.BufferGeometry,
  center: THREE.Vector3,
  radius: number,
) {
  const v = new THREE.Vector3(),
    indices: number[] = [],
    positions: number[] = [],
    normals: number[] = [],
    color: number[] = [];
  const ids = new Map<number, number>();
  const vertices = lattice.getAttribute("position").array,
    triangles = lattice.getIndex()!.array;
  const include = (id: number) => {
    const existing = ids.get(id);
    if (existing !== undefined) return existing;
    v.fromArray(vertices, 3 * id);
    const n = positions.length / 3;
    positions.push(v.x, v.y, v.z);
    const norm = lattice.getAttribute("normal");
    normals.push(norm.getX(id), norm.getY(id), norm.getZ(id));
    color.push(
      1,
      1,
      1,
      1 -
        THREE.MathUtils.smoothstep(v.distanceTo(center), radius * 0.64, radius),
    );
    ids.set(id, n);
    return n;
  };
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2];
    if (
      v.fromArray(vertices, a * 3).distanceToSquared(center) >
        radius * radius &&
      v.fromArray(vertices, b * 3).distanceToSquared(center) >
        radius * radius &&
      v.fromArray(vertices, c * 3).distanceToSquared(center) > radius * radius
    )
      continue;
    indices.push(include(a), include(b), include(c));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(indices);
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

// Match the lighting and opacity at each end to the rib that it joins.
function bridgePlastic() {
  const material = new THREE.MeshStandardMaterial({
    color: "#dcdce4",
    roughness: 0.35,
    emissive: 0xffffff,
  });
  const innerLight = { value: null as THREE.Texture | null },
    outerLight = { value: null as THREE.Texture | null };
  const strengths = { value: new THREE.Vector2() },
    opacity = { value: new THREE.Vector2() };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      innerLight,
      outerLight,
      strengths,
      jointOpacity: opacity,
    });
    shader.vertexShader =
      `
      attribute vec2 spillUV,outerUV;
      attribute float shellMix;
      uniform sampler2D innerLight,outerLight;
      uniform vec2 strengths,jointOpacity;
      varying vec4 jointLight;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      vec3 a=texture2D(innerLight,vec2(spillUV.x,.5)).rgb*spillUV.y*strengths.x;
      vec3 b=texture2D(outerLight,vec2(outerUV.x,.5)).rgb*outerUV.y*strengths.y;
      jointLight=mix(vec4(a,jointOpacity.x),vec4(b,jointOpacity.y),shellMix);
    `,
      );
    shader.fragmentShader =
      "varying vec4 jointLight;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      totalEmissiveRadiance*=jointLight.rgb;
      diffuseColor.a*=jointLight.a;
    `,
      );
  };
  function update(inner: Spill, outer: Spill) {
    innerLight.value = inner.texture;
    outerLight.value = outer.texture;
    strengths.value.set(
      inner.plastic.emissiveIntensity,
      outer.plastic.emissiveIntensity,
    );
    opacity.value.set(inner.plastic.opacity, outer.plastic.opacity);
    const transparent = inner.plastic.transparent || outer.plastic.transparent;
    if (material.transparent !== transparent) {
      material.transparent = transparent;
      material.depthWrite = !transparent;
      material.needsUpdate = true;
    }
  }
  return { material, update };
}

export function bridgeLayer() {
  const group = new THREE.Group();
  const detail = new THREE.Group();
  const plastic = new THREE.MeshStandardMaterial({ roughness: 0.35 });
  const patchPlastic = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    color: "#dcdce4",
    roughness: 0.42,
    alphaTest: 0.01,
  });
  const webMeshes: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >[] = [];
  const finishBlend = bridgePlastic();
  let mapped: Spill | undefined, shellMapped: Spill | undefined;
  const foot = new THREE.SphereGeometry(1, 16, 10);
  const walls: THREE.BufferGeometry[] = [];
  const joints: {
    outerView?: THREE.BufferGeometry;
    middleView?: THREE.BufferGeometry;
  } = {};
  function clear() {
    joints.outerView = joints.middleView = undefined;
    group.clear();
    detail.clear();
    for (const wall of walls) wall.dispose();
    walls.length = 0;
    webMeshes.length = 0;
    mapped = shellMapped = undefined;
  }
  return {
    group,
    detail,
    joints,
    rebuild(
      bridges: Bridge[],
      settings: BridgeSettings,
      mounts: Mount[],
      lattice: Lattice,
      shell: Lattice,
      outerMounts: Mount[],
    ) {
      clear();
      if (!bridges.length) return;
      const { diameter } = settings;
      const template =
        settings.pattern === "Rod" ? null : bridgeTemplate(settings);
      for (const bridge of bridges) {
        const { inner, control, outer } = bridge;
        const wall = template
          ? bridgeMesh(bridge, settings, template, mounts)
          : new THREE.TubeGeometry(
              new THREE.QuadraticBezierCurve3(inner, control, outer),
              24,
              diameter / 2,
              12,
              false,
            );
        walls.push(wall);
        const link = new THREE.Group();
        const web = new THREE.Mesh(wall, plastic);
        if (template) webMeshes.push(web);
        link.add(web);
        if (!template)
          for (const end of [inner, outer]) {
            const pad = new THREE.Mesh(foot, plastic);
            pad.scale.setScalar(diameter * footRatio);
            pad.position.copy(end);
            link.add(pad);
          }
        group.add(link);
      }
      // Share the first contact's actual geometry with the inspection view.
      const sample = group.children[0].clone();
      const { inner, outer } = bridges[0];
      if (template) {
        joints.outerView = grownRibs(
          shell,
          outerMounts,
          bridges,
          settings,
          true,
        );
        joints.middleView = grownRibs(
          lattice,
          mounts,
          bridges,
          settings,
          false,
        );
        blendJunctions(joints.outerView, walls, bridges, settings, true);
        blendJunctions(joints.middleView, walls, bridges, settings, false);
        walls.push(joints.outerView, joints.middleView);
        for (const outside of [false, true]) {
          const radius = mouthRadius(settings, bridges[0].length, outside);
          const patch = latticePatch(
            outside ? joints.outerView : joints.middleView,
            outside ? outer : inner,
            Math.min(bridges[0].length * 0.72, radius * 1.55 + 30),
          );
          walls.push(patch);
          sample.add(new THREE.Mesh(patch, patchPlastic));
        }
      }
      sample.quaternion.setFromUnitVectors(
        outer.clone().sub(inner).normalize(),
        new THREE.Vector3(0, 1, 0),
      );
      const bounds = new THREE.Box3().setFromObject(sample, true);
      sample.position.copy(bounds.getCenter(new THREE.Vector3())).negate();
      const size = bounds.getSize(new THREE.Vector3());
      detail.scale.setScalar(2 / Math.max(size.x, size.y, size.z));
      detail.add(sample);
    },
    update(
      finish: Finish,
      preview: BridgePreview,
      inner?: Spill,
      outer?: Spill,
    ) {
      const blended = !preview && inner && outer;
      if (blended) {
        if (inner !== mapped || outer !== shellMapped) {
          for (const mesh of webMeshes) {
            inner.bindGeometry(mesh.geometry);
            outer.bindGeometry(mesh.geometry, "outerUV");
          }
          mapped = inner;
          shellMapped = outer;
        }
        finishBlend.update(inner, outer);
      }
      for (const mesh of webMeshes)
        mesh.material = blended ? finishBlend.material : plastic;
      const translucent = !preview && finish.plastic === "translucent";
      if (plastic.transparent !== translucent) {
        plastic.transparent = translucent;
        plastic.depthWrite = !translucent;
        plastic.needsUpdate = true;
      }
      plastic.opacity = translucent ? finish.opacity / 100 : 1;
      plastic.color.set(preview === "highlight" ? "#ffc36d" : "#dcdce4");
      plastic.emissive.set(preview === "highlight" ? "#a9450b" : "#000000");
    },
    dispose() {
      clear();
      finishBlend.material.dispose();
      patchPlastic.dispose();
      foot.dispose();
      plastic.dispose();
    },
  };
}
