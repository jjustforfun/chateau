import { addPine } from "../../library/vegetation/conifers.ts";
import * as THREE from "three";
import { Model, tau } from "../../library/geometry/forms.ts";
import { hash, noise2 } from "../../library/geometry/noise.ts";

/** Anneaux de relief autour du lac, du rivage jusqu'à la crête. */
export function mountains() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const segments = 256;
  for (let row = 0; row <= 24; row++) {
    const r = 180 + row * 9;
    for (let i = 0; i < segments; i++) {
      const a = i / segments * tau;
      const x = r * Math.sin(a), z = r * Math.cos(a);
      const ridge = 1 - Math.abs(2 * noise2(x / 68, z / 68) - 1);
      const y = -5 + Math.min(row / 12, 1) * (10 + 56 * ridge ** 2 + 18 * noise2(x / 24, z / 24));
      const color = y > 55 + hash(i, row) * 9 ? 0xf6f5e9 : y > 37 ? 0x657889 : y > 18 ? 0x456377 : 0x225a56;
      positions.push(x, y, z);
      colors.push(...new THREE.Color(color).multiplyScalar(0.75 + 0.4 * hash(row, i)).toArray());
      if (!row) continue;
      const p = row * segments + i, q = row * segments + (i + 1) % segments;
      indices.push(p - segments, p, q, p - segments, q, q - segments);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function island() {
  const m = new Model();
  m.rod(0x9b8669, [6, -6, 0], [6, -0.5, 0], 56, 49, 48);
  m.rod(0xa6b45e, [6, -0.6, 0], [6, 0, 0], 49, 48, 48);
  for (let i = 0; i < 145; i++) {
    const a = i * tau / 145, r = 49 + hash(i, 2) * 3;
    const x = 6 + r * Math.sin(a), z = r * Math.cos(a);
    if (x < -29 && Math.abs(z - 17) < 6) continue;
    m.oval(i % 3 ? 0x88857a : 0xb5ab92, x, -1.7, z, 2 + hash(i), 1 + hash(i, 1) * 2, 2.4, 7);
  }
  // Sentier entre la porte et le ponton.
  for (let i = 0; i < 70; i++) {
    const a = i / 69;
    m.oval(i % 2 ? 0xdbc297 : 0xdfc79c, -36 * a, 0.025, 15 + Math.sin(a * Math.PI) * 8 + a * 2, 4, 0.08, 3, 10);
  }
  for (let i = 0; i < 600; i++) {
    const x = hash(i, 4) * 94 - 41, z = hash(i, 5) * 94 - 47;
    if (Math.hypot(x - 6, z) > 47 || (x < 4 && Math.abs(z - 15 - Math.sin(-x / 36 * Math.PI) * 8 + x / 18) < 4)) continue;
    const h = 0.4 + hash(i, 3);
    m.oval(i % 3 ? 0x829e4a : 0xb6c35b, x, 0, z, h, h * 0.45, h, 6);
    for (const side of [-1, 1]) {
      m.rod(0x6a8a3c, [x, 0, z], [x + side * 0.36, h, z], 0.12, 0.015, 4);
    }
    if (i % 3 === 0) m.oval(i % 2 ? 0xffc634 : 0xfff5e0, x + 0.36, h, z, 0.32, 0.26, 0.32, 6);
  }
  for (let i = 0; i < 19; i++) m.box(i % 2 ? 0xab673e : 0xbd8052, -34 - i * 1.55, 0.3, 17, 1.47, 0.55, 8);
  for (const x of [-36, -44, -52, -60]) for (const z of [13, 21]) {
    m.rod(0x644337, [x, -4, z], [x, 1.8, z], 0.45);
    m.ring(0xe4c38e, [x, 1.25, z], 0.48, 0.14);
  }
  for (let i = 0; i <= 5; i++) {
    const x = 4 + i * 6;
    m.box(0x875634, x, 2, 28, 0.65, 4, 0.65);
    if (i) for (const y of [1.4, 3.1]) m.box(0xb67848, x - 3, y, 28, 6, 0.48, 0.33);
  }
  return m.build();
}

export function pines() {
  const m = new Model();
  const spots = [[-29, -7, 29], [-22, -15, 41], [-35, 3, 21], [24, -9, 41], [30, 2, 32], [40, 12, 22]];
  for (let i = 0; i < 24; i++) {
    const a = (i / 23 - 0.5) * 2.55;
    spots.push([6 + 39 * Math.sin(a), -39 * Math.cos(a), 18 + hash(i, 6) * 26]);
  }
  spots.forEach(([x, z, height], seed) => addPine(m, { x, z, height, seed }));
  return m.build();
}
