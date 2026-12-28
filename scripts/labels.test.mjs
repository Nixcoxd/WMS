import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const labels=await readFile(new URL('../components/Labels.tsx',import.meta.url),'utf8');
const styles=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');
const scanner=await readFile(new URL('../components/Scanner.tsx',import.meta.url),'utf8');

test('pallet label generates a QR locally from the existing registered SSCC',()=>{
 assert.match(labels,/BrowserQRCodeSvgWriter/);
 assert.match(labels,/new BrowserQRCodeSvgWriter\(\)\.write\(value,320,320\)/);
 assert.match(labels,/<QrCodeLabel value=\{item\.sscc\}\/?>/);
 assert.doesNotMatch(labels,/JsBarcode|Barcode128|CODE128/);
});

test('the label retains product, SSCC, SKU, lot and units without changing inventory data',()=>{
 for(const field of ['SSCC','CÓDIGO \/ SKU','LOTE','UNIDADES'])assert.ok(labels.includes(field),`missing ${field}`);
 assert.match(labels,/sscc:escapeText\(unit\.sscc\)/);
 assert.match(labels,/lot:escapeText\(row\.lot\)/);
 assert.doesNotMatch(labels,/UBICACIÓN|ubicaciones|locationLabels|locationFilter|MapPin|wms\/locations/);
});

test('the scanner already supports QR and keeps legacy barcode formats',()=>{
 assert.match(scanner,/BarcodeFormat\.QR_CODE/);
 assert.match(scanner,/BarcodeFormat\.CODE_128/);
});

test('printing is triggered once per selected label and locked until afterprint',()=>{
 assert.match(labels,/if\(printing\.current\)return;printing\.current=true;setPrintTarget\(id\)/);
 assert.match(labels,/window\.requestAnimationFrame\(\(\)=>window\.print\(\)\)/);
 assert.match(labels,/printing\.current=false;setPrintTarget\(''\)/);
 assert.match(labels,/printTarget===item\.id\?'is-print-target'/);
 assert.doesNotMatch(labels,/onClick=\{\(\)=>window\.print\(\)\}/);
});

test('print layout is one 75 by 50 mm page with no outer frame or print margins',()=>{
 assert.match(styles,/@page labels-pallet\{size:75mm 50mm;margin:0\}/);
 assert.match(styles,/\.labels-module \.labels-print-area \.is-print-target/);
 assert.match(styles,/width:75mm!important;height:50mm!important/);
 assert.match(styles,/border:0!important;border-radius:0!important/);
 assert.match(styles,/padding:\.6mm!important/);
 assert.match(styles,/\.label-card-wrap:has\(\.is-print-target\)/);
});

test('the QR is prominent and the lot is the largest text element',()=>{
 assert.match(styles,/\.print-qr-host\{width:26mm;height:26mm/);
 assert.match(styles,/\.print-label-lot b\{font:900 18pt/);
 assert.match(styles,/grid-template-columns:27mm minmax\(0,1fr\)/);
 assert.doesNotMatch(labels,/copies|copiesCount|quantityCopies/);
});
