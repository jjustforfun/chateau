import { Model, shade } from "../geometry/forms.ts";
import { SHOULDER, SOLE } from "./walk.ts";

export interface Look {
  skin: number;
  coat: number;
  pants: number;
  hat: number | null;
  scarf: number | null;
  hair: number;
  bag?: number;
  apron?: number;
}

const fur = 0xfff8e9;
const leather = 0x39282a;
const brass = 0xe9b560;

/** Silhouette habillée, tournée vers +Z. Les hanches pivotent à 5,2 unités. */
export function person(p: Look, walking = false, santa = false) {
  const m = new Model(walking ? "walk" : "static");
  const { coat, skin, hair, scarf, hat } = p;
  const dark = shade(coat, 0.55);
  const wide = santa ? 1.24 : 1;
  for (const side of [-1, 1]) {
    const x = side * 0.68;
    m.joint = side;
    m.profile(
      p.pants,
      x,
      0,
      0,
      [
        [0, 0.7],
        [0.43, 0.7],
        [0.51, 2.52],
        [0.48, 2.9],
        [0.65, 4.7],
        [0.55, 5.55],
        [0, 5.56],
      ],
      1.15,
      8,
    );
    m.rod(leather, [x, 0.28, 0], [x, 1.27, 0], 0.49, 0.53);
    m.oval(0x231e21, x, SOLE.radiusY, SOLE.centerZ, 0.54, SOLE.radiusY, SOLE.radiusZ, 8);
    m.oval(leather, x, 0.38, 0.35, 0.53, 0.36, 0.87, 8);
    m.rod(0x694736, [x, 1.02, 0], [x, 1.15, 0], 0.54);
    m.joint = -side * 0.4;
    const hand = side * (santa ? 2.45 : 1.96);
    const shoulder = side * 1.52 * wide;
    const waving = santa && side === -1;
    const elbow = waving ? -3.48 : hand;
    const ey = waving ? 8.13 : 7.35;
    const hx = waving ? -4.26 : p.apron !== undefined ? side * 1.49 : hand;
    const hy = waving ? 10.74 : p.apron !== undefined ? 6.39 : 5.55;
    const hz = waving ? 1.16 : p.apron !== undefined ? 2.19 : 0.47;
    m.rod(coat, [elbow, ey, 0.09], [shoulder, SHOULDER, 0], 0.52, 0.62, 12);
    m.oval(coat, shoulder, 9.05, 0, 0.617, 0.62, 0.617, 10);
    m.oval(coat, elbow, ey, 0.09, 0.518, 0.527, 0.523, 10);
    const wrist = (t: number): [number, number, number] => [
      elbow + (hx - elbow) * t,
      ey + (hy - ey) * t,
      0.09 + (hz - 0.09) * t,
    ];
    m.rod(coat, wrist(0.84), wrist(0), 0.447, 0.53, 12);
    m.rod(santa ? fur : dark, wrist(0.86), wrist(0.69), 0.49, 0.47, 12);
    m.oval(santa ? leather : skin, hx, hy, hz, 0.36, 0.51, p.apron !== undefined ? 0.48 : 0.4, 10);
    m.oval(santa ? leather : skin, hx - side * 0.26, hy + 0.04, hz + 0.21, 0.16, 0.25, 0.21, 8);
  }
  if (p.bag !== undefined) {
    m.joint = -0.4;
    m.ring(leather, [2.12, 4.82, 0.44], 0.72, 0.079, 12, true);
    m.box(p.bag, 2.42, 3.35, 0.49, 1.65, 2.15, 1.29);
    m.box(shade(p.bag, 0.75), 2.42, 4.32, 0.49, 1.7, 0.28, 1.32);
    m.oval(0xd79c57, 2.85, 4.73, 0.63, 0.24, 0.92, 0.26, 8, [0, 0, -0.28]);
  }
  m.joint = 0;
  m.profile(
    coat,
    0,
    0,
    0,
    [
      [0, 4.12],
      [1.51 * wide, 4.12],
      [1.64 * wide, 4.28],
      [1.47 * wide, 6.65],
      [1.71 * wide, 8.85],
      [1.59 * wide, 9.47],
      [0.83, 9.94],
      [0, 10],
    ],
    0.69,
    16,
  );
  m.profile(
    santa ? fur : dark,
    0,
    0,
    0,
    [
      [1.65 * wide, 4.17],
      [1.66 * wide, santa ? 4.7 : 4.29],
    ],
    0.7,
    16,
  );
  m.rod(skin, [0, 9.42, 0], [0, 10.75, 0], 0.59);
  if (p.apron !== undefined) {
    m.box(p.apron, 0, 6.95, 1.19, 2.08, 4.98, 0.12);
    m.box(shade(p.apron, 0.74), 0, 6.36, 1.28, 1.63, 1.24, 0.08);
    for (const s of [-1, 1]) m.rod(leather, [s * 0.85, 9.1, 1.23], [s * 0.68, 9.98, 0.19], 0.105);
  } else {
    for (let i = 0; i < 5; i++)
      m.oval(brass, 0, 5 + i * 0.91, (1.04 + Math.abs(2 - i) * 0.062) * wide, 0.091, 0.091, 0.077, 6);
    if (santa) {
      m.profile(
        leather,
        0,
        0,
        0,
        [
          [1.94, 6.22],
          [1.96, 7.01],
        ],
        0.71,
        16,
      );
      m.box(brass, 0, 6.6, 1.42, 1.14, 0.91, 0.12);
      m.box(leather, 0, 6.6, 1.51, 0.76, 0.53, 0.13);
    }
  }
  // Menton, pommettes, oreilles et implantation des cheveux.
  m.profile(
    skin,
    0,
    0,
    0.08,
    [
      [0, 10.05],
      [0.45, 10.14],
      [0.8, 10.47],
      [1, 11.12],
      [1.01, 11.79],
      [0.81, 12.19],
      [0, 12.34],
    ],
    0.91,
    16,
  );
  if (hat === null && !santa && p.hair !== 0xb9b9bd) {
    m.oval(hair, -0.61, 11.97, 0.56, 0.52, 0.36, 0.45, 12, [0, 0, 0.45]);
    if (scarf !== null) m.oval(hair, 0, 11.61, -1.07, 0.62, 0.61, 0.68, 12);
  }
  m.oval(hair, 0, 11.53, -0.31, 1.08, 1.05, 0.94, 12);
  m.oval(hair, 0, 12.01, 0.14, 1.06, 0.61, 0.92, 12, [0, 0, -0.1]);
  for (const s of [-1, 1]) {
    m.oval(skin, s * 0.98, 11.04, 0.04, 0.18, 0.32, 0.2, 8);
    m.oval(hair, s * 0.89, 11.54, 0.29, 0.15, 0.41, 0.26, 8);
    m.oval(0x33262b, s * 0.389, 11.18, 0.927, 0.085, 0.114, 0.05, 8);
    m.oval(santa ? fur : hair, s * 0.4, 11.42, 0.938, 0.208, 0.056, 0.055, 8, [0, 0, s * 0.08]);
  }
  m.oval(shade(skin, 0.91), 0, 11.005, 0.98, 0.15, 0.207, 0.19, 10);
  for (const s of [-1, 1]) m.oval(0x93483e, s * 0.109, 10.596, 0.866, 0.132, 0.034, 0.064, 8, [0, 0, s * 0.14]);
  if (scarf !== null || santa) {
    const wool = santa ? fur : scarf!;
    m.profile(
      wool,
      0,
      0,
      0,
      [
        [0.85, 9.5],
        [1.18, 9.64],
        [1.23, 9.97],
        [1.06, 10.32],
        [0.56, 10.37],
      ],
      0.96,
    );
    m.ring(shade(wool, 0.78), [0, 9.85, 0], 1.18, 0.082);
    m.box(wool, -0.82, 8.77, 1.22, 0.58, 2.36, 0.21, [0, 0, -0.16]);
  }
  if (hat !== null || santa) {
    m.profile(
      santa ? coat : hat!,
      0,
      0,
      0,
      [
        [1.14, 11.75],
        [1.14, 12.44],
        [0.93, 12.93],
        [0.57, 13.28],
        [0, 13.51],
      ],
      1.04,
      16,
    );
    m.profile(
      santa ? fur : shade(hat!, 0.72),
      0,
      0,
      0,
      [
        [1.14, 11.66],
        [1.26, 11.73],
        [1.23, 12.17],
        [1.1, 12.24],
      ],
      1,
      16,
    );
    m.oval(fur, 0, 13.55, 0, 0.455, 0.45, 0.455);
  }
  if (santa) {
    m.oval(fur, 0, 9.99, 1.01, 1.12, 1.26, 0.59, 16);
    for (const s of [-1, 1]) {
      m.oval(fur, s * 0.87, 10.56, 0.64, 0.42, 0.71, 0.48);
      m.oval(0xf5ebd2, s * 0.47, 10.72, 1.32, 0.62, 0.22, 0.33, 12, [0, 0, -0.32 * s]);
      m.ring(brass, [s * 0.395, 11.13, 1.04], 0.305, 0.03, 18, true);
    }
    m.oval(0xe7937a, 0, 10.99, 1.25, 0.25, 0.24, 0.29);
  }
  const g = m.build();
  if (santa) {
    g.scale(1.25, 1.28, 1.25);
    g.boundingBox!.min.set(-4.75, 0, -2.75);
    g.boundingBox!.max.set(4.75, 18, 3.25);
  }
  return g;
}
