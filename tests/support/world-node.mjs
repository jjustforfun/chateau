import { registerHooks } from "node:module";

const worldURL = new URL("../../src/three/World.ts", import.meta.url).href;
const rendererURL = new URL("../../src/engine/Renderer.ts", import.meta.url).href;
const threeURL = import.meta.resolve("three");

// Seul Renderer reçoit le substitut WebGL. Tout le reste utilise Three.js.
const facade = `
  export * from "${threeURL}";
  export class WebGLRenderer {
    capabilities = { maxTextureSize: 8192 };
    shadowMap = {};
    info = { reset() {} };
    constructor({ canvas }) { this.canvas = canvas; this.ratio = 1; }
    getPixelRatio() { return this.ratio; }
    setDrawingBufferSize(w, h, ratio) {
      this.ratio = ratio;
      this.canvas.width = Math.floor(w * ratio);
      this.canvas.height = Math.floor(h * ratio);
    }
    getContext() {
      return {
        getParameter: () => 8192,
        getExtension: name => name === "EXT_color_buffer_float" ? {} : null,
        getInternalformatParameter: () => [4]
      };
    }
    render() {}
    dispose() {}
  }
`;

export async function createWorld(width = 1100, height = 680, definition) {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === rendererURL && specifier === "three") {
        return { url: "data:text/javascript," + encodeURIComponent(facade), shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  globalThis.location = { search: "?qualite=haute" };
  globalThis.matchMedia = () => Object.assign(new EventTarget(), { matches: false });
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 1 });
  globalThis.document = new EventTarget();
  globalThis.cancelAnimationFrame = () => {};
  const canvas = Object.assign(new EventTarget(), {
    width, height, clientWidth: width, clientHeight: height, style: {}, ownerDocument: document,
  });
  try {
    if (definition) {
      const { Engine } = await import("../../src/engine/Engine.ts");
      return { world: new Engine(canvas, definition), canvas };
    }
    const { World } = await import(worldURL);
    return { world: new World(canvas), canvas };
  } finally {
    hooks.deregister();
  }
}

export async function makeWorld(width = 1100, height = 680, beforeBuild = () => {}) {
  const { world, canvas } = await createWorld(width, height);
  beforeBuild(world);
  await world.initialize(new AbortController().signal);
  return { world, canvas };
}

export function seedRandom(seed = 20261230) {
  const original = Math.random;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  return () => { Math.random = original; };
}
