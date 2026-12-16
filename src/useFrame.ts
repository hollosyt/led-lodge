import { useMemo } from "react";
import {
  buildLattice,
  placeBullets,
  MAX_BULLETS,
  bullet,
  type Finish,
  type ShellShape,
  type Lattice,
} from "./lattice";
import { planShellChain, shellLeads } from "./shellWiring";
import { gridSize, projectGrid } from "./effects";
import { toWledPreset, type EffectSettings } from "./core";
export function useFrame(
  shape: ShellShape,
  finish: Finish,
  diameter: number,
  enclosing?: { shape: ShellShape; lattice: Lattice },
) {
  const outerRadius = enclosing?.lattice.innerRadius,
    outerGap = enclosing?.shape.gap;
  const reserve = !!enclosing && finish.pixels;
  const lattice = useMemo(
    () =>
      buildLattice(
        shape,
        diameter,
        outerRadius && outerGap !== undefined
          ? { innerRadius: outerRadius, gap: outerGap, pixels: reserve }
          : undefined,
      ),
    [shape, diameter, outerRadius, outerGap, reserve],
  );
  const mounts = useMemo(() => {
    if (!finish.pixels) return [];
    return finish.mode === "spacing"
      ? placeBullets(lattice, MAX_BULLETS, finish.spacing)
      : placeBullets(lattice, finish.count);
  }, [lattice, finish.pixels, finish.mode, finish.spacing, finish.count]);
  const chain = useMemo(
    () =>
      planShellChain(
        lattice,
        mounts,
        finish.ribTies,
        finish.lead,
        finish.returns,
      ),
    [lattice, mounts, finish.ribTies, finish.lead, finish.returns],
  );
  const leads = useMemo(
    () => shellLeads(chain, finish.lead, diameter),
    [chain, finish.lead, diameter],
  );
  return useMemo(
    () => ({
      shape,
      lattice,
      mounts,
      chain,
      leads,
      shortLeads: leads.filter((l) => l.slack < 0).length,
    }),
    [shape, lattice, mounts, chain, leads],
  );
}
export type Frame = ReturnType<typeof useFrame>;
export type FrameView = {
  frame: Frame;
  finish: Finish;
  settings: EffectSettings;
  image?: HTMLImageElement;
  visible: boolean;
  wire: boolean;
};
export function frameLayout(
  { shape, lattice, mounts, chain, leads }: Frame,
  finish: Finish,
  enabled: boolean,
  settings: EffectSettings,
  matrix: boolean,
  name: string,
) {
  return {
    enabled,
    shape,
    finish,
    windows: lattice.windows,
    frameHeight: lattice.maxY - lattice.minY,
    bodyWidth: lattice.bodyWidth,
    centeredFrameDiameter: 2 * lattice.extent,
    fittedToGap: lattice.limited,
    hardware: {
      style: "WS2811 bullet",
      ...bullet,
      wireColor: "black",
      conductors: 3,
      freeLead: finish.lead,
    },
    order: chain.order,
    connections: leads.map(({ path, ...rest }) => ({
      ...rest,
      plannedPath: path,
    })),
    preset: mounts.length
      ? toWledPreset(name + " prototype", settings, mounts.length)
      : null,
    ...(matrix && mounts.length
      ? {
          virtualMatrix: {
            ...gridSize(mounts.length),
            cellByWireIndex: projectGrid(
              chain.points,
              chain.order,
              settings.reverse,
            ),
          },
        }
      : {}),
    mounts: mounts.map(({ base, tangent }, index) => ({
      index,
      led: chain.address[index],
      base,
      tangent,
      axis: base.clone().normalize(),
    })),
  };
}
