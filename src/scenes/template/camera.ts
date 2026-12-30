import type { CameraSettings } from "../../engine/Scene.ts";
import { stops } from "./content.ts";

export const chapters = stops.map(({ id }) => ({ id, hold: 0 }));
export const keys = stops.map(({ view }, u) => ({ ...view, u }));
export const times = stops.map(({ hour }, u) => [u, hour] as const);
export const camera: CameraSettings = {
  near: 0.5, far: 2700, defaultFov: 42, maxHalfFov: 29, exploreFov: 44,
  orbitRadius: [36, 155], orbitPolar: [0.24, 1.51],
  orbitTargetBounds: { x: [-30, 25], y: [3, 18], z: [-12, 25] },
  margins: { floor: 4, surface: 0, roof: 3, other: 1 },
  reset: { portraitAspect: 0.9, portrait: [63, 54, 140], landscape: [57, 36, 79], target: [0, 9, 0] },
};

export function panelShift(width: number, height: number, free: boolean): [number, number] {
  if (free) return [0, 0];
  return height > width ? [0, 0.115] : [0.165, 0];
}
