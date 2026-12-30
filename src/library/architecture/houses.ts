import * as T from "three";
import { Model, shade, type Point } from "../geometry/forms.ts";
import { hash } from "../geometry/noise.ts";

const snow = 0xf3f8ff, stone = 0xeed4b4, wood = 0x75442d;

export interface HouseOptions {
  /** Dimensions des murs, hors débords du toit, en unités locales. */
  width?: number;
  depth?: number;
  wallHeight?: number;
  wallColor?: number;
  roofColor?: number;
  /** Couleur des volets, ou false pour les retirer. */
  shutters?: number | false;
  snow?: boolean;
}

/** Garde le sol à Y=0 et la façade orientée vers +Z. */
function finish(m: Model, options: HouseOptions, width: number, height: number, depth: number, bounds?: [Point, Point]) {
  const sx = (options.width ?? width) / width;
  const sy = (options.wallHeight ?? height) / height;
  const sz = (options.depth ?? depth) / depth;
  if (![sx, sy, sz].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError("Les dimensions de la maison doivent être finies et positives.");
  }
  const g = m.build(bounds);
  if (sx === 1 && sy === 1 && sz === 1) return g;
  // Three recalcule les normales et les volumes à partir des sommets.
  g.scale(sx, sy, sz);
  if (bounds) {
    const scale = new T.Vector3(sx, sy, sz);
    g.boundingBox!.min.set(...bounds[0]).multiply(scale);
    g.boundingBox!.max.set(...bounds[1]).multiply(scale);
  }
  return g;
}

export function house(options: HouseOptions & {
  seed?: number;
  /** Enveloppe historique pour la navigation, sans le bord des tuiles. */
  navigationBounds?: boolean;
} = {}) {
  const { seed = 0, snow: snowy = true, roofColor = 0xb24e32 } = options;
  if (!Number.isSafeInteger(seed) || seed < 0) throw new RangeError("Graine de maison invalide.");
  const m = new Model();
  const w = 9 + Math.floor(hash(seed, 1) * 5),
    d = 8 + Math.floor(hash(seed, 2) * 3),
    h = 13 + Math.floor(hash(seed, 3) * 9);
  const wall = options.wallColor ?? [0xf0d9b5, 0xe9bf94, 0xf4e6cc, 0xdca27c, 0xf2cfa8][seed % 5];
  const shutter = options.shutters ?? [0x3f7f8a, 0x4f7a56, 0x8a4b3a, 0x2f5f8a][seed % 4];
  m.box(wall, 0, h / 2, 0, w * 2, h, d * 2);
  m.box(0xa58c77, 0, 0.73, 0, w * 2 + 0.2, 1.46, d * 2 + 0.2);
  const rise = (d + 1.5) * 0.54;
  const gable = new T.Shape();
  gable.moveTo(-d, 0);
  gable.lineTo(0, d * 0.54);
  gable.lineTo(d, 0);
  gable.closePath();
  m.part(
    new T.ExtrudeGeometry(gable, { depth: w * 2, bevelEnabled: false }),
    wall,
    [-w, h, 0],
    [1, 1, 1],
    [0, Math.PI / 2, 0],
  );
  for (const s of [-1, 1]) {
    const z = s * (d + 1.5) * 0.5;
    const length = Math.hypot(d + 1.5, rise);
    const tilt: Point = [s * Math.atan(0.54), 0, 0];
    m.box(roofColor, 0, h + rise * 0.5 - 0.55, z, 2 * w + 3, 1, length, tilt);
    if (snowy) {
      m.snow = 0.45;
      m.box(snow, 0, h + rise * 0.5 + 0.09, z, 2 * w + 3, 0.64, length, tilt);
      m.snow = 0;
    }
    for (let i = -1; i <= 1; i++)
      for (let y = 5; y < h - 1; y += 9) {
        const door = !i && y === 5;
        const x = i * w * 0.68;
        const glass = hash(i, y, seed) > 0.4 ? 0xffd48d : 0x51677b;
        m.box(stone, x, y, s * (d + 0.08), 3.7, 5.9, 0.26);
        m.glow = glass === 0xffd48d && !door ? 0.8 : 0;
        m.box(door ? wood : glass, x, door ? 3.7 : y, s * (d + 0.26), 3, door ? 7.4 : 5, 0.21);
        m.glow = 0;
        if (!door) {
          m.box(wood, x, y, s * (d + 0.4), 0.15, 5, 0.1);
          m.box(wood, x, y + 0.51, s * (d + 0.4), 3, 0.14, 0.1);
          m.box(snowy ? snow : stone, x, y - 2.55, s * (d + 0.44), 3.7, 0.28, 0.76);
          if (shutter !== false) for (const a of [-1, 1]) m.box(shutter, x + a * 2.35, y, s * (d + 0.24), 1.29, 5.05, 0.41);
        }
      }
  }
  m.box(0xb87050, w - 2, h + 6, -1, 2.1, 8, 2);
  m.box(stone, w - 2, h + 9.9, -1, 2.6, 0.68, 2.6);
  if (snowy) m.box(snow, w - 2, h + 10.55, -1, 2.72, 0.8, 2.72);
  return finish(m, options, 2 * w, h, 2 * d, options.navigationBounds ? [
    [-w - 1.5, 0, -d - 1.5],
    [w + 1.5, h + 12, d + 1.5],
  ] : undefined);
}

export function cabin(options: HouseOptions = {}) {
  const m = new Model();
  const timber = 0x653323, pine = 0x185b54;
  const { wallColor, roofColor, shutters = pine } = options;
  const planks = wallColor === undefined ? [0xc47a45, 0xbb7040] : [wallColor, shade(wallColor, 0.88)];
  m.box(0x83786c, 0, 1, 0, 31, 2, 23);
  for (let i = 0; i < 12; i++) {
    m.box(planks[i % 2], 0, 2.5 + i, 0, 30, 0.99, 22);
  }
  for (let i = 0; i < 10; i++) m.box(wallColor ?? 0x995033, 0, 14.5 + i, 0, 30 - i * 3, 1.01, 22);
  for (const s of [-1, 1]) {
    const slope = -s * Math.atan(2 / 3);
    m.box(timber, s * 9, 18, 0, 22.4, 1.3, 30, [0, 0, slope]);
    m.box(roofColor ?? 0xbb3e22, s * 9, 18.8, 0, 22.6, 0.65, 30, [0, 0, slope]);
    if (options.snow) {
      m.snow = 0.45;
      m.box(snow, s * 9, 19.4, 0, 22.6, 0.65, 30, [0, 0, slope]);
      m.snow = 0;
    } else {
      const tiles = roofColor === undefined ? 0xe35b32 : shade(roofColor, 1.2);
      for (let i = -7; i <= 7; i++) m.box(tiles, s * 9, 19.2, i * 2, 22.6, 0.28, 0.26, [0, 0, slope]);
    }
    for (const z of [-11, 11]) m.box(timber, 14.7 * s, 7, z, 1, 13, 1);
    const x = s * 9;
    m.box(timber, x, 7, 11.3, 5.6, 6, 0.65);
    m.box(0xffda80, x, 7, 11.7, 4.5, 5, 0.3);
    m.box(0xffe6bf, x, 7, 12, 0.32, 5, 0.32);
    m.box(0xffe6bf, x, 7, 12, 4.5, 0.32, 0.32);
    for (const sign of [-1, 1]) {
      if (shutters !== false) m.box(shutters, x + sign * 3.8, 7, 11.5, 2, 5.8, 0.5);
      m.box(timber, s * 15.2, 7, sign * 5, 0.5, 6, 5);
      m.box(0xffc976, s * 15.5, 7, sign * 5, 0.25, 5, 4);
      m.box(timber, s * 15.7, 7, sign * 5, 0.3, 5, 0.4);
    }
    m.box(timber, x, 4.1, 12, 6.5, 1.2, 1.7);
    for (let i = -3; i <= 3; i++) m.oval(i % 2 ? 0xdf4934 : 0xffb521, x + i * 0.8, 5, 12.6, 0.56, 0.55, 0.55);
    m.box(timber, s * 4, 5.6, 15, 0.65, 11, 0.65);
    m.box(0x734031, x, 1.9, 14.5, 6, 0.5, 1.9);
    for (const leg of [-2, 2]) m.box(timber, x + leg, 0.9, 14.5, 0.5, 1.8, 1.5);
  }
  m.box(options.snow ? snow : roofColor ?? 0x963c26, 0, 25, 0, 1.1, 0.95, 30.5);
  m.box(0x877668, 8, 21, -5, 3.4, 12, 3.5);
  m.box(0x4e4541, 8, 27, -5, 4.3, 1, 4.5);
  m.box(timber, 0, 5, 11.2, 6.4, 10, 0.6);
  m.box(pine, 0, 5, 11.6, 5, 9.2, 0.5);
  m.oval(0xffcb65, 1.65, 5, 12, 0.35, 0.35, 0.35);
  m.box(roofColor ?? 0xab3923, 0, 11.2, 13.7, 10, 0.6, 5.8, [0.19, 0, 0]);
  m.box(0x978779, 0, 0.36, 13, 7, 0.7, 4);
  m.ring(timber, [0, 17, 11.3], 2.3, 0.5, 24, true);
  m.oval(0xffd77e, 0, 17, 11.22, 2.2, 2.2, 0.22, 24);
  m.box(timber, 0, 17, 11.6, 4, 0.3, 0.3);
  m.box(timber, 0, 17, 11.6, 0.3, 4, 0.3);
  return finish(m, options, 30, 14, 22);
}
