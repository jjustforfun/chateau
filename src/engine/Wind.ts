import { MathUtils } from "three";
import type { SnowLevel, WindSettings } from "./Environment.ts";

export class Wind {
  speed = 0;
  private gust = 0;

  constructor(private readonly config: WindSettings) {}

  blow(dx: number) {
    this.gust = MathUtils.clamp(this.gust + dx * (this.config.dragGust ?? 0), -16, 16);
  }

  update(dt: number, snowLevel: SnowLevel | undefined) {
    const speeds = this.config.snowSpeeds;
    const target = speeds && snowLevel !== undefined ? speeds[snowLevel] : this.config.speed;
    this.gust *= Math.exp(-dt * 2.2);
    this.speed += (target + this.gust - this.speed) * Math.min(1, dt * 2);
    return this.speed;
  }
}
