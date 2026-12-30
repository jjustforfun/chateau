export const PROFILES = {
  auto: "Automatique",
  eco: "Économique",
  high: "Élevé",
  ultra: "Ultra",
};

export type Profile = keyof typeof PROFILES;

export function initialProfile(key: string): Profile {
  if (new URLSearchParams(location.search).get("qualite") === "haute") return "high";
  try {
    const saved = localStorage.getItem(key);
    if (saved && Object.prototype.hasOwnProperty.call(PROFILES, saved)) return saved as Profile;
  } catch { /* Stockage privé */ }
  return "auto";
}

export const LEVELS = [
  { dpr: 1, pixels: 2_100_000, shadows: 1024, snow: 0.45, bloom: false, samples: 0, ao: 0.82 },
  { dpr: 1.5, pixels: 3_200_000, shadows: 1536, snow: 0.72, bloom: false, samples: 0, ao: 0.92 },
  { dpr: 2, pixels: 4_200_000, shadows: 2560, snow: 1, bloom: true, samples: 4, ao: 0.96 },
  { dpr: 2.5, pixels: 8_300_000, shadows: 4096, snow: 1, bloom: true, samples: 4, ao: 1 },
] as const;

export class Quality {
  profile: Profile;
  constructor(private readonly key = "visite-qualite") {
    this.profile = initialProfile(key);
  }
  private tier = (navigator.hardwareConcurrency ?? 8) <= 4 ? 1 : 2;
  private average = 0;
  private duration = 0;
  private cooldown = 3000;

  get level() {
    if (this.profile === "eco") return 0;
    if (this.profile === "high") return 2;
    if (this.profile === "ultra") return 3;
    return this.tier;
  }

  get settings() {
    return LEVELS[this.level];
  }

  select(profile: Profile) {
    this.profile = profile;
    this.cooldown = 3000;
    this.average = this.duration = 0;
    try {
      localStorage.setItem(this.key, profile);
    } catch { /* Stockage privé */ }
  }

  ratio(width: number, height: number, limit: number) {
    const { pixels, dpr } = this.settings;
    const native = window.devicePixelRatio || 1;
    const desired = this.level === 3 ? Math.max(1.5, native) : native;
    const budget = Math.sqrt(pixels / (width * height));
    // Seul le niveau économique accepte le sous-échantillonnage pour tenir son budget.
    const floor = this.level === 0 ? 0 : Math.min(native, 1);
    return Math.min(desired, dpr, Math.max(floor, budget), limit / Math.max(width, height));
  }

  // Deux seuils et une durée continue évitent de réagir aux compilations ponctuelles.
  observe(ms: number, moving: boolean, cpu: number, gpu?: number) {
    if (this.profile !== "auto" || ms <= 0) return false;
    ms = Math.min(ms, 250);
    this.cooldown -= ms;
    this.average += (ms - this.average) * (1 - Math.exp(-ms / 750));
    // Un navigateur cadencé à 30 Hz peut rester à 33 ms même en rendu direct.
    // Garder le niveau intermédiaire tant que ce rythme reste régulier.
    const slow = this.tier > 0 && this.average > (this.tier === 1 ? 37 : 29);
    const fast = this.average < 18.5 && this.tier < 2;
    if (moving || (!slow && !fast) || this.cooldown > 0) {
      this.duration = 0;
      return false;
    }
    this.duration += ms;
    if (this.duration < (slow ? 2400 : 10000)) return false;
    // Si le thread principal sature, une baisse supplémentaire du DPR aiderait peu.
    if (slow && this.tier === 1 && cpu > 25 && gpu !== undefined && gpu < 12) return false;
    this.tier += slow ? -1 : 1;
    this.duration = 0;
    this.cooldown = slow ? 5000 : 20000;
    return true;
  }
}
