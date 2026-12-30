import assert from "node:assert/strict";
import test from "node:test";
import { Box3, ShaderLib, Vector3 } from "three";
import { cabin, house } from "../src/library/architecture/houses.ts";
import { person } from "../src/library/characters/people.ts";
import { HIP, SHOULDER, soleHeight } from "../src/library/characters/walk.ts";
import { Model } from "../src/library/geometry/forms.ts";
import { createUniforms, voxMaterial } from "../src/library/materials/surfaces.ts";
import { addFir, addPine, fir } from "../src/library/vegetation/conifers.ts";

function checkModel(g, triangles, bytes) {
  const { position, normal } = g.attributes;
  const bounds = new Box3().setFromBufferAttribute(position);
  assert.ok(g.boundingBox.containsBox(bounds));
  assert.equal(bounds.min.y, 0);
  assert.ok(g.index.array.every(i => i < position.count));
  assert.equal(normal.count, position.count);
  const n = new Vector3();
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 0.01);
  }
  if (triangles !== undefined) assert.equal(g.index.count / 3, triangles);
  if (bytes !== undefined) {
    const buffers = [g.index, ...Object.values(g.attributes)];
    assert.equal(buffers.reduce((sum, a) => sum + a.array.byteLength, 0), bytes);
  }
}

function hasSnow(g) {
  return g.attributes.aExt.array.some((value, i) => i % 2 && value > 0);
}

test("Maisons et chalet • dimensions, neige, volets et volumes de navigation", () => {
  const base = house({ seed: 2 });
  checkModel(base, 1004, 68520);
  checkModel(house({ seed: 3 }), 500, 34248);
  checkModel(cabin(), 3612, 151128);
  checkModel(cabin({ snow: true }), 3276, 128280);
  const market = house({ seed: 2, navigationBounds: true });
  assert.deepEqual(market.boundingBox.max.toArray(), [14.5, 33, 10.5]);
  assert.deepEqual(market.attributes.position.array, base.attributes.position.array);
  for (const build of [house, cabin]) {
    const snowy = build({ snow: true });
    assert.ok(hasSnow(snowy));
    assert.ok(build({ snow: true, shutters: false }).index.count < snowy.index.count);
    const custom = build({ depth: 14, width: 18, wallHeight: 8, snow: false, roofColor: 0x25424b });
    checkModel(custom);
    assert.ok(!hasSnow(custom));
    assert.ok(custom.boundingBox.max.y < build().boundingBox.max.y);
    assert.throws(() => build({ width: 0 }), RangeError);
  }
});

test("Sapins • variantes, graines, hauteur et état du modèle composé", () => {
  for (const variant of ["regular", "slender", "large"]) {
    const large = variant === "large";
    checkModel(fir({ variant }), large ? 9216 : 2768, large ? 526868 : 158712);
    const options = { variant, height: 10, snow: false, seed: 3 };
    const tree = fir(options);
    checkModel(tree, large ? 6144 : 1880, large ? 349716 : 107504);
    assert.equal(new Box3().setFromBufferAttribute(tree.attributes.position).max.y, 10);
    assert.ok(!hasSnow(tree));
    assert.deepEqual(tree.attributes.position.array, fir(options).attributes.position.array);
    assert.notDeepEqual(tree.attributes.position.array, fir({ ...options, seed: 4 }).attributes.position.array);
  }
  const m = new Model();
  m.snow = 0.4;
  addFir(m, { snow: false });
  assert.equal(m.snow, 0.4);
  assert.ok(!hasSnow(m.build()));
  assert.throws(() => fir({ seed: -1 }), RangeError);
  assert.throws(() => fir({ height: Infinity }), RangeError);
});

test("Pins • trente arbres réunis dans une géométrie indexée", () => {
  const m = new Model();
  for (let i = 0; i < 30; i++) addPine(m, { x: 8 * i, seed: i });
  checkModel(m.build(), 7560, 419220);
});

test("Vêtements • le noir est une couleur valide pour les accessoires", () => {
  const look = { hair: 0x3c291f, pants: 0x273c51, hat: null, skin: 0xbc774e, coat: 0xeb9c22, scarf: null };
  for (const key of ["hat", "scarf", "bag", "apron"]) {
    const black = person({ ...look, [key]: 0 });
    const white = person({ ...look, [key]: 0xffffff });
    assert.deepEqual(black.attributes.position.array, white.attributes.position.array);
    assert.notDeepEqual(black.attributes.color.array, white.attributes.color.array);
  }
});

test("Marche • appui des deux semelles sur toute la foulée de l’allée", () => {
  const look = { hair: 0x3c291f, pants: 0x273c51, hat: null, skin: 0xbc774e, coat: 0xeb9c22, scarf: 0xaf3d20 };
  const still = person(look);
  const walking = person(look, true);
  checkModel(still, 3580, 119812);
  checkModel(walking, 3580, 122984);
  assert.equal(still.attributes.aJoint, undefined);
  const { aJoint, position } = walking.attributes;
  assert.deepEqual(new Set(aJoint.array), new Set([-10, -4, 0, 4, 10]));
  for (let i = -37; i <= 37; i++) {
    const swing = i / 100;
    let min = Infinity;
    for (let j = 0; j < position.count; j++) {
      if (Math.abs(aJoint.getX(j)) !== 10) continue;
      const a = swing * aJoint.getX(j) / 10;
      const y = HIP + (position.getY(j) - HIP) * Math.cos(a) - position.getZ(j) * Math.sin(a);
      min = Math.min(min, y);
    }
    // La semelle à huit segments approxime l’ellipse de soleHeight.
    assert.ok(Math.abs(min - soleHeight(swing)) < 0.02, `appui à ${swing} rad`);
  }
});

test("Matériaux • pivots et déformations synchronisés entre couleur et ombre", () => {
  function patch(mat, key) {
    const shader = { ...ShaderLib[key], uniforms: {} };
    mat.onBeforeCompile(shader);
    assert.ok(!shader.vertexShader.includes("#include <begin_vertex>"));
    return shader;
  }
  const shared = createUniforms();
  for (const pbr of [true, false]) {
    for (const mode of ["walk", "assemble", "dissolve"]) {
      const { material, depth, build } = voxMaterial(mode, pbr, shared);
      const color = patch(material, pbr ? "standard" : "lambert");
      const shadow = patch(depth, "depth");
      for (const [mat, shader] of [[material, color], [depth, shadow]]) {
        assert.ok("VOX_" + mode.toUpperCase() in mat.defines);
        assert.equal(shader.uniforms.uBuild, build);
        assert.equal(shader.uniforms.uSnow, shared.uSnow);
        assert.ok(shader.vertexShader.includes(`float pivot = abs(aJoint) > 9.0 ? ${HIP} : ${SHOULDER};`));
      }
      const body = shader => shader.vertexShader.match(/vec3 transformed = vec3\(position\);[\s\S]+?vVoxNormW = normalize[^;]+;/)?.[0];
      assert.ok(body(color));
      assert.equal(body(color), body(shadow));
    }
  }
});
