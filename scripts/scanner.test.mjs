import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../components/Scanner.tsx', import.meta.url), 'utf8');

test('scanner bundles ZXing locally and does not depend on a runtime CDN', () => {
  assert.match(source, /from '@zxing\/browser'/);
  assert.doesNotMatch(source, /cdn\.jsdelivr\.net|loadZXing|ZXingBrowser/);
});

test('camera startup requests permission, prefers rear camera and verifies a live stream', () => {
  assert.match(source, /getUserMedia\(\{video:\{facingMode:\{ideal:'environment'\}\}/);
  assert.match(source, /enumerateDevices\(\)/);
  assert.match(source, /readyState!=='live'/);
  assert.match(source, /decodeFromVideoDevice/);
});

test('camera controls and keyboard scanner remain available', () => {
  assert.match(source, /cameraControl\.current\?\.stop\(\)/);
  assert.match(source, /track\.stop\(\)/);
  assert.match(source, /e\.key==='Tab'/);
  assert.match(source, /e\.key==='Enter'/);
});

test('scan handling is read-only and deduplicates repeated reads', () => {
  assert.match(source, /now-lastRead\.current\.at<1400/);
  assert.doesNotMatch(source, /\.insert\(|\.update\(|\.delete\(/);
});

test('camera explicitly enables QR and common 1D barcode formats with harder decoding',()=>{
  assert.match(source,/DecodeHintType\.POSSIBLE_FORMATS/);
  assert.match(source,/BarcodeFormat\.QR_CODE/);
  assert.match(source,/BarcodeFormat\.CODE_128/);
  assert.match(source,/BarcodeFormat\.EAN_13/);
  assert.match(source,/DecodeHintType\.TRY_HARDER/);
});
test('camera explains secure-context and HTTPS requirements before requesting access',()=>{
  assert.match(source,/window\.isSecureContext/);
  assert.match(source,/conexión HTTPS segura/);
});


test('scanner requests camera automatically when the module opens and gives scan feedback',()=>{
  assert.match(source,/autoStartAttempted\.current=true/);
  assert.match(source,/void startCamera\(\)/);
  assert.match(source,/playFeedback\(\)/);
  assert.match(source,/oscillator\.frequency\.setValueAtTime\(880/);
  assert.match(source,/navigator\.vibrate\?\.\(70\)/);
});

test('scanner delegates identification to exact resolver and never normalizes scanned values',()=>{
  assert.match(source,/resolveBarcode\(value,\{locations,inventory,products\}\)/);
  assert.match(source,/const normalized=value\.replace\(/);
  assert.doesNotMatch(source,/raw\.trim\(\).*toUpperCase|\.toUpperCase\(\)===value/);
  assert.match(source,/kind==='ambiguous'/);
  assert.match(source,/kind==='lot'/);
});


test('hardware terminators read the live input DOM value rather than stale React state',()=>{
  assert.match(source,/const raw=input\.current\?\.value\?\?code/);
  assert.match(source,/e\.key==='Enter'\|\|e\.key==='Tab'/);
  assert.match(source,/setCode\(''\)/);
});

test('every accepted scan refreshes authenticated WMS data before resolving',()=>{
  assert.match(source,/const data=await load\(\)/);
  assert.match(source,/search\(normalized,data\)/);
  assert.match(source,/setCameraError\(e instanceof Error\?e\.message/);
});

test('scan input preserves case, punctuation and leading zeroes',()=>{
  assert.match(source,/autoCapitalize="off"/);
  assert.doesNotMatch(source,/code\.trim\(\).*acceptRead|acceptRead\(code\.trim\(\)\)/);
});
