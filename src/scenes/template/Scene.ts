import { cabin } from "../../library/architecture/houses.ts";
import * as THREE from "three";
import type { SceneContext, SceneDefinition, SceneFrame, SceneRuntime } from "../../engine/Scene.ts";
import { Model } from "../../library/geometry/forms.ts";
import { person } from "../../library/characters/people.ts";
import { hash } from "../../library/geometry/noise.ts";
import { camera, keys, times } from "./camera.ts";
import { arolles } from "./environment.ts";
import { island, mountains, pines } from "./landscape.ts";

export type Place = "refuge";

function create({ scene, obstacles, addPick, dynamic }: SceneContext<Place>): SceneRuntime<Place> {
  const surfaces = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const add = (geometry: THREE.BufferGeometry, name: string, cast = true) => {
    const mesh = new THREE.Mesh(geometry, surfaces);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  let glints: THREE.Mesh;
  return {
    *build(signal) {
      signal.throwIfAborted();
      add(mountains(), "crêtes", false);
      const water = new THREE.Mesh(new THREE.CircleGeometry(260, 80),
        new THREE.MeshStandardMaterial({ color: 0x209ba0, roughness: 0.62 }));
      water.rotation.x = -Math.PI / 2;
      water.position.y = -1.6;
      water.receiveShadow = true;
      scene.add(water);
      const waves = new Model();
      for (let i = 0; i < 980; i++) {
        const x = hash(i, 2) * 280 - 140, z = hash(i, 3) * 280 - 140;
        if (Math.hypot(x - 6, z) > 54) {
          waves.oval(i % 5 ? 0x4ab4b1 : 0xa2e1cd, x, -1.54, z, 0.7 + hash(i) * 3, 0.03, 0.14, 6);
        }
      }
      glints = add(waves.build(), "reflets", false);
      dynamic.add(glints);
      yield;
      add(island(), "prairie");
      yield;
      add(pines(), "pins");
      const house = add(cabin(), "refuge");
      obstacles.add(house);
      addPick("refuge", house, new THREE.Vector3(-7, 18, 12), [12, 14, 58], [0, 10, 4], 20, [31, 22, 24]);
      yield;
      const common = { hair: 0x3c291f, pants: 0x273c51, hat: null };
      const first = add(person({ ...common, skin: 0xbc774e, coat: 0xeb9c22, scarf: 0xaf3d20 }), "marcheuse");
      first.scale.setScalar(0.65);
      first.position.set(-11, 0.1, 21);
      first.rotation.y = 1.15;
      const second = add(person({ ...common, skin: 0xf2bc94, coat: 0x235181, scarf: 0xf0b346 }), "marcheur");
      second.scale.setScalar(0.7);
      second.position.set(-6, 0.1, 20);
      second.rotation.y = -0.95;
    },
    beforeCamera({ time, calm }: Readonly<SceneFrame<Place>>) {
      glints.position.x = calm ? 0 : Math.sin(time * 0.75) * 0.8;
    },
    dispose() {
      // Si le montage s'arrête avant le premier maillage, le matériau n'est pas dans le graphe.
      if (!scene.getObjectByName("crêtes")) surfaces.dispose();
    },
  };
}

export const lake: SceneDefinition<Place> = {
  settings: { camera, keys, times, environment: arolles, profileKey: "arolles-qualite" },
  create,
};
