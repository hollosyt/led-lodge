import * as THREE from "three";
import type { ShellChain, ShellLead } from "./shellWiring";
import type { ShellShape } from "./lattice";

// A short lead is shown as two tails with the missing section left open.
function takeLength(path: THREE.Vector3[], length: number) {
  const piece = [path[0]];
  for (let j = 1; j < path.length; j++) {
    const a = path[j - 1],
      b = path[j],
      span = a.distanceTo(b);
    if (span >= length) {
      piece.push(a.clone().lerp(b, length / span));
      break;
    }
    piece.push(b);
    length -= span;
  }
  return piece;
}

export function shellCables(
  chain: ShellChain,
  links: ShellLead[],
  shape: ShellShape,
) {
  const group = new THREE.Group();
  const gaps: number[] = [];
  const width = 6;
  // Each centerline sample generates three rings. A truncated lead can
  // gain up to two extra rings at the two ends of a missing section.
  const maxRings = links.reduce(
    (n, l) => n + l.path.length + (l.slack < 0 ? 2 : 0),
    0,
  );
  const vertices = new Float32Array(maxRings * 3 * width * 3);
  const indices = new Uint32Array(maxRings * 3 * width * 6);
  let cursor = 0,
    face = 0;
  const anchors: { p: THREE.Vector3; axis: THREE.Vector3 }[] = [];
  // Sweep three insulated strands together as flat ribbon. Transport the
  // lateral direction through bends so that conductors don't swap sides.
  function ribbon(path: THREE.Vector3[]) {
    const along = new THREE.Vector3(),
      across = new THREE.Vector3(),
      normal = new THREE.Vector3();
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      along
        .subVectors(
          path[Math.min(i + 1, path.length - 1)],
          path[Math.max(i - 1, 0)],
        )
        .normalize();
      if (!i) across.crossVectors(p, along);
      across.addScaledVector(along, -across.dot(along));
      if (across.lengthSq() < 1e-8)
        across.crossVectors(
          along,
          Math.abs(along.y) < 0.9
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(1, 0, 0),
        );
      across.normalize();
      normal.crossVectors(along, across);
      for (let strand = -1; strand <= 1; strand++) {
        const start = cursor / 3;
        for (let k = 0; k < width; k++) {
          const angle = (k * Math.PI * 2) / width;
          const u = strand * 1.8 + 0.92 * Math.cos(angle),
            v = 0.92 * Math.sin(angle);
          vertices[cursor++] = p.x + across.x * u + normal.x * v;
          vertices[cursor++] = p.y + across.y * u + normal.y * v;
          vertices[cursor++] = p.z + across.z * u + normal.z * v;
          if (i) {
            const a = start + k,
              b = start + ((k + 1) % width),
              prev = 3 * width;
            indices[face++] = a - prev;
            indices[face++] = b - prev;
            indices[face++] = a;
            indices[face++] = a;
            indices[face++] = b - prev;
            indices[face++] = b;
          }
        }
      }
    }
  }
  for (const link of links) {
    const { path, slack, required } = link;
    if (slack >= 0) {
      ribbon(path);
      for (let j = 1; j < link.anchors.length - 1; j++)
        anchors.push({
          p: link.anchors[j],
          axis: link.anchors[j + 1].clone().sub(link.anchors[j - 1]),
        });
    } else {
      const half = (required + slack) / 2;
      const left = takeLength(path, half);
      const right = takeLength([...path].reverse(), half);
      ribbon(left);
      ribbon(right);
      const offset = path.length - right.length;
      const gap = [
        left[left.length - 1],
        ...path.slice(left.length - 1, offset + 1),
        right[right.length - 1],
      ];
      for (let i = 1; i < gap.length; i++)
        gaps.push(...gap[i - 1].toArray(), ...gap[i].toArray());
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(vertices.subarray(0, cursor), 3),
  );
  geometry.setIndex(new THREE.BufferAttribute(indices.subarray(0, face), 1));
  geometry.computeVertexNormals();
  const cable = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: "#101013", roughness: 0.42 }),
  );
  group.add(cable);
  const missing = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(gaps, 3),
    ),
    new THREE.LineDashedMaterial({ color: "#ff577b", dashSize: 4, gapSize: 2 }),
  );
  missing.computeLineDistances();
  group.add(missing);
  const straps = new THREE.InstancedMesh(
    new THREE.TorusGeometry(1, 0.12, 5, 16),
    new THREE.MeshStandardMaterial({ color: "#222330" }),
    anchors.length,
  );
  const dummy = new THREE.Object3D();
  anchors.forEach(({ p, axis }, i) => {
    const n = p.clone().normalize();
    axis.addScaledVector(n, -axis.dot(n)).normalize();
    const across = n.clone().cross(axis).normalize();
    dummy.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(across, n, axis),
    );
    dummy.position.copy(p).addScaledVector(n, -shape.depth / 2);
    dummy.scale.set(Math.max(shape.width * 0.58, 4), shape.depth / 2 + 2.2, 9);
    dummy.updateMatrix();
    straps.setMatrixAt(i, dummy.matrix);
  });
  if (anchors.length) group.add(straps);
  const ends = new THREE.InstancedMesh(
    new THREE.SphereGeometry(5, 12, 8),
    new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }),
    2,
  );
  if (links.length) {
    [chain.order[0], chain.order[chain.order.length - 1]].forEach((id, i) => {
      const p = chain.pins[id];
      ends.setMatrixAt(i, new THREE.Matrix4().setPosition(p));
      ends.setColorAt(i, new THREE.Color(i ? "#ffb565" : "#46ffc3"));
    });
    ends.renderOrder = 4;
    group.add(ends);
  }

  return {
    group,
    update(show: boolean, inspect: boolean, ties: boolean) {
      group.visible = show;
      missing.visible = ends.visible = inspect;
      straps.visible = ties;
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of [cable, missing, straps, ends]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      }
    },
  };
}
