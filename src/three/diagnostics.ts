export const EFFECTS = {
  post: "Post-traitement",
  bloom: "Bloom",
  shadows: "Ombres",
  ao: "Occlusion ambiante",
  snow: "Neige",
  people: "Animation des passants",
  aa: "Anticrénelage HDR",
  pins: "Repères",
};

export type Effect = keyof typeof EFFECTS;

export const diagnosticsEnabled = new URLSearchParams(location.search).get("diagnostic") === "1";

/** Une seule requête asynchrone en vol, jamais de lecture bloquante du GPU. */
export class GpuTimer {
  private ext;
  private query: WebGLQuery | null = null;
  private running = false;
  ms?: number;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  }

  begin() {
    const { gl, ext, query } = this;
    if (!ext) return;
    if (query) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
      this.ms = gl.getParameter(ext.GPU_DISJOINT_EXT) ? undefined : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(query);
    }
    this.query = gl.createQuery();
    if (this.query) {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query);
      this.running = true;
    }
  }

  end() {
    if (!this.running) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.running = false;
  }

  dispose() {
    if (this.query) this.gl.deleteQuery(this.query);
    this.query = null;
  }
}

export class FrameTimes {
  private samples: number[] = [];
  private reportAt = 0;

  record(ms: number, now: number) {
    if (ms <= 0) return;
    this.samples.push(ms);
    if (this.samples.length > 120) this.samples.shift();
    if (now < this.reportAt) return;
    this.reportAt = now + 500;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const average = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    return [
      `FPS ${Math.round(1000 / ms)} · moyenne ${(1000 / average).toFixed(1)}`,
      `Médiane ${sorted[Math.floor(sorted.length / 2)].toFixed(1)} ms · P95 ${sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(1)} ms`,
    ];
  }
}
