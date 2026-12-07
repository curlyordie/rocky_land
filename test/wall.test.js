import test from 'node:test';
import assert from 'node:assert/strict';
import { composeDrawing, GALLERY_LIMIT, INK, motifNames, pickMotif, strokesToSvg, validStrokes } from '../src/drawings.js';
import { DRAW_MS, DRAW_START_MS, drawingProgress, revealStrokes, SLOT_LENGTH_MS, strokeLength } from '../src/wall.js';

test('every motif makes a valid, compact drawing', () => {
  for (const motif of motifNames) {
    const drawing = composeDrawing({ topic: 'Test ' + motif, motif, seed: 4 });
    assert.equal(drawing.motif, motif);
    assert.ok(validStrokes(drawing.strokes), motif);
    assert.ok(JSON.stringify(drawing.strokes).length < 6000, `${motif} is small enough to store`);
    for (const stroke of drawing.strokes) for (const [x, y] of stroke.p) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 64, motif);
  }
});

test('topics map to sensible motifs and drawings are repeatable', () => {
  assert.equal(pickMotif('Black hole'), 'blackhole');
  assert.equal(pickMotif('Tardigrade'), 'tardigrade');
  assert.equal(pickMotif('Snow leopard'), 'snowleopard');
  assert.equal(pickMotif('Ricky the dachshund'), 'dog');
  assert.equal(pickMotif('Ramen'), 'noodles');
  assert.equal(pickMotif('Something nobody has heard of', 'music'), 'music');
  const a = composeDrawing({ topic: 'Tardigrade', seed: 9 });
  assert.deepEqual(a, composeDrawing({ topic: 'Tardigrade', seed: 9 }));
  assert.notDeepEqual(a.strokes, composeDrawing({ topic: 'Tardigrade', seed: 10 }).strokes);
  assert.match(a.caption, /Tardigrade/i);
  assert.equal(a.interest, '');
});

test('the same drawing never carries more ink than the palette allows', () => {
  const drawing = composeDrawing({ topic: 'Galaxy', seed: 1 });
  assert.ok(drawing.strokes.every(stroke => stroke.c < INK.length));
  assert.match(strokesToSvg(drawing.strokes), /^<svg[^>]*viewBox="0 0 100 64"/);
  assert.ok(GALLERY_LIMIT >= 12);
});

test('validStrokes rejects junk', () => {
  assert.equal(validStrokes([]), false);
  assert.equal(validStrokes('x'), false);
  assert.equal(validStrokes([{ c: 99, w: 1, p: [[1, 1], [2, 2]] }]), false);
  assert.equal(validStrokes([{ c: 0, w: 1, p: [[1, 1]] }]), false);
  assert.equal(validStrokes([{ c: 0, w: 1, p: [[1, NaN], [2, 2]] }]), false);
});

test('the reveal grows smoothly from nothing to the whole picture', () => {
  const { strokes } = composeDrawing({ topic: 'Galaxy', seed: 3 });
  assert.equal(revealStrokes(strokes, 0).strokes.length, 0);
  let previous = 0;
  for (const progress of [.1, .25, .5, .75, .9]) {
    const shown = revealStrokes(strokes, progress);
    const ink = shown.strokes.reduce((sum, stroke) => sum + strokeLength(stroke), 0);
    assert.ok(ink >= previous, 'never un-draws');
    assert.ok(shown.tip && shown.tip.length === 2);
    previous = ink;
  }
  const finished = revealStrokes(strokes, 1);
  assert.equal(finished.done, true);
  assert.equal(finished.strokes, strokes);
});

test('drawing progress follows the clock of the visit it belongs to', () => {
  const slot = 2_900_000;
  const start = slot * SLOT_LENGTH_MS;
  assert.equal(drawingProgress(slot, start), 0);
  assert.equal(drawingProgress(slot, start + DRAW_START_MS + DRAW_MS / 2), .5);
  assert.equal(drawingProgress(slot, start + SLOT_LENGTH_MS * 3), 1);
  assert.equal(drawingProgress(undefined, start), 1);
});
