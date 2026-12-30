import test from "node:test";
import assert from "node:assert/strict";
import { progress } from "../src/engine/ScrollController.ts";

test("Défilement réversible : épinglage, sortie, bornes et sections de hauteurs différentes", () => {
  const sections = [
    { top: 0, span: 400, viewport: 100, hold: 0.8 },
    { top: 500, span: 900, viewport: 100, hold: 0.6 },
  ];
  assert.equal(progress(7, []), 0);
  assert.equal(progress(800, sections.slice(0, 1)), 1);
  const ys = [-1, 200, 400, 450, 500, 950, 1400, 1450, 2100];
  const expected = [0, 0.4, 0.8, 0.9, 1, 1.3, 1.6, 1.8, 2];
  assert.deepEqual(ys.map(y => progress(y, sections)), expected);
  assert.deepEqual(ys.reverse().map(y => progress(y, sections)), expected.reverse());
});
