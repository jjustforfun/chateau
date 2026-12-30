import * as T from "three";

export type ModelMode = "static" | "walk" | "assemble" | "dissolve";
export type Point = [number, number, number];
export const tau = Math.PI * 2;
const up = new T.Vector3(0, 1, 0);
const cube = new T.BoxGeometry();
const maxTemplates = 128;
const templates = new Map<string, T.BufferGeometry>();

function unit(key: string, create: () => T.BufferGeometry) {
  let shape = templates.get(key);
  if (shape) {
    templates.delete(key);
  } else {
    // Model.part copie les attributs. Les primitives restent sur le CPU.
    if (templates.size >= maxTemplates) {
      const oldest = templates.keys().next();
      if (!oldest.done) templates.delete(oldest.value);
    }
    shape = create();
  }
  templates.set(key, shape);
  return shape;
}

export function shade(c: number, light: number) {
  return new T.Color(c).multiplyScalar(light).getHex();
}

/** Une géométrie indexée par objet, même pour les pièces courbes.
 * Les pivots et les phases sont communs aux passes couleur et ombre. */
export class Model {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private ext: number[] = [];
  private ao: number[] = [];
  private joints: number[] = [];
  private cells: number[] = [];
  private tint: number[] = [];
  joint = 0;
  phase = 0;
  glow = 0;
  snow = 0;

  private readonly mode: ModelMode;

  constructor(mode: ModelMode = "static") {
    this.mode = mode;
  }

  part(g: T.BufferGeometry, color: number, center: Point, scale: Point = [1, 1, 1], rotation?: Point | T.Quaternion) {
    const start = this.positions.length / 3;
    const c = new T.Color(color);
    const q = rotation instanceof T.Quaternion ? rotation : new T.Quaternion();
    if (Array.isArray(rotation)) q.setFromEuler(new T.Euler(...rotation));
    const s = new T.Vector3(...scale);
    const p = new T.Vector3(),
      n = new T.Vector3();
    const [x, y, z] = center;
    const { position, normal } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).multiply(s).applyQuaternion(q);
      n.fromBufferAttribute(normal, i).divide(s).applyQuaternion(q).normalize();
      this.positions.push(x + p.x, y + p.y, z + p.z);
      this.normals.push(Math.round(n.x * 127), Math.round(n.y * 127), Math.round(n.z * 127));
      if (color === 0xff00ff) this.tint.push(start + i);
      this.colors.push(c.r, c.g, c.b);
      this.ao.push(Math.round(94 + 6 * n.y));
      this.ext.push(Math.round(this.glow * 100), this.snow && p.y > 0 ? Math.round(this.snow * 100) : 0);
      if (this.mode === "walk") this.joints.push(Math.round(this.joint * 10));
      if (this.mode === "assemble" || this.mode === "dissolve") this.cells.push(x, y, z, this.phase);
    }
    const idx = g.index;
    for (let i = 0; i < (idx?.count ?? position.count); i++) this.indices.push(start + (idx ? idx.getX(i) : i));
  }

  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, rotation?: Point) {
    this.part(cube, c, [x, y, z], [w, h, d], rotation);
  }

  oval(c: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sides = 10, rotation?: Point) {
    const g = unit("s" + sides, () => new T.SphereGeometry(1, sides, Math.max(4, Math.floor(sides * 0.6))));
    this.part(g, c, [x, y, z], [rx, ry, rz], rotation);
  }

  rod(c: number, a: Point, b: Point, r: number, top = r, sides = 8) {
    const axis = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = axis.length();
    if (!length) return;
    const ratio = top / r;
    const g = unit("r" + sides + "/" + ratio, () => new T.CylinderGeometry(ratio, 1, 1, sides));
    this.part(
      g,
      c,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [r, length, r],
      new T.Quaternion().setFromUnitVectors(up, axis.normalize()),
    );
  }

  ring(c: number, center: Point, radius: number, tube: number, sides = 16, vertical = false) {
    const g = unit("o" + sides + "/" + tube / radius, () => new T.TorusGeometry(1, tube / radius, 5, sides));
    this.part(g, c, center, [radius, radius, radius], vertical ? undefined : [Math.PI / 2, 0, 0]);
  }

  /** Profil tourné de bas en haut. Les coordonnées sont rayon, hauteur. */
  profile(c: number, x: number, y: number, z: number, points: number[][], depth = 1, sides = 12, rotation?: Point) {
    const g = new T.LatheGeometry(
      points.map(([r, h]) => new T.Vector2(r, h)),
      sides,
    );
    this.part(g, c, [x, y, z], [1, 1, depth], rotation);
  }

  build(bounds?: [Point, Point]) {
    const g = new T.BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new T.Int8BufferAttribute(this.normals, 3, true));
    g.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("aExt", new T.Uint8BufferAttribute(this.ext, 2));
    g.setAttribute("aAO", new T.Uint8BufferAttribute(this.ao, 1));
    g.setAttribute("aVoxS", new T.BufferAttribute(new Uint8Array(this.ao.length).fill(20), 1));
    if (this.cells.length) g.setAttribute("aCell", new T.Float32BufferAttribute(this.cells, 4));
    if (this.joints.length) g.setAttribute("aJoint", new T.Int8BufferAttribute(this.joints, 1));
    g.userData.exterior = this.indices.length;
    g.computeBoundingSphere();
    // L'enveloppe de navigation d'origine reste indépendante du détail sculpté.
    if (bounds) g.boundingBox = new T.Box3(new T.Vector3(...bounds[0]), new T.Vector3(...bounds[1]));
    else g.computeBoundingBox();
    return g;
  }

  variants(bounds: [Point, Point]) {
    const base = this.build(bounds);
    const vertices = this.tint;
    return (accent: number) => {
      const g = new T.BufferGeometry();
      g.setIndex(base.index);
      for (const [k, v] of Object.entries(base.attributes)) g.setAttribute(k, v);
      const attr = base.attributes.color.clone();
      const c = new T.Color(accent);
      for (const i of vertices) attr.setXYZ(i, c.r, c.g, c.b);
      g.setAttribute("color", attr);
      g.boundingBox = base.boundingBox!.clone();
      g.boundingSphere = base.boundingSphere!.clone();
      g.userData.exterior = base.userData.exterior;
      return g;
    };
  }
}
