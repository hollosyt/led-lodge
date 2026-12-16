import * as THREE from "three";
import { halos, lensGeometry, lensMaterial } from "./lighting";
import {
  bullet,
  type Finish,
  type Lattice,
  type Mount,
  type ShellShape,
} from "./lattice";
import type { ShellChain, ShellLead } from "./shellWiring";
import { shellCables } from "./ShellCables";

// Assign each vertex the nearest emitter in spill range. Fetch its color in
// the vertex shader so a triangle blends lights without blending pixel IDs.
function lightMap(mounts: Mount[]) {
  const width = Math.max(mounts.length, 1);
  const data = new Uint8Array(width * 4);
  const texture = new THREE.DataTexture(data, width, 1);

  const bins = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => x + 256 * (y + 256 * z);
  const cell = (x: number) => Math.floor(x / 48);
  mounts.forEach(({ base }, i) => {
    for (let x = cell(base.x) - 1; x <= cell(base.x) + 1; x++)
      for (let y = cell(base.y) - 1; y <= cell(base.y) + 1; y++)
        for (let z = cell(base.z) - 1; z <= cell(base.z) + 1; z++) {
          const k = key(x, y, z);
          if (!bins.has(k)) bins.set(k, []);
          bins.get(k)!.push(i);
        }
  });
  function bindGeometry(geometry: THREE.BufferGeometry, attribute = "spillUV") {
    const positions = geometry.getAttribute("position");
    const uv = new Float32Array(positions.count * 2);
    const v = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i);
      const nearby = bins.get(key(cell(v.x), cell(v.y), cell(v.z)));
      if (!nearby) continue;
      let nearest = 0,
        d2 = 48 * 48;
      for (const j of nearby) {
        const dist = v.distanceToSquared(mounts[j].base);
        if (dist < d2) {
          nearest = j;
          d2 = dist;
        }
      }
      uv[2 * i] = (nearest + 0.5) / width;
      uv[2 * i + 1] = Math.max(0, Math.exp(-d2 / 640) - 0.028);
    }
    geometry.setAttribute(attribute, new THREE.BufferAttribute(uv, 2));
  }
  const plastic = new THREE.MeshStandardMaterial({
    color: "#dcdce4",
    roughness: 0.45,
    emissive: 0xffffff,
  });
  plastic.onBeforeCompile = (shader) => {
    shader.uniforms.pixelLight = { value: texture };
    shader.vertexShader =
      "uniform sampler2D pixelLight; attribute vec2 spillUV; varying vec3 spill;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        spill=texture2D(pixelLight,vec2(spillUV.x,.5)).rgb*spillUV.y;
      `,
      );
    shader.fragmentShader =
      "varying vec3 spill;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance*=spill;",
      );
  };
  return {
    texture,
    plastic,
    bindGeometry,
    set(i: number, c: THREE.Color) {
      data[i * 4] = c.r * 255;
      data[i * 4 + 1] = c.g * 255;
      data[i * 4 + 2] = c.b * 255;
    },
  };
}

export function outerShell(
  lattice: Lattice,
  shape: ShellShape,
  mounts: Mount[],
  chain: ShellChain,
  leads: ShellLead[],
) {
  const group = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(lattice.vertices, 3),
  );
  geometry.setIndex(lattice.indices);
  geometry.computeVertexNormals();
  const spill = lightMap(mounts);
  spill.bindGeometry(geometry);
  const plastic = spill.plastic;
  const frame = new THREE.Mesh(geometry, plastic);
  group.add(frame);
  const count = mounts.length;
  const pixel = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(g, m, count);
    if (count) group.add(mesh);
    return mesh;
  };
  const radius = bullet.diameter / 2;
  const barrel = pixel(
    new THREE.LatheGeometry(
      [
        [0, -1],
        [radius, -1],
        [radius, 8],
        [radius + 0.8, 9],
        [radius + 0.8, 11],
        [radius, 11.5],
        [radius, bullet.barrel],
        [0, bullet.barrel],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      20,
    ),
    new THREE.MeshStandardMaterial({ color: "#788099", roughness: 0.36 }),
  );
  const lens = pixel(lensGeometry(radius - 0.65, bullet.lens), lensMaterial());
  const ties = pixel(
    new THREE.TorusGeometry(1, 0.105, 6, 24),
    new THREE.MeshStandardMaterial({ color: "#26273a", roughness: 0.68 }),
  );
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const basis = new THREE.Matrix4();
  const cable = shellCables(chain, leads, shape);
  if (leads.length) group.add(cable.group);
  const tips = mounts.map(({ base, tangent }, i) => {
    const axis = base.clone().normalize();
    const across = new THREE.Vector3().crossVectors(axis, tangent).normalize();
    dummy.quaternion.setFromRotationMatrix(
      basis.makeBasis(across, axis, across.clone().cross(axis)),
    );
    dummy.position.copy(base);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    barrel.setMatrixAt(i, dummy.matrix);
    dummy.position.addScaledVector(axis, bullet.barrel);
    dummy.updateMatrix();
    lens.setMatrixAt(i, dummy.matrix);
    lens.setColorAt(i, color);
    dummy.position.copy(base).addScaledVector(axis, (6 - shape.depth) / 2);
    dummy.scale.set(Math.max(7.4, shape.width * 0.63), shape.depth / 2 + 4, 10);
    dummy.updateMatrix();
    ties.setMatrixAt(i, dummy.matrix);
    return base.clone().addScaledVector(axis, bullet.barrel + bullet.lens);
  });
  const glow = halos(tips, 47);
  glow.mesh.renderOrder = 1;
  if (count) group.add(glow.mesh);
  const colors = new Float32Array(3 * count);
  return {
    group,
    setJointGeometry(joined?: THREE.BufferGeometry) {
      const next = joined ?? geometry;
      if (frame.geometry === next) return;
      if (!next.hasAttribute("spillUV")) spill.bindGeometry(next);
      frame.geometry = next;
    },
    colors,
    spill,
    chain,
    lens,
    barrel,
    update(
      f: Finish,
      inspectWire: boolean,
      ghostOpacity?: number,
      lights = true,
      plain = false,
    ) {
      for (const part of [barrel, lens, glow.mesh, cable.group])
        part.visible = lights && !ghostOpacity;
      ties.visible = lights && !ghostOpacity && f.ties;

      const frosted = !plain && (!!ghostOpacity || f.plastic === "translucent");
      if (plastic.transparent !== frosted) {
        plastic.transparent = frosted;
        plastic.depthWrite = !frosted;
        plastic.needsUpdate = true;
      }
      plastic.opacity = ghostOpacity ?? (frosted ? f.opacity / 100 : 1);
      plastic.emissiveIntensity = frosted ? 2.4 : 0.85;
      plastic.roughness = frosted ? 0.23 : 0.45;
      if (ghostOpacity || !lights) {
        plastic.emissiveIntensity = 0;
        return;
      }
      cable.update(f.wires, inspectWire, f.ties);
      for (let i = 0; i < count; i++) {
        const w = chain.address[i] * 3;
        color.setRGB(colors[w], colors[w + 1], colors[w + 2]);
        glow.tint.setXYZ(i, color.r, color.g, color.b);
        color.convertSRGBToLinear();
        lens.setColorAt(i, color);
        spill.set(i, color);
      }
      if (lens.instanceColor) lens.instanceColor.needsUpdate = true;
      glow.tint.needsUpdate = true;
      spill.texture.needsUpdate = true;
    },
    dispose() {
      frame.geometry = geometry;
      for (const mesh of [frame, barrel, lens, ties, glow.mesh]) {
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      cable.dispose();
      spill.texture.dispose();
      group.removeFromParent();
    },
  };
}
