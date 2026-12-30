import type { CameraKey } from "../../engine/Scene.ts";

// Une étape réunit le texte et son plan. L'ordre donne la progression u.
export const stops = [
  {
    id: "lac", label: "Le lac", title: "Lac des Arolles",
    text: "Au matin, un sentier traverse la prairie et rejoint la rive. Entre les pins, le toit rouge du refuge sert de repère.",
    hour: 8, view: { p: [57, 30, 112], t: [-9, 12, 0], hw: 37 },
  },
  {
    id: "refuge", label: "Le refuge", title: "Le refuge",
    text: "Deux marcheurs font halte devant la maison de bois. Sous le grand toit, une galerie abrite la porte et les bancs.",
    hour: 13, view: { p: [10, 13, 64], t: [0, 10, 5], hw: 23 },
  },
  {
    id: "ponton", label: "Le ponton", title: "Au fil de l’eau",
    text: "Le soir, les planches du ponton prennent une teinte dorée. De cette rive, on voit les dernières lueurs glisser sur les sommets.",
    hour: 18.5, view: { p: [-77, 23, 67], t: [-24, 7, 5], hw: 36 },
  },
] as const satisfies readonly {
  id: string; label: string; title: string; text: string; hour: number; view: Omit<CameraKey, "u">;
}[];

export const shelter = {
  title: "La maison des pins",
  text: "Les volets verts protègent la pièce commune du soleil de midi. Le banc sous l’auvent regarde vers le lac, à quelques pas du ponton.",
};
