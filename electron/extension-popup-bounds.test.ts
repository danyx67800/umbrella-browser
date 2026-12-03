import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateExtensionPopupBounds } from './extension-popup-bounds.ts';

test('preserves larger extension content sizes and anchors the popup beside its button', () => {
  assert.deepEqual(calculateExtensionPopupBounds({
    content: { width: 700, height: 850 },
    windowOrigin: { x: 100, y: 40 },
    anchor: { right: 900, bottom: 80 },
    workArea: { x: 0, y: 0, width: 1600, height: 1000 }
  }), { x: 300, y: 120, width: 700, height: 850 });
});

test('keeps large and fallback popup dimensions within the display work area', () => {
  assert.deepEqual(calculateExtensionPopupBounds({
    content: { width: 1400, height: 1200 },
    windowOrigin: { x: 1000, y: 800 },
    anchor: { right: 1200, bottom: 900 },
    workArea: { x: -1920, y: 0, width: 1920, height: 1040 }
  }), { x: -900, y: 140, width: 900, height: 900 });

  assert.deepEqual(calculateExtensionPopupBounds({
    content: { width: Number.NaN, height: Number.NaN },
    windowOrigin: { x: 0, y: 0 },
    anchor: { right: 300, bottom: 400 },
    workArea: { x: 0, y: 0, width: 800, height: 600 }
  }), { x: 0, y: 120, width: 360, height: 480 });
});
