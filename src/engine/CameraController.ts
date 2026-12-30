import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Obstacles } from "../three/obstacles.ts";
import type { CameraKey, CameraSettings, Target } from "./Scene.ts";

/** Interpolation cubique monotone : fluide, sans dépassement. */
function pchip(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;
  const d = (k: number) => (ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k]);
  const slope = (k: number) => {
    if (k <= 0 || k >= n - 1) return 0;
    const a = d(k - 1);
    const b = d(k);
    if (a * b <= 0) return 0;
    const h0 = xs[k] - xs[k - 1];
    const h1 = xs[k + 1] - xs[k];
    const w1 = 2 * h1 + h0;
    const w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const h = xs[i + 1] - xs[i];
  const s = (x - xs[i]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * slope(i) + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * h * slope(i + 1)
  );
}

export function hourTrack(times: readonly (readonly [number, number])[]) {
  if (!times.length || times.some(([u], i) => i > 0 && u <= times[i - 1][0])) {
    throw new Error("La courbe horaire exige au moins une clé et une progression strictement croissante.");
  }
  const keys = times.map(([u]) => u);
  const hours = times.map(([, hour]) => hour);
  return (u: number) => pchip(keys, hours, u);
}

function trajectory(keys: readonly CameraKey[], defaultFov: number) {
  const KU = keys.map((k) => k.u);
  const track = (f: (k: CameraKey) => number) => {
    const ys = keys.map(f);
    return (u: number) => pchip(KU, ys, u);
  };
  return {
    px: track((k) => k.p[0]),
    py: track((k) => k.p[1]),
    pz: track((k) => k.p[2]),
    tx: track((k) => k.t[0]),
    ty: track((k) => k.t[1]),
    tz: track((k) => k.t[2]),
    hw: track((k) => k.hw),
    fov: track((k) => k.fov ?? defaultFov),
  };
}

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  readonly orbit: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly pointer = new THREE.Vector2();
  readonly tgt = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly track: ReturnType<typeof trajectory>;
  private w = 1;
  private h = 1;
  private hw: number;
  private fov: number;
  private v1 = new THREE.Vector3();
  calm = false;
  dragging = false;
  explore = false;
  private cameraOffset = new THREE.Vector3();
  private goalTarget = new THREE.Vector3();
  private shift = new THREE.Vector2();
  private shiftGoal = new THREE.Vector2();
  private pointerS = new THREE.Vector2();
  private dragYaw = 0;
  private flight: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; k: number; d: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly config: CameraSettings,
    keys: readonly CameraKey[],
    private readonly obstacles: Obstacles,
  ) {
    if (!keys.length || keys.some((key, i) => i > 0 && key.u <= keys[i - 1].u)) {
      throw new Error("La trajectoire exige au moins une clé et une progression strictement croissante.");
    }
    this.camera = new THREE.PerspectiveCamera(config.defaultFov, 1, config.near, config.far);
    this.orbit = this.camera.clone();
    this.track = trajectory(keys, config.defaultFov);
    this.pos.set(...keys[0].p);
    this.tgt.set(...keys[0].t);
    this.hw = keys[0].hw;
    this.fov = keys[0].fov ?? config.defaultFov;
    this.controls = new OrbitControls(this.orbit, canvas);
    this.controls.enabled = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.rotateSpeed = 0.68;
    this.controls.zoomSpeed = 0.78;
    [this.controls.minDistance, this.controls.maxDistance] = this.config.orbitRadius;
    [this.controls.minPolarAngle, this.controls.maxPolarAngle] = this.config.orbitPolar;
    this.controls.zoomToCursor = false;
    canvas.style.touchAction = "pan-y";
  }

  get flying() { return !!this.flight; }

  cancelFlight() {
    if (!this.flight) return;
    this.flight = null;
    this.controls.enabled = true;
  }

  dragBy(dx: number) {
    if (!this.explore) this.dragYaw = THREE.MathUtils.clamp(this.dragYaw - dx * 0.0025, -0.35, 0.35);
  }

  resize(width: number, height: number) {
    this.w = width;
    this.h = height;
    this.orbit.aspect = this.camera.aspect = this.w / this.h;
    this.orbit.updateProjectionMatrix();
  }

  snap(u: number) {
    this.goal(u, this.pos, this.tgt);
    this.shift.copy(this.shiftGoal);
  }

  setShift(x: number, y: number) {
    this.shiftGoal.set(x, y);
  }
  setExplore(on: boolean) {
    if (on === this.explore) return;
    this.explore = on;
    if (on) {
      this.dragYaw = 0;
      this.resetView();
    } else {
      this.flight = null;
      this.controls.enabled = false;
      this.obstacles.resetLift();
      this.pos.copy(this.camera.position);
      this.tgt.copy(this.controls.target);
    }
  }
  resetView() {
    const reset = this.config.reset;
    const position = this.w / this.h < reset.portraitAspect ? reset.portrait : reset.landscape;
    this.fly(new THREE.Vector3(...position), new THREE.Vector3(...reset.target), 1.5);
  }

  focus(p: Target) {
    const tan = Math.tan(THREE.MathUtils.degToRad(this.config.exploreFov / 2)) * (this.w / this.h);
    const dir = p.view.clone().sub(p.look);
    const need = p.hw / tan;
    if (need > dir.length()) dir.setLength(Math.min(need, dir.length() * 1.9));
    this.fly(p.look.clone().add(dir), p.look.clone(), 1.5);
  }
  /** Déplacement au clavier en exploration. */
  nudge(yaw: number, zoom: number) {
    if (!this.explore || this.flight) return;
    const o = this.orbit.position.clone().sub(this.controls.target);
    o.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    o.setLength(THREE.MathUtils.clamp(o.length() * zoom, this.controls.minDistance, this.controls.maxDistance));
    this.orbit.position.copy(this.controls.target).add(o);
  }
  private fly(p: THREE.Vector3, t: THREE.Vector3, d: number) {
    this.controls.enabled = false;
    this.orbit.position.copy(this.camera.position);
    this.obstacles.resetLift();
    this.flight = {
      p0: this.camera.position.clone(),
      t0: this.tgt.clone(),
      p1: p,
      t1: t,
      k: 0,
      d: this.calm ? 0.01 : d,
    };
  }

  private goal(u: number, p: THREE.Vector3, t: THREE.Vector3) {
    p.set(this.track.px(u), this.track.py(u), this.track.pz(u));
    t.set(this.track.tx(u), this.track.ty(u), this.track.tz(u));
    this.hw = this.track.hw(u);
    const base = this.track.fov(u);
    // Cadre étroit : on élargit le champ, puis on recule.
    const aspect = this.w / this.h;
    const d = p.distanceTo(t);
    const need = Math.atan(this.hw / d / aspect);
    const half = THREE.MathUtils.degToRad(base / 2);
    const cap = THREE.MathUtils.degToRad(this.config.maxHalfFov);
    const useHalf = Math.min(cap, Math.max(half, need));
    const k = Math.tan(need) / Math.tan(useHalf);
    if (k > 1) {
      const x0 = p.x;
      const y0 = p.y;
      p.sub(t).multiplyScalar(k).add(t);
      // La correction latérale est facultative et fournie par le décor.
      const { aisle } = this.config;
      if (aisle) {
        const w = THREE.MathUtils.smoothstep(u, ...aisle.entry) * (1 - THREE.MathUtils.smoothstep(u, ...aisle.exit));
        if (w > 0) {
          const x = THREE.MathUtils.clamp(x0, ...aisle.x);
          const y = y0 + (k - 1) * aisle.rise;
          const dz = Math.sqrt(Math.max(aisle.minZDistanceSquared, (d * k) ** 2 - (x - t.x) ** 2 - (y - t.y) ** 2));
          p.set(THREE.MathUtils.lerp(p.x, x, w), THREE.MathUtils.lerp(p.y, y, w), THREE.MathUtils.lerp(p.z, t.z + dz, w));
        }
      }
    }
    this.fov = THREE.MathUtils.radToDeg(useHalf * 2);
  }

  update(u: number, dt: number, ease: number, low: boolean) {
    const cam = this.camera;
    const orbit = this.orbit;
    this.shift.lerp(this.shiftGoal, ease * 0.7);
    if (this.explore) {
      this.fov += (this.config.exploreFov - this.fov) * ease;
      if (this.flight) {
        const f = this.flight;
        f.k = Math.min(1, f.k + dt / f.d);
        const e = f.k < 0.5 ? 4 * f.k ** 3 : 1 - (-2 * f.k + 2) ** 3 / 2;
        orbit.position.lerpVectors(f.p0, f.p1, e);
        orbit.position.y += Math.sin(e * Math.PI) * 12;
        this.controls.target.lerpVectors(f.t0, f.t1, e);
        orbit.lookAt(this.controls.target);
        if (f.k >= 1) {
          this.flight = null;
          this.controls.enabled = true;
        }
      } else {
        this.controls.enabled = true;
        this.controls.dampingFactor = this.calm ? 1 : 1 - Math.exp(-dt * 6);
        this.controls.update(dt);
        const t = this.controls.target;
        const bounds = this.config.orbitTargetBounds;
        t.set(THREE.MathUtils.clamp(t.x, ...bounds.x), THREE.MathUtils.clamp(t.y, ...bounds.y), THREE.MathUtils.clamp(t.z, ...bounds.z));
      }
      this.tgt.copy(this.controls.target);
      if (this.flight || this.calm) this.pos.copy(orbit.position);
      else this.pos.lerp(orbit.position, 1 - Math.exp(-dt * 22));
      cam.position.copy(this.pos);
      this.obstacles.protect(cam.position, this.tgt, dt, true);
      cam.lookAt(this.tgt);
      return;
    }
    const gp = this.v1;
    const gt = this.goalTarget;
    const previousFov = this.fov;
    this.goal(u, gp, gt);
    if (!this.calm) this.fov = THREE.MathUtils.lerp(previousFov, this.fov, ease);
    const settle = this.calm ? 1 : 1 - Math.exp(-dt * 7);
    this.pos.lerp(gp, settle);
    this.tgt.lerp(gt, settle);
    if (!this.dragging) this.dragYaw *= Math.exp(-dt * 2.4);
    this.pointerS.lerp(this.pointer, Math.min(1, dt * 3));
    const o = this.cameraOffset.copy(this.pos).sub(this.tgt);
    const amp = this.calm || low ? 0 : 0.045;
    o.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.dragYaw - this.pointerS.x * amp);
    o.y -= this.pointerS.y * o.length() * amp * 0.5;
    cam.position.copy(this.tgt).add(o);
    this.obstacles.protect(cam.position, this.tgt, dt, false);
    this.controls.target.copy(this.tgt);
    cam.lookAt(this.tgt);
  }

  project() {
    const cam = this.camera;
    cam.fov = this.fov;
    cam.setViewOffset(this.w, this.h, -this.shift.x * this.w, this.shift.y * this.h, this.w, this.h);
    cam.updateMatrixWorld();
  }
}
