import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "../library/geometry/noise.ts";
import type { SceneUniforms } from "../library/materials/surfaces.ts";
import type { SnowLevel, SnowSettings } from "./Environment.ts";

export class Weather {
  private snowMat?: THREE.ShaderMaterial;
  private snowMeshes: THREE.Mesh[] = [];
  private snowBatches: ((density: number, fraction: number) => void)[] = [];
  private fall = 0;
  private windX = 0;
  private density: number;
  private visible = true;
  snowLevel: SnowLevel;
  private c1 = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly shared: SceneUniforms,
    private readonly config: SnowSettings,
  ) {
    this.snowLevel = config.initialLevel;
    this.density = config.density[config.initialLevel];
  }

  build() {
    if (this.config.particles === false) return;
    const n = 3400;
    this.snowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCam: { value: new THREE.Vector3() },
        uFall: { value: 0 },
        uWind: { value: 0 },
        uTime: this.shared.uTime,
        uStretch: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: `
        attribute vec4 aSeed; attribute float aSize;
        uniform vec3 uCam; uniform float uFall; uniform float uWind; uniform float uTime; uniform float uStretch;
        varying float vA; varying vec3 vN;
        mat3 rotX(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
        mat3 rotY(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
        void main(){
          vec3 B = vec3(260., 170., 260.);
          vec3 p = aSeed.xyz * B;
          float sp = .55 + aSeed.w * .9;
          p.y -= uFall * sp;
          p.x += uWind * (.6 + aSeed.w) + sin(uTime*.7 + aSeed.x*50.) * 2.6;
          p.z += cos(uTime*.55 + aSeed.z*50.) * 2.6;
          vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
          vec3 c = uCam + fwd * 95.;
          p = mod(p - c + B*.5, B) - B*.5 + c;
          float dist = distance(p, uCam);
          float near = smoothstep(24., 68., dist);
          float ground = smoothstep(0.3, 2.6, p.y);
          float a = uTime * (.6 + aSeed.w*1.6) + aSeed.y * 40.;
          vec3 q = rotY(a) * rotX(a*.8) * (position * aSize * near * ground);
          q.y *= 1. + uStretch;
          vN = rotY(a) * rotX(a*.8) * normal;
          vec4 w = vec4(p + q, 1.);
          vA = near * ground * (1. - smoothstep(170., 235., dist));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `varying float vA; varying vec3 vN; uniform vec3 uTint;
        void main(){ float l = .82 + .18 * normalize(vN).y; gl_FragColor = vec4(uTint * l, vA * .94);
          #include <colorspace_fragment>
        }`,
    });
    const material = this.snowMat;
    const make = (base: THREE.BufferGeometry, count: number, s0: number, s1: number, seed: number) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.setAttribute("position", base.getAttribute("position"));
      g.setAttribute("normal", base.getAttribute("normal"));
      const sd = new Float32Array(count * 4);
      const sz = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 4; k++) sd[i * 4 + k] = hash(i, k, seed);
        sz[i] = s0 + hash(i, 9, seed) * (s1 - s0);
      }
      // Conserver le sous-ensemble de chaque profil puis le trier par
      // seuil. Seule la longueur dessinée change avec la météo.
      const seeds = new THREE.InstancedBufferAttribute(new Float32Array(sd.length), 4);
      const sizes = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
      g.setAttribute("aSeed", seeds);
      g.setAttribute("aSize", sizes);
      const thresholds = new Float64Array(count);
      const threshold = (i: number) => (sd[i * 4 + 3] * 7.13 + sd[i * 4]) % 1;
      let limit = 0;
      this.snowBatches.push((density, fraction) => {
        if (limit !== Math.round(count * fraction)) {
          limit = Math.round(count * fraction);
          const order = Array.from({ length: limit }, (_, i) => i).sort((a, b) => threshold(a) - threshold(b));
          order.forEach((i, j) => {
            thresholds[j] = threshold(i);
            seeds.setXYZW(j, sd[i * 4], sd[i * 4 + 1], sd[i * 4 + 2], sd[i * 4 + 3]);
            sizes.setX(j, sz[i]);
          });
          seeds.needsUpdate = sizes.needsUpdate = true;
        }
        let lo = 0, hi = limit;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (thresholds[mid] <= density) lo = mid + 1;
          else hi = mid;
        }
        g.instanceCount = lo;
      });
      const m = new THREE.Mesh(g, material);
      m.frustumCulled = false;
      m.renderOrder = 8;
      this.scene.add(m);
      this.snowMeshes.push(m);
    };
    make(new THREE.OctahedronGeometry(.5), n, 0.22, 0.58, 1);
    // Cristaux à six branches
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const bar = new THREE.BoxGeometry(2.2, 0.2, 0.2);
      bar.rotateZ((k * Math.PI) / 3);
      parts.push(bar);
      for (const s of [-1, 1])
        for (const r of [-1, 1]) {
          const twig = new THREE.BoxGeometry(0.55, 0.16, 0.16);
          twig.translate(0.27, 0, 0);
          twig.rotateZ((r * Math.PI) / 3);
          twig.translate(0.55, 0, 0);
          twig.rotateZ((k * Math.PI) / 3 + (s < 0 ? Math.PI : 0));
          parts.push(twig);
        }
    }
    make(mergeGeometries(parts), 170, 0.28, 0.64, 2);
  }

  configure(fraction: number, visible: boolean) {
    this.visible = visible;
    if (visible) for (const update of this.snowBatches) update(this.density, fraction);
    for (const mesh of this.snowMeshes) mesh.visible = visible;
  }

  tint(night: number) {
    this.snowMat?.uniforms.uTint.value.setRGB(1, 1, 1).lerp(this.c1.setHex(0xbfd6f5), night * 0.4);
  }

  follow(cam: THREE.Camera) {
    if (this.visible) this.snowMat?.uniforms.uCam.value.copy(cam.position);
  }

  count() {
    return this.snowMeshes.reduce((n, m) => n + (m.visible ? (m.geometry as THREE.InstancedBufferGeometry).instanceCount : 0), 0);
  }

  update(dt: number, du: number, ease: number, calm: boolean, fraction: number, wind: number) {
    const L = this.snowLevel;
    const cover = this.config.cover[L];
    this.shared.uSnow.value += (cover - this.shared.uSnow.value) * Math.min(1, dt * 0.9);
    if (!this.snowMat) return;
    const dens = this.config.density[L];
    this.density += (dens - this.density) * ease * 0.6;
    this.windX += wind * dt * (calm ? 0.2 : 1);
    const speed = (calm ? this.config.calmFallSpeed : this.config.fallSpeed[L]) + (calm ? 0 : Math.min(16, (Math.abs(du) / Math.max(dt, 0.001)) * 12));
    this.fall += speed * dt;
    const su = this.snowMat.uniforms;
    su.uFall.value = this.fall;
    su.uWind.value = this.windX;
    if (this.visible) for (const update of this.snowBatches) update(this.density, fraction);
    su.uStretch.value += (Math.min(2.2, speed / 50) * (speed > 30 ? 1 : 0) - su.uStretch.value) * Math.min(1, dt * 5);
  }
}
