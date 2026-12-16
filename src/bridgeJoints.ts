import {
  BufferGeometry,
  Float32BufferAttribute,
  MathUtils,
  Vector3,
} from "three";
import type { Bridge, BridgeSettings } from "./bridges.ts";
import type { Lattice, Mount } from "./lattice.ts";

// A rib grows toward its bridge for a short distance on either side of the
// landing. Its opposite face and the original pixel and wire data stay put.
// Work from the unmodified lattice every time so edits can't accumulate.
export function grownRibs(
  frame: Lattice,
  mounts: Mount[],
  bridges: Bridge[],
  s: BridgeSettings,
  shell: boolean,
) {
  const geometry = new BufferGeometry();
  const position = new Float32BufferAttribute(frame.vertices, 3);
  geometry.setAttribute("position", position);
  geometry.setIndex(frame.indices);
  const p = new Vector3(),
    delta = new Vector3(),
    shift = new Vector3();
  const roots = bridges.flatMap((b) => {
    const center = shell ? b.outer : b.inner;
    const reach = Math.min(b.length * 0.27, s.blend);
    return (shell ? b.shellRoots : b.roots).map((point) => {
      const up = point
        .clone()
        .normalize()
        .multiplyScalar(shell ? -1 : 1);
      const inward = center.clone().sub(point).projectOnPlane(up).normalize();
      const travel = Math.min(b.length * 0.08, reach * 0.46, s.joint * 0.84);
      const direction = up
        .clone()
        .addScaledVector(inward, 0.39)
        .multiplyScalar(travel);
      const nearby = shell
        ? []
        : mounts.filter(
            (m) => m.base.distanceToSquared(point) < (reach + 15) ** 2,
          );
      return { point, up, direction, reach, nearby };
    });
  });
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    let strongest = 0;
    for (const { point, up, direction, reach, nearby } of roots) {
      const distance = p.distanceToSquared(point);
      if (distance >= reach * reach) continue;
      const height = delta.subVectors(p, point).dot(up);
      const facing = MathUtils.smoothstep(height, -5.5, 0);
      const w = (1 - distance / (reach * reach)) ** 3 * facing;
      if (w <= strongest) continue;
      let free = 1;
      for (const m of nearby)
        free = Math.min(
          free,
          MathUtils.smoothstep(p.distanceTo(m.base), 7, 13),
        );
      if (w * free <= strongest) continue;
      strongest = w * free;
      shift.copy(direction).multiplyScalar(strongest);
    }
    if (strongest) {
      p.add(shift);
      position.setXYZ(i, p.x, p.y, p.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Average the two surfaces' area normals together locally. Only the
// contact zones share normals, so the lattice holes keep their definition.
export function blendJunctions(
  frame: BufferGeometry,
  walls: BufferGeometry[],
  bridges: Bridge[],
  s: BridgeSettings,
  shell: boolean,
) {
  if (!s.blend) return;
  const spacing = Math.min(5.5, s.joint * 0.46, s.blend * 0.32);
  const reach = Math.min(s.blend, 2 * s.joint);
  const anchors = bridges.map((b) => (shell ? b.shellRoots : b.roots));
  const key = (x: number, y: number, z: number) => x + 8192 * (y + 8192 * z);
  const grid = new Map<number, Vector3>();
  const p = new Vector3(),
    normal = new Vector3(),
    sum = new Vector3();
  function sample(add: boolean) {
    const x = p.x / spacing,
      y = p.y / spacing,
      z = p.z / spacing;
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z);
    sum.set(0, 0, 0);
    for (let u = ix; u <= ix + 1; u++)
      for (let v = iy; v <= iy + 1; v++)
        for (let w = iz; w <= iz + 1; w++) {
          const k = key(u, v, w),
            weight =
              (1 - Math.abs(u - x)) *
              (1 - Math.abs(v - y)) *
              (1 - Math.abs(w - z));
          const value = grid.get(k);
          if (add) {
            if (value) value.addScaledVector(normal, weight);
            else grid.set(k, normal.clone().multiplyScalar(weight));
          } else if (value) sum.addScaledVector(value, weight);
        }
  }
  const b = new Vector3(),
    c = new Vector3();
  const all = anchors.flat();
  const groups = [frame, ...walls].map((geometry, id) => {
    const pos = geometry.getAttribute("position"),
      n = geometry.getAttribute("normal"),
      index = geometry.getIndex()!.array;
    const influence = new Float32Array(pos.count);
    const roots = id === 0 ? all : anchors[id - 1];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      let d = reach ** 2;
      for (const point of roots) d = Math.min(d, p.distanceToSquared(point));
      influence[i] =
        1 - MathUtils.smoothstep(Math.sqrt(d), reach * 0.42, reach);
    }
    for (let i = 0; i < index.length; i += 3) {
      const ia = index[i],
        ib = index[i + 1],
        ic = index[i + 2];
      if (!(influence[ia] || influence[ib] || influence[ic])) continue;
      p.fromBufferAttribute(pos, ia);
      b.fromBufferAttribute(pos, ib).sub(p);
      c.fromBufferAttribute(pos, ic).sub(p);
      normal.crossVectors(b, c);
      p.addScaledVector(b, 1 / 3).addScaledVector(c, 1 / 3);
      sample(true);
    }
    return { pos, n, influence };
  });
  for (const { pos, n, influence } of groups)
    for (let i = 0; i < pos.count; i++) {
      if (!influence[i]) continue;
      p.fromBufferAttribute(pos, i);
      normal.fromBufferAttribute(n, i);
      sample(false);
      if (sum.lengthSq() > 0.001) {
        sum.normalize();
        const w =
          influence[i] * MathUtils.smoothstep(normal.dot(sum), -0.5, 0.4);
        normal.lerp(sum, w).normalize();
        n.setXYZ(i, normal.x, normal.y, normal.z);
      }
    }
}
