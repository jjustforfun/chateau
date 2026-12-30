import assert from "node:assert/strict";
import test from "node:test";
import { getEventListeners } from "node:events";
import { Quality } from "../src/three/quality.ts";
import { Vector3 } from "three";
import { createWorld } from "./support/world-node.mjs";
import { lake } from "../src/scenes/template/Scene.ts";
import { panelShift } from "../src/scenes/template/camera.ts";
import { stops } from "../src/scenes/template/content.ts";

for (const [width, height] of [[1100, 680], [390, 844], [320, 568]]) {
  test(`Arolles ${width}×${height} : aller-retour, refuge et orbite`, async () => {
    const { world } = await createWorld(width, height, lake);
    try {
      await world.initialize(new AbortController().signal);
      world.setQuality("eco");
      const advance = () => {
        for (let frame = 0; frame < 240; frame++) {
          world.step(1 / 60);
          world.render();
          assert.ok(world.camera.matrixWorld.elements.every(Number.isFinite));
        }
      };
      assert.deepEqual([...world.pickables.keys()], ["refuge"]);
      assert.equal(world.weather, undefined);
      assert.equal(world.shared.uSnow.value, 0);
      assert.equal(stops.length, 3);
      const house = world.pickables.get("refuge");
      const shift = panelShift(width, height, false);
      world.setShift(...shift);
      world.snap();
      const positions = [], suns = [];
      let pin;
      world.onPins = pins => { pin = pins[0]; };
      for (const i of [0, 1, 2, 1, 0]) {
        world.setScroll(i);
        advance();
        assert.ok(Math.abs(world.getHours() - stops[i].hour) < 1e-5);
        assert.ok(world.view.tgt.distanceTo(new Vector3(...stops[i].view.t)) < 1e-5);
        assert.ok(pin.visible && pin.y > 86 && pin.x > 22 && pin.x < width - 22);
        const eye = world.camera.position.clone();
        if (positions[i]) assert.ok(eye.distanceTo(positions[i]) < 1e-5);
        positions[i] = eye;
        suns[i] = world.lighting.sun.color.getHex();
        if (i !== 1) continue;
        const point = house.look.clone().project(world.camera);
        assert.equal(world.inputs.hit((1 + point.x) * width / 2, (1 - point.y) * height / 2)?.id, "refuge");
        world.setShift(0, 0);
        world.setExplore(true);
        advance();
        const from = world.camera.position.clone();
        world.nudge(0.35, 0.9);
        advance();
        assert.ok(world.camera.position.distanceTo(from) > 5);
        world.focus("refuge");
        advance();
        assert.ok(world.controls.target.distanceTo(house.look) < 1e-5);
        world.setExplore(false);
        world.setShift(...shift);
        advance();
        assert.ok(world.camera.position.distanceTo(eye) < 1e-5);
      }
      assert.equal(new Set(suns).size, 3);
    } finally {
      world.dispose();
    }
  });
}

test("Le refuge reste sélectionnable après décalage et mise à l’échelle CSS du canvas", async () => {
  const width = 1100, height = 680;
  const { world, canvas } = await createWorld(width, height, lake);
  try {
    await world.initialize(new AbortController().signal);
    world.setQuality("eco");
    world.setScroll(1);
    world.setShift(...panelShift(width, height, false));
    world.snap();
    world.step(1 / 60);
    world.render();
    const house = world.pickables.get("refuge");
    const point = house.look.clone().project(world.camera);
    const picks = [];
    world.onPick = id => picks.push(id);
    let pin;
    const update = time => world.inputs.update(time, true, pins => { pin = pins[0]; });
    // Les écouteurs du moteur sont installés après ceux d’OrbitControls.
    const move = getEventListeners(window, "pointermove").at(-1);
    const down = getEventListeners(canvas, "pointerdown").at(-1);
    const up = getEventListeners(window, "pointerup").at(-1);
    let time = 10;
    for (const [left, top, scale] of [[0, 0, 1], [360, 180, 1], [80, -60, 0.6]]) {
      canvas.getBoundingClientRect = () => ({ left, top, width: width * scale, height: height * scale });
      const e = {
        clientX: left + (1 + point.x) * width * scale / 2,
        clientY: top + (1 - point.y) * height * scale / 2,
        target: canvas, pointerType: "mouse", button: 0, isPrimary: true,
      };
      move(e);
      update(time++);
      assert.equal(canvas.style.cursor, "pointer");
      assert.ok(Math.abs(world.view.pointer.x - point.x) < 1e-10);
      assert.ok(Math.abs(world.view.pointer.y + point.y) < 1e-10);
      down(e);
      up(e);
    }
    assert.deepEqual(picks, ["refuge", "refuge", "refuge"]);
    const hit = () => world.inputs.hit((1 + point.x) * width / 2, (1 - point.y) * height / 2);
    for (const node of [house.obj, house.obj.parent]) {
      node.visible = false;
      update(time++);
      assert.equal(pin.visible, false);
      assert.equal(hit(), null);
      node.visible = true;
      update(time++);
      assert.equal(pin.visible, true);
      assert.equal(hit()?.id, "refuge");
    }
  } finally {
    world.dispose();
  }
});

test("Le budget Éco s’applique en 4K sans modifier les profils Élevé et Ultra", () => {
  globalThis.location = { search: "" };
  globalThis.window = { devicePixelRatio: 1 };
  const quality = new Quality();
  quality.select("eco");
  assert.equal(quality.ratio(1920, 1080, 8192), 1);
  for (const dpr of [1, 2]) {
    window.devicePixelRatio = dpr;
    const ratio = quality.ratio(3840, 2160, 8192);
    const pixels = Math.floor(3840 * ratio) * Math.floor(2160 * ratio);
    assert.ok(pixels <= quality.settings.pixels && pixels > 2_090_000);
    assert.equal(quality.ratio(3840, 2160, 1024), 1024 / 3840);
  }
  window.devicePixelRatio = 1;
  quality.select("high");
  assert.equal(quality.ratio(3840, 2160, 8192), 1);
  quality.select("ultra");
  assert.equal(quality.ratio(3840, 2160, 8192), Math.sqrt(8_300_000 / (3840 * 2160)));
});
