type Point = readonly [number, number, number];

export interface LightKey {
  h: number;
  top: number; mid: number; low: number;
  fog: number; fogNear: number; fogFar: number;
  sun: number; si: number; dir: Point;
  sky: number; ground: number; hi: number; night: number;
}

export type SnowLevel = 0 | 1 | 2;
export interface SnowSettings {
  initialLevel: SnowLevel;
  density: Point;
  cover: Point;
  fallSpeed: Point;
  calmFallSpeed: number;
  /** false conserve la couverture du sol et supprime les flocons. */
  particles?: false;
}

export interface WindSettings {
  /** Vitesse le long de X, en unités monde par seconde. */
  speed: number;
  /** Trois vitesses qui remplacent speed si la scène comporte de la neige. */
  snowSpeeds?: Point;
  /** Intensité de la rafale par unité de déplacement du pointeur. */
  dragGust?: number;
}

export interface EnvironmentSettings {
  light: readonly LightKey[];
  /** Dégradé et halo. false utilise une couleur de fond issue de la clé low. */
  sky?: { halo?: number } | false;
  fog?: false;
  stars?: false;
  bounce?: false;
  sun?: { target?: Point; shadows?: false };
  /** Position XYZ, teinte sRGB et multiplicateur d’intensité nocturne. */
  lamps?: readonly (readonly [number, number, number, number, number])[];
  wind?: WindSettings;
  snow?: SnowSettings;
}
