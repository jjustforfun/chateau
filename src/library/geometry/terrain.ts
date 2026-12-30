import * as THREE from "three";

/* ------------------------------------------------------------------ */
/* Couleurs                                                            */
/* ------------------------------------------------------------------ */

const linearCache = new Map<number, [number, number, number]>();
const tmpColor = new THREE.Color();
function linear(hex: number): [number, number, number] {
  let c = linearCache.get(hex);
  if (!c) {
    tmpColor.setHex(hex);
    c = [tmpColor.r, tmpColor.g, tmpColor.b];
    linearCache.set(hex, c);
  }
  return c;
}

// Les valeurs des modèles sont des multiples exacts du pas de stockage.
// Refuser une nouvelle valeur non représentable plutôt que la tronquer.
function pack(value: number, scale: number, signed = false) {
  const byte = Math.round(value * scale);
  if (byte < (signed ? -128 : 0) || byte > (signed ? 127 : 255) || Math.fround(byte / scale) !== Math.fround(value)) {
    throw new RangeError(`Valeur non représentable : ${value} × ${scale}`);
  }
  return byte;
}

/* ------------------------------------------------------------------ */
/* Relief continu     (sol, montagne)                                  */
/* ------------------------------------------------------------------ */

export function heightfield(
  nx: number,
  nz: number,
  cell: number,
  height: (x: number, z: number) => number | null,
  color: (x: number, z: number, h: number, side: boolean) => number,
  floor = -4,
): THREE.BufferGeometry {
  // Chaque sommet est commun aux cellules voisines. Les trous (place au
  // centre de la plaine) ne contribuent ni à la pente ni à la couleur.
  const stride = nx + 1;
  const count = stride * (nz + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const samples = new Uint8Array(count);
  const heights = new Float32Array(nx * nz).fill(floor);
  const idx: number[] = [];
  const edge: number[] = [];
  const at = (i: number, k: number) => (i < 0 || k < 0 || i >= nx || k >= nz ? floor : heights[k * nx + i]);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      heights[k * nx + i] = height((i + 0.5 - nx / 2) * cell, (k + 0.5 - nz / 2) * cell) ?? floor;
    }
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const h = at(i, k);
      if (h <= floor) continue;
      const a = k * stride + i,
        b = a + stride,
        c = b + 1,
        d = a + 1;
      const slope = Math.max(
        ...[at(i - 1, k), at(i + 1, k), at(i, k - 1), at(i, k + 1)].map((v) => (v > floor ? Math.abs(h - v) : 0)),
      );
      const rgb = linear(color((i + 0.5 - nx / 2) * cell, (k + 0.5 - nz / 2) * cell, h, slope > cell * 0.94));
      for (const v of [a, b, c, d]) {
        samples[v]++;
        pos[v * 3 + 1] += h;
        for (let j = 0; j < 3; j++) col[v * 3 + j] += rgb[j];
      }
      idx.push(a, b, c, a, c, d);
      if (at(i - 1, k) <= floor) edge.push(a, b);
      if (at(i, k + 1) <= floor) edge.push(b, c);
      if (at(i + 1, k) <= floor) edge.push(c, d);
      if (at(i, k - 1) <= floor) edge.push(d, a);
    }
  for (let v = 0; v < count; v++) {
    if (!samples[v]) continue;
    pos[v * 3] = ((v % stride) - nx / 2) * cell;
    pos[v * 3 + 1] /= samples[v];
    pos[v * 3 + 2] = (Math.floor(v / stride) - nz / 2) * cell;
    for (let j = 0; j < 3; j++) col[v * 3 + j] /= samples[v];
  }
  // Fermer les bords jusqu'au soubassement sans incliner les normales du sol.
  const n = count + edge.length * 2;
  const positions = new Float32Array(n * 3),
    colors = new Float32Array(n * 3);
  positions.set(pos);
  colors.set(col);
  for (let i = 0; i < edge.length; i++) {
    const v = count + 2 * i;
    const offset = edge[i] * 3;
    for (let j = 0; j < 2; j++) {
      positions.set(pos.subarray(offset, offset + 3), (v + j) * 3);
      colors.set(col.subarray(offset, offset + 3), (v + j) * 3);
    }
    positions[v * 3 + 4] = floor;
    if (i % 2 === 0) idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setAttribute("aAO", new THREE.BufferAttribute(new Uint8Array(n).fill(100), 1));
  g.setAttribute("aExt", new THREE.BufferAttribute(new Uint8Array(n * 2), 2));
  g.setAttribute("aVoxS", new THREE.BufferAttribute(new Uint8Array(n).fill(pack(cell, 20)), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
