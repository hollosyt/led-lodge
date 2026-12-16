import { memo, useEffect, useRef } from "react";
import { fibonacciSphere } from "./core";

const dots = fibonacciSphere(113).filter((p) => p.z > 0);
export function Logo() {
  return (
    <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true">
      {dots.map(({ x, y, z }, i) => (
        <circle
          key={i}
          cx={15 * x}
          cy={15 * y}
          r={0.77 + z * 0.85}
          fill={`hsl(${241 + 50 * x + 29 * y},100%,${70 + 12 * z}%)`}
        />
      ))}
    </svg>
  );
}

const gradients: Record<number, string[]> = {
  9: [
    "#fc395d",
    "#ff9b23",
    "#faef4e",
    "#23ed98",
    "#0cdfff",
    "#555aff",
    "#d752fa",
  ],
  8: ["#342fed", "#a74bff", "#ff40bc", "#ff746b"],
  2: ["#017890", "#07f8e2", "#40d5ff", "#087ab2"],
  15: ["#ff3523", "#ff8b20", "#fff372", "#ff522b"],
  10: ["#232564", "#6180ff", "#73fdff", "#5d60ff"],
  11: ["#ff3a87", "#cc35eb", "#8236e2", "#f77ca6"],
  12: ["#ff3568", "#ff9e51", "#ef5ba5"],
  0: ["#9465ff", "#ba98ff"],
  1: ["#315234", "#47f7a6", "#47ffc5"],
};
export const EffectArt = memo(function EffectArt({ id }: { id: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.reset();
    ctx.clearRect(0, 0, 300, 150);
    const stops =
      gradients[id] ??
      [0, 57, 105].map((offset) => `hsl(${(id * 37 + offset) % 360},88%,62%)`);
    const gradient = ctx.createLinearGradient(0, 55, 300, 95);
    stops.forEach((color, i) =>
      gradient.addColorStop(i / (stops.length - 1), color),
    );
    ctx.fillStyle = gradient;
    for (let row = -5; row <= 5; row++) {
      for (let col = 0; col < 26; col++) {
        const t = col / 25,
          x = 300 * t;
        const wave = Math.sin(t * 5.2 + row * 0.135 + id);
        let y = 74 + row * 9 + wave * 26;
        let light = 1;
        if (id === 9) y = 63 + row * 8.6 + Math.cos(t * 5 + row * 0.15) * 26;
        if (id === 8) y = 77 + row * 10 + Math.cos(t * 4 + row * 0.15) * 36;
        if (id === 2) {
          y = 75 + row * (6 + 6 * Math.sin(t * Math.PI));
          light = Math.sin(t * Math.PI);
        }
        if (id === 15) {
          y = 75 + row * 8 + Math.sin(7 * t + row * 0.08) * 23;
          light = 0.25 + 0.75 * Math.pow(Math.cos(t * 7 - row * 0.23), 2);
        }
        if (id === 10 || id === 11) {
          y = 75 + row * 10;
          light =
            0.1 +
            0.9 *
              Math.exp(
                -Math.pow(
                  (id === 11 ? Math.abs(t - 0.5) - 0.24 : t - 0.56) +
                    row * 0.025,
                  2,
                ) * 65,
              );
        }
        if (id === 0 || id === 1) {
          y = 75 + row * 10;
          light = id === 1 && col % 7 < 3 ? 0.1 : 1;
        }
        ctx.globalAlpha =
          light * (0.98 - 0.83 * Math.pow(Math.abs(row) / 6, 1.4));
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [id]);
  return <canvas ref={ref} width="300" height="150" aria-hidden="true" />;
});
