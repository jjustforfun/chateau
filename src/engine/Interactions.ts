import * as THREE from "three";
import type { CameraController } from "./CameraController.ts";
import type { Target } from "./Scene.ts";
import type { Obstacles } from "../three/obstacles.ts";

function isVisible(object: THREE.Object3D) {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

export interface PinState<Id extends string> {
  id: Id;
  x: number;
  y: number;
  depth: number;
  visible: boolean;
}

export class Interactions<Id extends string> {
  readonly targets = new Map<Id, Target>();
  private proxies: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  private ray = new THREE.Raycaster();
  private point = new THREE.Vector2();
  private projected = new THREE.Vector3();
  private hover = new THREE.Vector2();
  private hoverPending = false;
  private lastPins = -1;
  private drag = { x: 0, y: 0, moved: 0, on: false };
  private w = 1;
  private h = 1;
  private cleanups: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly view: CameraController,
    private readonly obstacles: Obstacles,
  ) {}

  addPick(
    id: Id, obj: THREE.Object3D, anchor: THREE.Vector3,
    view: readonly [number, number, number], look: readonly [number, number, number],
    hw: number, size: readonly [number, number, number] | null,
  ) {
    if (this.targets.has(id)) throw new Error(`Cible déjà enregistrée : ${id}`);
    this.targets.set(id, { obj, anchor, view: new THREE.Vector3(...view), look: new THREE.Vector3(...look), hw });
    if (!size) return;
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    proxy.position.set(obj.position.x, size[1] / 2, obj.position.z);
    proxy.visible = false;
    proxy.updateMatrixWorld();
    proxy.userData.id = id;
    this.proxies.push(proxy);
  }

  resize(width: number, height: number) {
    this.w = width;
    this.h = height;
  }

  bind(tap: (point: THREE.Vector3, id: Id | null) => void, gust: (dx: number) => void) {
    const on = (target: EventTarget, name: string, handler: (e: PointerEvent) => void) => {
      target.addEventListener(name, handler as EventListener);
      this.cleanups.push(() => target.removeEventListener(name, handler as EventListener));
    };
    const { canvas, view, drag } = this;
    const local = new THREE.Vector2();
    const locate = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      local.set((e.clientX - rect.left) * (this.w / rect.width), (e.clientY - rect.top) * (this.h / rect.height));
      return true;
    };
    on(window, "pointermove", e => {
      if (!locate(e)) return;
      const nx = (local.x / this.w) * 2 - 1;
      gust(nx - view.pointer.x);
      view.pointer.set(nx, (local.y / this.h) * 2 - 1);
      if (drag.on) {
        const dx = e.clientX - drag.x;
        drag.moved += Math.abs(dx) + Math.abs(e.clientY - drag.y);
        drag.x = e.clientX;
        drag.y = e.clientY;
        view.dragBy(dx);
      } else if (e.target === canvas && e.pointerType === "mouse") {
        this.hover.copy(local);
        this.hoverPending = true;
      }
    });
    on(canvas, "pointerdown", e => {
      this.hoverPending = false;
      if (!e.isPrimary) {
        drag.moved = Infinity;
        return;
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved = 0;
      view.dragging = drag.on = true;
      view.cancelFlight();
    });
    on(window, "pointerup", e => {
      const was = drag.on;
      view.dragging = drag.on = false;
      if (!was || drag.moved >= 8 || e.target !== canvas || e.button !== 0) return;
      if (!locate(e)) return;
      const hit = this.hit(local.x, local.y);
      if (hit) tap(hit.point.clone(), hit.id);
      else {
        const { origin, direction } = this.ray.ray;
        const distance = direction.y < -0.02 ? Math.min(-origin.y / direction.y, 260) : 220;
        tap(origin.clone().addScaledVector(direction, distance), null);
      }
    });
    on(window, "pointercancel", () => { view.dragging = drag.on = false; });
  }

  private hit(x: number, y: number) {
    const { camera } = this.view;
    this.ray.setFromCamera(this.point.set((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), camera);
    const hit = this.ray.intersectObjects(this.proxies, false).find(k => {
      const item = this.targets.get(k.object.userData.id);
      return item && isVisible(item.obj) && k.distance > 6 && !this.obstacles.blocked(camera.position, k.point, item.obj);
    });
    return hit ? { id: hit.object.userData.id as Id, point: hit.point } : null;
  }

  update(time: number, enabled: boolean, onPins: ((pins: PinState<Id>[]) => void) | null) {
    if (this.hoverPending) {
      this.hoverPending = false;
      this.canvas.style.cursor = this.hit(this.hover.x, this.hover.y) ? "pointer" : this.view.explore ? "grab" : "";
    }
    if (!onPins || time - this.lastPins < 1 / 30) return;
    this.lastPins = time;
    const { camera } = this.view;
    const pins: PinState<Id>[] = [];
    this.targets.forEach((p, id) => {
      const v = this.projected.copy(p.anchor).project(camera);
      pins.push({
        id,
        x: (v.x * 0.5 + 0.5) * this.w,
        y: (-v.y * 0.5 + 0.5) * this.h,
        depth: camera.position.distanceTo(p.anchor),
        visible: enabled && v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.96
          && isVisible(p.obj) && !this.obstacles.blocked(camera.position, p.anchor, p.obj),
      });
    });
    onPins(pins);
  }

  dispose() {
    this.cleanups.forEach(remove => remove());
    this.cleanups.length = 0;
    for (const proxy of this.proxies) {
      proxy.geometry.dispose();
      proxy.material.dispose();
    }
    this.proxies.length = 0;
    this.targets.clear();
  }
}
