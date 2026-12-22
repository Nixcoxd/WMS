import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const labels=await readFile(new URL('../components/Labels.tsx',import.meta.url),'utf8');
const styles=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');

test('SSCC pallet label uses a real QR encoding of the registered SSCC',()=>{
 assert.ok(labels.includes('function QrCode({value}:{value:string})'));
 assert.ok(labels.includes('new QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,256,256,new Map())'));
 assert.ok(labels.includes('<QrCode value={x.sscc}/>'));
 assert.ok(!labels.includes('data-qr=')&&!labels.includes('data-barcode={x.sscc}'));
});

test('pallet label shows QR left and logistics details right without a position field',()=>{
 assert.match(labels,/className="print-label-body"/);
 assert.match(labels,/className="print-qr-panel"/);
 assert.match(labels,/className="print-label-info"/);
 assert.doesNotMatch(labels,/ALMACÉN \/ POSICIÓN|x\.location/);
 assert.match(styles,/\.print-label-body\{display:grid;grid-template-columns:34mm minmax\(0,1fr\)/);
});

test('existing A4 print settings remain unchanged and location labels retain their barcode',()=>{
 assert.match(styles,/@page\{size:A4;margin:8mm\}/);
 assert.match(labels,/location-print-label/);
 assert.match(labels,/data-barcode=\{x\.barcode\}/);
});
