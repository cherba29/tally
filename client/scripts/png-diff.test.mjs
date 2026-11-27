import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePngBuffers, decodePng, encodeRgbaPng } from './png-diff.mjs';

function solidRgba(width, height, [r, g, b, a]) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return data;
}

test('encodeRgbaPng and decodePng round-trip pixels identically', () => {
  const pixels = solidRgba(4, 3, [12, 34, 56, 255]);
  pixels[4] = 200;
  pixels[5] = 100;
  pixels[6] = 50;
  const png = encodeRgbaPng(4, 3, pixels);
  const decoded = decodePng(png);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 3);
  assert.deepEqual(decoded.data, pixels);
});

test('comparePngBuffers reports exact match for identical PNGs', () => {
  const png = encodeRgbaPng(10, 10, solidRgba(10, 10, [255, 255, 255, 255]));
  const result = comparePngBuffers(png, png);
  assert.equal(result.match, true);
  assert.equal(result.diffPixels, 0);
  assert.equal(result.maxChannelDiff, 0);
  assert.equal(result.diffPngBuffer, null);
});

test('comparePngBuffers detects single pixel change beyond tolerance and produces diff PNG', () => {
  const expectedData = solidRgba(10, 10, [255, 255, 255, 255]);
  const actualData = new Uint8Array(expectedData);
  actualData[0] = 200;
  actualData[1] = 200;
  actualData[2] = 200;

  const expectedPng = encodeRgbaPng(10, 10, expectedData);
  const actualPng = encodeRgbaPng(10, 10, actualData);
  const result = comparePngBuffers(expectedPng, actualPng, {
    channelTolerance: 4,
    maxDiffRatio: 0,
  });

  assert.equal(result.match, false);
  assert.equal(result.dimensionMismatch, false);
  assert.equal(result.diffPixels, 1);
  assert.equal(result.maxChannelDiff, 55);
  assert.ok(result.diffPngBuffer);

  const decodedDiff = decodePng(result.diffPngBuffer);
  assert.equal(decodedDiff.data[0], 255);
  assert.equal(decodedDiff.data[1], 0);
  assert.equal(decodedDiff.data[2], 128);
});

test('comparePngBuffers tolerates tiny channel delta within channelTolerance', () => {
  const expectedData = solidRgba(10, 10, [250, 250, 250, 255]);
  const actualData = solidRgba(10, 10, [248, 252, 249, 255]);
  const result = comparePngBuffers(
    encodeRgbaPng(10, 10, expectedData),
    encodeRgbaPng(10, 10, actualData),
    { channelTolerance: 4, maxDiffRatio: 0 }
  );
  assert.equal(result.match, true);
  assert.equal(result.diffPixels, 0);
  assert.equal(result.maxChannelDiff, 2);
});

test('comparePngBuffers flags dimension mismatch', () => {
  const a = encodeRgbaPng(10, 10, solidRgba(10, 10, [0, 0, 0, 255]));
  const b = encodeRgbaPng(12, 10, solidRgba(12, 10, [0, 0, 0, 255]));
  const result = comparePngBuffers(a, b);
  assert.equal(result.match, false);
  assert.equal(result.dimensionMismatch, true);
  assert.equal(result.expectedWidth, 10);
  assert.equal(result.actualWidth, 12);
});
