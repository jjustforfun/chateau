import { Model, shade, tau, type Point } from "../geometry/forms.ts";
import { hash } from "../geometry/noise.ts";

interface TreeOptions {
  height?: number;
  seed?: number;
}

function checkTree(height: number, seed: number) {
  if (!Number.isFinite(height) || height <= 0) throw new RangeError("Hauteur d’arbre invalide.");
  if (!Number.isSafeInteger(seed) || seed < 0) throw new RangeError("Graine d’arbre invalide.");
}

/** Pin simplifié. Plusieurs appels dans le même Model forment un seul bosquet. */
export function addPine(m: Model, { x = 0, z = 0, height: h = 24, seed = 0 }: TreeOptions & { x?: number; z?: number } = {}) {
  checkTree(h, seed);
  m.rod(0x69402c, [x, 0, z], [x, h * 0.8, z], h / 29, h / 65);
  const green = [0x145e54, 0x337352, 0x205847, 0x407446][seed % 4];
  for (let j = 0; j < 5; j++) {
    const y = h * (0.16 + j * 0.135);
    m.rod(shade(green, 0.64 + j * 0.16), [x, y, z], [x, y + h * 0.315, z], h * (0.19 - j * 0.025), 0.06, 11);
  }
}

const sizes = {
  regular: { height: 24, radius: 7.8, margin: 0.7 },
  slender: { height: 32, radius: 3.2, margin: 0.3 },
  large: { height: 54, radius: 18, margin: 2.5 },
};

export interface FirOptions extends TreeOptions {
  variant?: keyof typeof sizes;
  snow?: boolean;
}

/** Le décor peut ajouter ses propres ornements avant de finaliser le modèle. */
export function addFir(m: Model, options: FirOptions = {}) {
  const { variant = "regular", seed = 0, snow = true } = options;
  const size = sizes[variant];
  const h = options.height ?? size.height;
  checkTree(h, seed);
  const scale = h / size.height;
  const radius = size.radius * scale;
  const large = variant === "large";
  const slender = variant === "slender";
  const layers = large ? 10 : 7;
  const base = (large ? 6 : 3) * scale;
  const step = (h - base) / layers;
  const initialSnow = m.snow;
  m.snow = 0;
  m.rod(0x75442d, [0, 0, 0], [0, h, 0], (large ? 1.38 : 0.52) * scale, 0.13 * scale);
  for (let i = 0; i < layers; i++) {
    const y = base + i * step;
    const r = radius * (slender ? Math.sqrt(1 - i / layers) : 1 - i / layers);
    const green = [0x114838, 0x19583f, 0x1b5240][i % 3];
    m.rod(green, [0, y, 0], [0, Math.min(h, y + step * 3), 0], r * 0.88, 0.04 * scale, large ? 28 : 12);
    const count = large ? Math.round(28 - i * 1.6) : 9;
    for (let k = 0; k < count; k++) {
      const a = (k * tau) / count + i * 1.5;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const end: Point = [x, y + hash(i, k, seed) * 0.68 * scale, z];
      const root: Point = [x * 0.32, y + step * 0.94, z * 0.32];
      const thick = Math.min(step * 0.5, r * 0.31);
      m.rod(shade(green, 0.78 + hash(k, i, seed) * 0.6), root, end, thick, 0.07 * scale, 6);
      if (snow && hash(i + 71, k, seed) < 0.63) {
        m.snow = 0.25;
        m.rod(0xf3f8ff, [root[0], root[1] + thick * 0.63, root[2]], [x, y + 0.39 * scale, z], thick * 0.67, 0.065 * scale, 6);
        m.snow = 0;
      }
    }
  }
  m.snow = initialSnow;
  return { height: h, radius, base, scale, margin: size.margin * scale };
}

/** Géométrie prête à instancier avec la marge de navigation du modèle. */
export function fir(options: FirOptions = {}) {
  const m = new Model();
  const { height, radius, margin, scale } = addFir(m, options);
  const r = radius + margin;
  return m.build([[-r, 0, -r], [r, height + scale, r]]);
}
