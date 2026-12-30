import type { EnvironmentSettings } from "../../engine/Environment.ts";

export const arolles = {
  light: [
    { h: 8, top: 0x2873af, mid: 0x72c8e3, low: 0xffe6bf, fog: 0xa2c8dc, fogNear: 155, fogFar: 610,
      sun: 0xffdfa7, si: 3, dir: [-0.75, 0.6, 0.85], sky: 0xd7efff, ground: 0xe9bc89, hi: 1.7, night: 0.04 },
    { h: 13, top: 0x1e6cab, mid: 0x65bce5, low: 0xe7f5eb, fog: 0xc3e4eb, fogNear: 90, fogFar: 510,
      sun: 0xfff0cc, si: 2.8, dir: [0.42, 0.95, 0.65], sky: 0xd8efff, ground: 0xffc387, hi: 1.5, night: 0 },
    { h: 18.5, top: 0x584b88, mid: 0xe59a88, low: 0xffc979, fog: 0xe6a28d, fogNear: 74, fogFar: 400,
      sun: 0xffaf62, si: 3.3, dir: [0.7, 0.36, 0.35], sky: 0xffd5bd, ground: 0xc98282, hi: 1.1, night: 0.48 },
  ],
  lamps: [[0, 9, 15, 0xffb257, 0.9]],
} satisfies EnvironmentSettings;
