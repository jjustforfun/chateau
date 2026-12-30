import * as THREE from "three";
import { hash } from "../library/geometry/noise.ts";
import type { EnvironmentSettings } from "./Environment.ts";

export class Lighting {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  /** Rebond chaud renvoyé par le sol, à l'opposé du soleil (sans ombre) */
  private readonly bounce?: THREE.DirectionalLight;
  private lamps: THREE.PointLight[] = [];
  sky?: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private stars?: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private c1 = new THREE.Color();
  private c2 = new THREE.Color();
  private v1 = new THREE.Vector3();
  private readonly fog?: THREE.Fog;
  private readonly background?: THREE.Color;

  constructor(private readonly scene: THREE.Scene, private readonly settings: EnvironmentSettings) {
    const keys = settings.light;
    if (!keys.length || keys.some((key, i) => !Number.isFinite(key.h) || (i > 0 && key.h <= keys[i - 1].h))) {
      throw new Error("L’éclairage exige au moins une clé et des heures strictement croissantes.");
    }
    if (settings.fog !== false) {
      this.fog = new THREE.Fog(keys[0].fog, keys[0].fogNear, keys[0].fogFar);
      scene.fog = this.fog;
    }
    if (settings.sky === false) {
      this.background = new THREE.Color(keys[0].low);
      scene.background = this.background;
    }
    if (settings.bounce !== false) this.bounce = new THREE.DirectionalLight(0xffe3c0, 0);
  }

  build(shadowSize: number) {
    if (this.settings.sky !== false) this.buildSky();
    if (this.settings.stars !== false) this.buildStars();
    this.scene.add(this.hemi, this.sun, this.sun.target);
    // Rebond au sol : direction opposée au soleil, teinte chaude du terrain
    const target = this.settings.sun?.target ?? [10, 0, 8] as const;
    if (this.bounce) {
      this.scene.add(this.bounce, this.bounce.target);
      this.bounce.target.position.set(...target);
    }
    this.sun.castShadow = this.settings.sun?.shadows !== false;
    const s = this.sun.shadow;
    s.mapSize.setScalar(shadowSize);
    s.camera.left = -135;
    s.camera.right = 135;
    s.camera.top = 120;
    s.camera.bottom = -120;
    s.camera.near = 10;
    s.camera.far = 620;
    s.bias = -0.0004;
    // Limiter le décalage des ombres au contact du sol.
    s.normalBias = 0.18;
    s.radius = 1.7;
    this.sun.target.position.set(...target);

    for (const [x, y, z, c, k] of this.settings.lamps ?? []) {
      const l = new THREE.PointLight(c, 0, 95, 1.35);
      l.position.set(x, y, z);
      l.userData.k = k;
      this.lamps.push(l);
      this.scene.add(l);
    }
  }

  private buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        mid: { value: new THREE.Color() },
        low: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color(1, 1, 1) },
        uSunI: { value: 1 },
      },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
      fragmentShader: `varying vec3 d; uniform vec3 top; uniform vec3 mid; uniform vec3 low;
        uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSunI;
        void main(){ float h = normalize(d).y;
          vec3 c = mix(low, mid, smoothstep(-0.02, 0.22, h)); c = mix(c, top, smoothstep(0.16, 0.62, h));
          // Halo solaire : disque net + diffusion large, pour raccrocher le ciel à la lumière de scène
          float s = max(dot(normalize(d), uSunDir), 0.0);
          c += uSunCol * (pow(s, 700.0) * 2.4 + pow(s, 24.0) * 0.22 + pow(s, 4.0) * 0.07) * uSunI;
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  private buildStars() {
    const p: number[] = [];
    for (let i = 0; i < 420; i++) {
      const a = hash(i, 1) * Math.PI * 2;
      const e = 0.12 + hash(i, 2) * 1.2;
      p.push(Math.cos(a) * Math.cos(e) * 1800, Math.sin(e) * 1800, Math.sin(a) * Math.cos(e) * 1800);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    this.stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: 0xe6f0ff, size: 2.2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }),
    );
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  follow(cam: THREE.Camera) {
    this.sky?.position.copy(cam.position);
    this.stars?.position.copy(cam.position);
  }

  update(h: number) {
    const keys = this.settings.light;
    let i = 0;
    while (i < keys.length - 2 && h > keys[i + 1].h) i++;
    const a = keys[i];
    const b = keys[i + 1] ?? a;
    const k = a === b ? 0 : THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);
    const mix = (x: number, y: number) => x + (y - x) * k;
    const col = (x: number, y: number, out: THREE.Color) => out.copy(this.c1.setHex(x)).lerp(this.c2.setHex(y), k);

    col(a.sun, b.sun, this.sun.color);
    col(a.sky, b.sky, this.hemi.color);
    col(a.ground, b.ground, this.hemi.groundColor);
    this.sun.intensity = mix(a.si, b.si);
    this.hemi.intensity = mix(a.hi, b.hi);
    this.v1.set(mix(a.dir[0], b.dir[0]), mix(a.dir[1], b.dir[1]), mix(a.dir[2], b.dir[2])).normalize();
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.v1, 300);
    if (this.fog) {
      col(a.fog, b.fog, this.fog.color);
      this.fog.near = mix(a.fogNear, b.fogNear);
      this.fog.far = mix(a.fogFar, b.fogFar);
    }
    const night = mix(a.night, b.night);
    if (this.bounce) {
      const target = this.sun.target.position;
      this.bounce.color.copy(this.hemi.groundColor);
      this.bounce.intensity = this.sun.intensity * 0.16 * (1 - night * 0.55);
      this.bounce.position.set(target.x - this.v1.x * 170, target.y + 38, target.z - this.v1.z * 170);
    }
    if (this.sky) {
      const u = this.sky.material.uniforms;
      col(a.top, b.top, u.top.value);
      col(a.mid, b.mid, u.mid.value);
      col(a.low, b.low, u.low.value);
      const sky = this.settings.sky;
      const halo = sky === false ? 0 : sky?.halo ?? 1;
      u.uSunDir.value.copy(this.v1);
      u.uSunCol.value.copy(this.sun.color);
      u.uSunI.value = THREE.MathUtils.clamp(this.sun.intensity / 2.6, 0.06, 1.25) * (1 - night * 0.5) * halo;
    } else if (this.background) {
      col(a.low, b.low, this.background);
    }
    for (const l of this.lamps) l.intensity = night * 86 * l.userData.k;
    if (this.stars) {
      this.stars.material.opacity = Math.max(0, night - 0.45) * 1.7;
      this.stars.visible = night > 0.46;
    }
    return night;
  }
}
