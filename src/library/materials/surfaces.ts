import * as THREE from "three";
import { HIP, SHOULDER } from "../characters/walk.ts";
import type { ModelMode } from "../geometry/forms.ts";

export const createUniforms = () => ({
  uGlow: { value: 1 },
  uSnow: { value: 1 },
  uTime: { value: 0 },
  /** Intensité de l'occlusion ambiante par sommet (0 = coupée, 1 = pleine) */
  uAO: { value: 0.92 },
});
export type SceneUniforms = ReturnType<typeof createUniforms>;

const HEAD = /* glsl */ `
attribute vec2 aExt;
attribute float aAO;
attribute float aVoxS;
uniform float uSnow;
uniform float uBuild;
varying float vGlow;
varying float vAO;
varying float vVoxS;
varying vec3 vVoxObj;
varying vec3 vVoxNormO;
varying vec3 vVoxPosW;
varying vec3 vVoxNormW;
#ifdef VOX_WALK
attribute float aJoint;
mat2 swingRotation() {
  float a = uBuild * (aJoint / 10.0);
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}
#endif
#ifdef VOX_CELL
attribute vec4 aCell;
#endif
`;

const BODY = /* glsl */ `
vec3 transformed = vec3(position);
vVoxObj = position;
vVoxNormO = normal;
vVoxS = aVoxS / 20.0;
vAO = aAO / 100.0;
transformed.y -= (aExt.y / 100.0) * (1.0 - uSnow) * 0.86;
vGlow = aExt.x / 100.0;
#ifdef VOX_WALK
  float pivot = abs(aJoint) > 9.0 ? ${HIP} : ${SHOULDER};
  transformed.y -= pivot;
  transformed.yz = swingRotation() * transformed.yz;
  transformed.y += pivot;
#endif
#ifdef VOX_ASSEMBLE
{
  // Chaque élément se déploie autour de son propre pivot.
  float k = smoothstep(aCell.w, aCell.w + 0.17, uBuild);
  vec3 rel = transformed - aCell.xyz;
  transformed = aCell.xyz + rel * k + vec3(0., 1.4 * (1. - k), 0.);
  vGlow *= smoothstep(0.90, 1.0, uBuild);
}
#endif
#ifdef VOX_DISSOLVE
{
  float k = smoothstep(aCell.w * 0.55, aCell.w * 0.55 + 0.45, uBuild);
  vec3 rel = transformed - aCell.xyz;
  float a = k * (aCell.w * 14.0 - 7.0);
  rel.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel.xy;
  rel.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel.xz;
  vec3 away = vec3(sin(aCell.w * 61.0) * 70.0, -64.0 * k - 20.0 * aCell.w, 26.0 + cos(aCell.w * 47.0) * 60.0);
  transformed = aCell.xyz + rel * mix(1.0, 0.0, smoothstep(0.1, 1.0, k)) + away * k;
}
#endif
{
  // Position et normale monde (instancing compris) : servent au bruit
  // procédural et à la perturbation de normale dans le fragment shader.
  vec4 voxWP = vec4(transformed, 1.0);
  vec3 voxON = normal;
  #ifdef VOX_WALK
    voxON.yz = swingRotation() * voxON.yz;
  #endif
  #ifdef USE_INSTANCING
    voxWP = instanceMatrix * voxWP;
    voxON = mat3(instanceMatrix) * voxON;
  #endif
  vVoxPosW = (modelMatrix * voxWP).xyz;
  vVoxNormW = normalize(mat3(modelMatrix) * voxON);
}
`;

function patchVertex(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, build: THREE.IUniform, shared: SceneUniforms) {
  shader.uniforms.uSnow = shared.uSnow;
  shader.uniforms.uBuild = build;
  shader.uniforms.uAO = shared.uAO;
  shader.vertexShader =
    HEAD +
    shader.vertexShader.replace("#include <begin_vertex>", BODY).replace(
      "#include <beginnormal_vertex>",
      `#include <beginnormal_vertex>
      #ifdef VOX_WALK
        objectNormal.yz = swingRotation() * objectNormal.yz;
      #endif`,
    );
}

/* ------------------------------------------------------------------ */
/* Détail de surface procédural (fragment)                              */
/* ------------------------------------------------------------------ */

const FRAG_HEAD = /* glsl */ `
uniform float uGlow;
uniform float uAO;
varying float vGlow;
varying float vAO;
varying float vVoxS;
varying vec3 vVoxObj;
varying vec3 vVoxNormO;
varying vec3 vVoxPosW;
varying vec3 vVoxNormW;
float voxHash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float voxHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float voxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = voxHash2(i);
  float b = voxHash2(i + vec2(1.0, 0.0));
  float c = voxHash2(i + vec2(0.0, 1.0));
  float d = voxHash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Champ scalaire projeté sur le plan dominant de la normale n.
float voxField(vec3 p, vec3 n) {
  vec3 an = abs(n);
  vec2 q = (an.y >= an.x && an.y >= an.z) ? p.xz : (an.x >= an.z ? p.zy : p.xy);
  return voxNoise(q * 1.35) * 0.68 + voxNoise(q * 4.3 + 7.3) * 0.32;
}
`;

/** Après `color_fragment` : albédo, AO, scintillement de neige. */
const DETAIL_ALBEDO = /* glsl */ `
  vec3 voxQ = vVoxObj / max(vVoxS, 1e-3);
  vec3 voxOPN = normalize(vVoxNormO);
  float voxFade = 1.0 - smoothstep(0.10, 0.72, length(fwidth(voxQ)));
  float voxN = voxField(voxQ * 0.9, voxOPN);
  diffuseColor.rgb *= (1.0 + (voxN - 0.5) * 0.086 * voxFade) * mix(1.0, vAO, uAO);
  float voxLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  float voxSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float voxSnow = smoothstep(0.6, 0.85, voxLum) * (1.0 - smoothstep(0.05, 0.22, voxSat));
  float voxSparkle = step(0.999, voxHash3(floor(voxQ * 16.0))) * voxSnow * voxFade;
  diffuseColor.rgb += voxSparkle * 0.1;
`;

/**
 * Après `normal_fragment_begin` : micro-relief par perturbation de la
 * normale (bump procédural en espace monde). Le gradient est estimé par
 * deux échantillons le long des tangentes locales — pas de carte de
 * normales à charger, et le relief suit la géométrie existante.
 */
const DETAIL_NORMAL = /* glsl */ `
{
  if (voxFade > 0.0) {
    vec3 voxWN = normalize(vVoxNormW);
    vec3 voxT1 = normalize(abs(voxWN.y) < 0.9 ? cross(voxWN, vec3(0.0, 1.0, 0.0)) : cross(voxWN, vec3(1.0, 0.0, 0.0)));
    vec3 voxT2 = cross(voxWN, voxT1);
    float voxEps = 0.16;
    float voxH0 = voxField(vVoxPosW * 1.35, voxWN);
    float voxHx = voxField((vVoxPosW + voxT1 * voxEps) * 1.35, voxWN);
    float voxHy = voxField((vVoxPosW + voxT2 * voxEps) * 1.35, voxWN);
    vec3 voxGrad = voxT1 * ((voxHx - voxH0) / voxEps) + voxT2 * ((voxHy - voxH0) / voxEps);
    vec3 voxWN2 = normalize(voxWN - voxGrad * 0.026 * voxFade);
    normal = normalize((viewMatrix * vec4(voxWN2, 0.0)).xyz);
  }
}
`;

/** Après `roughnessmap_fragment` (PBR uniquement) : rugosité variée par le bruit. */
const DETAIL_ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + (voxN - 0.5) * 0.16 * voxFade - voxSnow * 0.1, 0.3, 1.0);
`;

/** Après `emissivemap_fragment` : léger sheen rasant sur la neige. */
const DETAIL_SHEEN = /* glsl */ `
{
  vec3 voxV = normalize(vViewPosition);
  float voxFres = pow(1.0 - max(dot(normalize(normal), voxV), 0.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * voxSnow * voxFres * 0.09 * voxFade;
}
`;

export interface VoxMaterial {
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  depth?: THREE.MeshDepthMaterial;
  build: { value: number };
}

/**
 * Matériau partagé par toute la scène.
 * - `pbr` (machines capables) : MeshStandardMaterial (roughness 0,92,
 *   metalness 0) + détail procédural complet (grain léger,
 *   micro-relief de normale, rugosité variée, sheen de neige).
 * - sinon : MeshLambertMaterial allégé, seule l'AO par sommet est appliquée
 *   au shader — le rendu reste proche pour un coût fragment très inférieur.
 * Dans les deux cas, l'AO n'est plus « cuite » dans la couleur des sommets :
 * elle est modulée par `shared.uAO`, donc réglable sans reconstruction.
 */
export function voxMaterial(mode: ModelMode = "static", pbr = true, shared = createUniforms()): VoxMaterial {
  const build = { value: 0 };
  const defines: Record<string, string> = {};
  if (mode === "assemble" || mode === "dissolve") defines.VOX_CELL = "";
  if (mode === "walk") defines.VOX_WALK = "";
  if (mode === "assemble") defines.VOX_ASSEMBLE = "";
  if (mode === "dissolve") defines.VOX_DISSOLVE = "";

  const material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial = pbr
    ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 })
    : new THREE.MeshLambertMaterial({ vertexColors: true });
  material.defines = { ...(material.defines ?? {}), ...defines };
  material.onBeforeCompile = (s) => {
    patchVertex(s, build, shared);
    s.uniforms.uGlow = shared.uGlow;
    let frag = FRAG_HEAD + s.fragmentShader;
    if (pbr) {
      frag = frag
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + DETAIL_ALBEDO)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + DETAIL_ROUGHNESS)
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n" + DETAIL_NORMAL)
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;\n" + DETAIL_SHEEN,
        );
    } else {
      frag = frag
        .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(1.0, vAO, uAO);")
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;",
        );
    }
    s.fragmentShader = frag;
  };
  material.customProgramCacheKey = () => `vox-${mode}-${pbr ? "pbr" : "lambert"}`;

  let depth: THREE.MeshDepthMaterial | undefined;
  if (mode !== "static") {
    depth = new THREE.MeshDepthMaterial();
    depth.defines = { ...(depth.defines ?? {}), ...defines };
    depth.onBeforeCompile = (s) => patchVertex(s, build, shared);
    depth.customProgramCacheKey = () => `vox-depth-${mode}`;
  }
  return { material, depth, build };
}
