import * as THREE from "three";
import { Quality, type Profile } from "../three/quality.ts";
import { diagnosticsEnabled, FrameTimes, type Effect } from "../three/diagnostics.ts";
import { Obstacles } from "../three/obstacles.ts";
import { createUniforms } from "../library/materials/surfaces.ts";
import { CameraController, hourTrack } from "./CameraController.ts";
import { Interactions, type PinState } from "./Interactions.ts";
import { Lighting } from "./Lighting.ts";
import { Renderer } from "./Renderer.ts";
import { Wind } from "./Wind.ts";
import { Weather } from "./Weather.ts";
import type { SceneDefinition, SceneFrame, SceneRuntime, SnowLevel } from "./Scene.ts";

/** Une instance possède un canvas, une scène et une boucle de rendu. */
export class Engine<Id extends string, Runtime extends SceneRuntime<Id> = SceneRuntime<Id>> {
  readonly scene = new THREE.Scene();
  readonly quality: Quality;
  readonly disabled = new Set<Effect>();
  readonly view: CameraController;
  readonly pipeline: Renderer;
  readonly runtime: Runtime;
  private readonly obstacles: Obstacles;
  private readonly inputs: Interactions<Id>;
  private readonly lighting: Lighting;
  private readonly weather?: Weather;
  private readonly wind?: Wind;
  private readonly shared = createUniforms();
  private readonly dynamic = new Set<THREE.Object3D>();
  private readonly timeAt: (u: number) => number;
  private readonly cleanups: (() => void)[] = [];
  private readonly timings = diagnosticsEnabled ? new FrameTimes() : null;
  private readonly state: SceneFrame<Id>;
  private phase: "new" | "loading" | "ready" | "disposed" = "new";
  private raf = 0;
  private last = 0;
  private cpu = 0;
  private active = true;
  private lost = false;
  private shadowHour = 0;
  private shadowSnow = 0;
  private uGoal = 0;
  private manualHours: number | null = null;
  private w = 1;
  private h = 1;

  onPick: (id: Id) => void = () => {};
  onFrame: (hours: number, u: number) => void = () => {};
  onPins: ((pins: PinState<Id>[]) => void) | null = null;
  onStats?: (lines: string[]) => void;
  onContext?: (lost: boolean) => void;

  get camera() { return this.view.camera; }
  get controls() { return this.view.controls; }
  get renderer() { return this.pipeline.renderer; }
  get pickables() { return this.inputs.targets; }
  get u() { return this.state.u; }

  constructor(private readonly canvas: HTMLCanvasElement, definition: SceneDefinition<Id, Runtime>) {
    const { settings } = definition;
    this.quality = new Quality(settings.profileKey);
    this.timeAt = hourTrack(settings.times);
    const { environment } = settings;
    this.lighting = new Lighting(this.scene, environment);
    this.obstacles = new Obstacles(settings.camera.margins);
    this.state = {
      dt: 0, ease: 0, time: 0, frame: 0, u: 0, hours: settings.times[0][1],
      night: 0, wind: 0, calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
      explore: false, focused: null,
    };
    if (environment.wind) this.wind = new Wind(environment.wind);
    if (environment.snow) this.weather = new Weather(this.scene, this.shared, environment.snow);
    else this.shared.uSnow.value = 0;
    this.view = new CameraController(canvas, settings.camera, settings.keys, this.obstacles);
    this.view.calm = this.state.calm;
    this.inputs = new Interactions(canvas, this.view, this.obstacles);
    try {
      this.pipeline = new Renderer(canvas, this.scene, this.camera, this.quality, this.disabled);
      this.runtime = definition.create({
        scene: this.scene, camera: this.camera, target: this.view.tgt,
        obstacles: this.obstacles, quality: this.quality, disabled: this.disabled,
        uniforms: this.shared, dynamic: this.dynamic, targets: this.inputs.targets,
        addPick: this.inputs.addPick.bind(this.inputs),
        invalidateShadows: () => { this.renderer.shadowMap.needsUpdate = true; },
      });
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  async initialize(signal: AbortSignal) {
    if (this.phase !== "new") throw new Error("Cette instance ne peut pas être initialisée deux fois.");
    this.phase = "loading";
    try {
      signal.throwIfAborted();
      let start = performance.now();
      for (const _ of this.buildScene(signal)) {
        signal.throwIfAborted();
        if (performance.now() - start < 12) continue;
        const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
        if (scheduler?.yield) await scheduler.yield();
        else await new Promise<void>(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
        this.checkLoading();
        start = performance.now();
      }
      signal.throwIfAborted();
      this.checkLoading();
      if (this.renderer.getContext().isContextLost?.()) throw new Error("Contexte WebGL perdu au démarrage");
      this.bind();
      this.configure();
      this.phase = "ready";
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private checkLoading() {
    if (this.phase !== "loading") throw new DOMException("Initialisation interrompue", "AbortError");
  }

  private *buildScene(signal: AbortSignal) {
    this.lighting.build(this.quality.settings.shadows);
    yield* this.runtime.build(signal);
    this.weather?.build();
    this.scene.updateMatrixWorld(true);
    if (this.lighting.sky) this.dynamic.add(this.lighting.sky);
    for (const target of this.pickables.values()) this.dynamic.add(target.obj);
    this.scene.traverse(obj => {
      if (obj instanceof THREE.Mesh && !this.dynamic.has(obj)) obj.matrixAutoUpdate = false;
    });
  }

  setQuality(profile: Profile) {
    this.quality.select(profile);
    this.configure();
  }

  toggleEffect(effect: Effect, enabled: boolean) {
    if (enabled) this.disabled.delete(effect);
    else this.disabled.add(effect);
    this.configure();
  }

  private configure() {
    this.pipeline.configure(this.lighting.sun);
    const settings = this.quality.settings;
    this.shared.uAO.value = this.disabled.has("ao") ? 0 : settings.ao;
    this.runtime.configure?.();
    this.weather?.configure(settings.snow, !this.disabled.has("snow"));
    this.resize();
    this.applyLight();
  }

  private bind() {
    const on = (target: EventTarget, name: string, handler: EventListener) => {
      target.addEventListener(name, handler);
      this.cleanups.push(() => target.removeEventListener(name, handler));
    };
    on(window, "resize", () => this.resize());
    this.inputs.bind((point, id) => {
      this.runtime.tap?.(point, id);
      if (id !== null) this.onPick(id);
    }, dx => this.wind?.blow(dx));
    on(document, "visibilitychange", () => {
      if (document.hidden) this.stop();
      else this.start();
    });
    on(this.canvas, "webglcontextlost", event => {
      event.preventDefault();
      this.lost = true;
      this.stop();
      this.onContext?.(true);
    });
    on(this.canvas, "webglcontextrestored", () => {
      this.lost = false;
      this.pipeline.restore();
      this.configure();
      this.onContext?.(false);
      this.start();
    });
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    on(reduced, "change", () => { this.view.calm = this.state.calm = reduced.matches; });
  }

  setScroll(u: number) { this.uGoal = u; }
  snap() {
    this.state.u = this.uGoal;
    this.view.snap(this.u);
    this.state.hours = this.timeAt(this.u);
  }
  setShift(x: number, y: number) { this.view.setShift(x, y); }
  setHours(h: number | null) { this.manualHours = h; }
  getHours() { return this.state.hours; }
  setSnow(level: SnowLevel) {
    if (this.weather) this.weather.snowLevel = level;
  }
  setExplore(on: boolean) {
    if (on === this.state.explore) return;
    this.view.setExplore(on);
    this.state.explore = on;
    this.state.focused = null;
    this.renderer.shadowMap.needsUpdate = true;
    this.canvas.style.touchAction = on ? "none" : "pan-y";
    this.canvas.style.cursor = on ? "grab" : "";
    if (!on) this.manualHours = null;
  }
  resetView() {
    this.state.focused = null;
    this.view.resetView();
  }
  focus(id: Id | null) {
    if (id === null) {
      this.state.focused = null;
      return;
    }
    const target = this.pickables.get(id);
    if (!target || !this.state.explore) return;
    this.state.focused = id;
    this.view.focus(target);
  }
  nudge(yaw: number, zoom: number) { this.view.nudge(yaw, zoom); }

  capture(): HTMLCanvasElement {
    this.render();
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    out.getContext("2d")!.drawImage(this.canvas, 0, 0);
    return out;
  }

  resize() {
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.pipeline.resize(this.w, this.h);
    this.view.resize(this.w, this.h);
    this.inputs.resize(this.w, this.h);
    this.runtime.resize?.(this.h * this.pipeline.dpr);
  }

  setActive(active: boolean) {
    this.active = active;
    if (active) this.start();
    else this.stop();
  }

  start() {
    if (this.phase !== "ready" || this.raf || !this.active || document.hidden || this.lost) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const raw = Math.max(0, now - this.last);
      const dt = Math.min(0.06, raw / 1000);
      this.last = now;
      const moving = this.view.flying || this.view.dragging || Math.abs(this.uGoal - this.u) > 0.015;
      const begin = performance.now();
      const { timer } = this.pipeline;
      if (this.quality.observe(raw, moving, this.cpu, timer.ms)) this.configure();
      this.step(dt);
      if (this.timings || (this.quality.profile === "auto" && this.state.frame % 30 === 0)) timer.begin();
      this.render();
      timer.end();
      this.cpu = performance.now() - begin;
      const stats = this.timings?.record(raw, now);
      if (stats) this.report(stats);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  dispose() {
    if (this.phase === "disposed") return;
    this.phase = "disposed";
    this.stop();
    this.cleanups.splice(0).forEach(remove => remove());
    this.controls.dispose();
    const materials = new Set<THREE.Material>();
    const geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) {
        for (const material of [mesh.material].flat()) materials.add(material);
      }
      if (mesh.customDepthMaterial) materials.add(mesh.customDepthMaterial);
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    });
    this.runtime?.dispose();
    this.inputs.dispose();
    this.dynamic.clear();
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    this.scene.clear();
    this.lighting.sun.shadow.dispose();
    this.pipeline?.dispose();
  }

  private report(times: string[]) {
    const { memory, render, programs } = this.renderer.info;
    const { timer, composer, samples, dpr, bloomPass } = this.pipeline;
    const gpu = timer.ms?.toFixed(1) ?? "n.d.";
    const materials = new Set();
    this.scene.traverse(obj => {
      const material = (obj as THREE.Mesh).material;
      if (material) materials.add(material);
    });
    const aa = composer ? samples + "× HDR" : "canvas";
    const details = [this.weather && `${this.weather.count()} flocons`, this.runtime.stats?.()].filter(Boolean);
    this.onStats?.([
      ...times,
      `CPU ${this.cpu.toFixed(1)} ms · GPU ${gpu} ms`,
      `${render.calls} appels · ${render.triangles} triangles`,
      `${memory.geometries} géom. · ${materials.size} mat. · ${memory.textures} textures · ${programs?.length} shaders`,
      `DPR ${devicePixelRatio} → ${dpr.toFixed(2)} · ${this.quality.profile} (${this.quality.level})`,
      `${this.w}×${this.h} CSS → ${this.canvas.width}×${this.canvas.height} px`,
      ...(details.length ? [details.join(" · ")] : []),
      `AA ${aa} · Bloom ${bloomPass?.enabled ? "oui" : "non"} · Ombres ${this.renderer.shadowMap.enabled ? this.lighting.sun.shadow.mapSize.x : "non"}`,
    ]);
  }

  private applyLight() {
    const { hours } = this.state;
    const night = this.lighting.update(hours);
    this.state.night = night;
    this.pipeline.grade(hours, night);
    this.weather?.tint(night);
    this.shared.uGlow.value = 0.18 + night * 1.02;
    this.runtime.light?.(night);
  }

  private step(dt: number) {
    const s = this.state;
    s.dt = dt;
    s.time += dt;
    this.shared.uTime.value = s.time;
    s.ease = 1 - Math.exp(-dt * (s.calm ? 30 : 5.5));
    const previous = s.u;
    s.u += (this.uGoal - s.u) * s.ease;
    const hTarget = this.manualHours ?? this.timeAt(s.u);
    s.hours += (hTarget - s.hours) * Math.min(1, s.ease * 1.2);
    this.applyLight();
    s.wind = this.wind?.update(dt, this.weather?.snowLevel) ?? 0;
    this.weather?.update(dt, s.u - previous, s.ease, s.calm, this.quality.settings.snow, s.wind);
    this.runtime.beforeCamera?.(s);
    this.view.update(s.u, dt, s.ease, this.quality.level < 2);
    this.runtime.afterCamera?.(s);
    this.onFrame(s.hours, s.u);
  }

  private render() {
    this.view.project();
    this.lighting.follow(this.camera);
    this.weather?.follow(this.camera);
    const s = this.state;
    s.frame++;
    this.renderer.info.reset();
    const moving = !s.calm || Math.abs(this.uGoal - s.u) > 0.0001 ||
      Math.abs(s.hours - this.shadowHour) > 0.001 || Math.abs(this.shared.uSnow.value - this.shadowSnow) > 0.01;
    if (s.frame < 4 || (moving && (this.quality.level >= 2 || s.frame % 2 === 0))) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowHour = s.hours;
      this.shadowSnow = this.shared.uSnow.value;
    }
    this.pipeline.draw();
    this.inputs.update(s.time, !this.disabled.has("pins"), this.onPins);
  }
}
