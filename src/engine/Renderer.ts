import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GpuTimer, type Effect } from "../three/diagnostics.ts";
import type { Quality } from "../three/quality.ts";

// Le compositeur appelle setSize sur toutes ses passes, y compris au montage.
class ReducedBloom extends UnrealBloomPass {
  override setSize(width: number, height: number) {
    super.setSize(width * 0.6, height * 0.6);
  }
}

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  timer: GpuTimer;
  dpr = 1;
  samples = 0;
  private readonly maxSize: number;
  private readonly hdrSamples: number;
  composer: EffectComposer | null = null;
  bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly quality: Quality,
    private readonly disabled: ReadonlySet<Effect>,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    // ACES remplace Neutral : les hautes lumières de neige roulent en douceur
    // au lieu d'être tronquées, les couleurs gardent leur saturation au soleil.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.maxSize = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), this.renderer.capabilities.maxTextureSize);
    this.hdrSamples = gl.getExtension("EXT_color_buffer_float")
      ? Math.max(0, ...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES))
      : 0;
    this.timer = new GpuTimer(gl);
    this.renderer.info.autoReset = false;
  }

  // L'étalonnage et la conversion ACES/sRGB partagent la passe finale.
  private buildPost() {
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: this.samples,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(1);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new ReducedBloom(new THREE.Vector2(1, 1), 0.26, 0.35, 1.15);
    this.composer.addPass(this.bloomPass);
    const grade = {
      uniforms: {
        tDiffuse: { value: null },
        uSat: { value: 1.07 },
        uVig: { value: 0.2 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat; uniform float uVig; uniform vec3 uTint; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat) * uTint;
          vec2 d = vUv - 0.5;
          c *= 1.0 - uVig * smoothstep(0.32, 0.98, dot(d, d) * 2.4);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    };
    this.gradePass = new ShaderPass(grade);
    this.gradePass.needsSwap = false;
    this.composer.addPass(this.gradePass);
  }

  private disposePost() {
    this.composer?.passes.forEach(pass => pass.dispose());
    this.composer?.dispose();
    this.composer = this.bloomPass = this.gradePass = null;
  }

  configure(sun: THREE.DirectionalLight) {
    const settings = this.quality.settings;
    const shadow = sun.shadow;
    const size = Math.min(settings.shadows, this.maxSize);
    if (size !== shadow.mapSize.width) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.setScalar(size);
    }
    this.renderer.shadowMap.enabled = sun.castShadow && !this.disabled.has("shadows");
    this.renderer.shadowMap.needsUpdate = true;
    const hdr = settings.bloom && this.hdrSamples > 0 && !this.disabled.has("post");
    const samples = this.disabled.has("aa") ? 0 : Math.min(this.hdrSamples, settings.samples);
    if (!hdr || samples !== this.samples) this.disposePost();
    this.samples = samples;
    if (hdr && !this.composer) this.buildPost();
    if (this.bloomPass) this.bloomPass.enabled = !this.disabled.has("bloom");
  }

  resize(width: number, height: number) {
    this.dpr = this.quality.ratio(width, height, this.maxSize);
    if (this.canvas.width !== Math.floor(width * this.dpr) || this.canvas.height !== Math.floor(height * this.dpr)
      || this.renderer.getPixelRatio() !== this.dpr) {
      this.renderer.setDrawingBufferSize(width, height, this.dpr);
    }
    if (this.composer) {
      // Unités physiques identiques sur le canvas et les deux cibles HDR.
      this.composer.setSize(this.canvas.width, this.canvas.height);
    }
  }

  grade(h: number, night: number) {
    this.renderer.toneMappingExposure = 1.07 - 0.19 * THREE.MathUtils.smoothstep(h, 8, 11.5);
    // Post-traitement : bloom pour les sources, teinte/vignette selon l'heure
    if (this.bloomPass) this.bloomPass.strength = 0.045 + night * 0.24;
    if (this.gradePass) {
      this.gradePass.uniforms.uTint.value.setRGB(1.04 - 0.09 * night, 1.0 - 0.01 * night, 0.96 + 0.09 * night);
      this.gradePass.uniforms.uVig.value = 0.15 + 0.13 * night;
    }
  }

  restore() {
    this.timer.dispose();
    this.timer = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.renderer.info.autoReset = false;
    this.disposePost();
  }

  draw() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.timer.dispose();
    this.disposePost();
    this.renderer.dispose();
  }
}
