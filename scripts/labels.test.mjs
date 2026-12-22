import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const labels=await readFile(new URL('../components/Labels.tsx',import.meta.url),'utf8');
const styles=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');

test('SSCC pallet label uses a real QR encoding of the registered SSCC',()=>{
 assert.match(labels,/new QRCodeWriter\(\)\.encode\(code,BarcodeFormat\.QR_CODE/);
 assert.match(labels,/data-qr=\{x\.sscc\}/);
 assert.match(labels,/import \{BarcodeFormat,QRCodeWriter\} from '@zxing\/library'/);
});

test('pallet label shows QR left and logistics details right without a position field',()=>{
 assert.match(labels,/className="print-label-body"/);
 assert.match(labels,/className="print-qr-panel"/);
 assert.match(labels,/className="print-label-info"/);
 assert.doesNotMatch(labels,/ALMACÉN \/ POSICIÓN|x\.location/);
 assert.match(styles,/\.print-label-body\{display:grid;grid-template-columns:31mm minmax\(0,1fr\)/);
});

test('existing A4 print settings remain unchanged and location labels retain their barcode',()=>{
 assert.match(styles,/@page\{size:A4;margin:8mm\}/);
 assert.match(labels,/location-print-label/);
 assert.match(labels,/data-barcode=\{x\.barcode\}/);
});
