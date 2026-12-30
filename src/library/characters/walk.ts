/** Unités locales avant mise à l'échelle du maillage. */
export const HIP = 5.2;
export const SHOULDER = 9.1;
export const SOLE = { centerZ: 0.36, radiusY: 0.15, radiusZ: 0.89 } as const;

/** Hauteur du point d'appui des deux semelles pour une foulée en radians. */
export function soleHeight(swing: number) {
  const { centerZ, radiusY, radiusZ } = SOLE;
  const c = Math.cos(swing), s = Math.sin(swing);
  return HIP * (1 - c) - centerZ * Math.abs(s) + radiusY - Math.hypot(radiusY * c, radiusZ * s);
}
