import type { Object3D, PerspectiveCamera, Scene, Vector3 } from "three";
import type { Obstacles } from "../three/obstacles.ts";
import type { Effect } from "../three/diagnostics.ts";
import type { Quality } from "../three/quality.ts";
import type { SceneUniforms } from "../library/materials/surfaces.ts";

import type { EnvironmentSettings } from "./Environment.ts";
export type { SnowLevel } from "./Environment.ts";

type Point = readonly [number, number, number];
type Range = readonly [number, number];

export interface CameraKey {
  u: number;
  p: Point;
  t: Point;
  hw: number;
  fov?: number;
}

export interface CameraSettings {
  near: number;
  far: number;
  defaultFov: number;
  maxHalfFov: number;
  exploreFov: number;
  orbitRadius: Range;
  orbitPolar: Range;
  margins: { floor: number; surface: number; roof: number; other: number };
  orbitTargetBounds: { x: Range; y: Range; z: Range };
  reset: { portraitAspect: number; portrait: Point; landscape: Point; target: Point };
  aisle?: { entry: Range; exit: Range; x: Range; rise: number; minZDistanceSquared: number };
}

export interface SceneSettings {
  profileKey: string;
  camera: CameraSettings;
  keys: readonly CameraKey[];
  times: readonly Range[];
  environment: EnvironmentSettings;
}

export interface Target {
  obj: Object3D;
  anchor: Vector3;
  view: Vector3;
  look: Vector3;
  hw: number;
}

export interface SceneContext<Id extends string> {
  scene: Scene;
  camera: PerspectiveCamera;
  target: Vector3;
  obstacles: Obstacles;
  quality: Quality;
  uniforms: SceneUniforms;
  disabled: ReadonlySet<Effect>;
  addPick(id: Id, obj: Object3D, anchor: Vector3, view: Point, look: Point, hw: number, size: Point | null): void;
  targets: ReadonlyMap<Id, Target>;
  dynamic: Set<Object3D>;
  invalidateShadows(): void;
}

/** Un objet réutilisé à chaque image. La cible et la caméra sont actualisées entre les deux passes. */
export interface SceneFrame<Id extends string> {
  dt: number;
  ease: number;
  time: number;
  frame: number;
  u: number;
  hours: number;
  night: number;
  wind: number;
  calm: boolean;
  explore: boolean;
  focused: Id | null;
}

export interface SceneRuntime<Id extends string> {
  build(signal: AbortSignal): Generator<void>;
  configure?(): void;
  light?(night: number): void;
  resize?(physicalHeight: number): void;
  beforeCamera?(frame: Readonly<SceneFrame<Id>>): void;
  afterCamera?(frame: Readonly<SceneFrame<Id>>): void;
  tap?(point: Vector3, id: Id | null): void;
  stats?(): string;
  dispose(): void;
}

export interface SceneDefinition<Id extends string, Runtime extends SceneRuntime<Id> = SceneRuntime<Id>> {
  settings: SceneSettings;
  create(context: SceneContext<Id>): Runtime;
}
