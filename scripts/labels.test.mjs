import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const labels=await readFile(new URL('../components/Labels.tsx',import.meta.url),'utf8');
const styles=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');

test('the pallet label encodes the registered internal SSCC as Code 128',()=>{
 assert.match(labels,/JsBarcode\(svg,value,\{format:'CODE128'/);
 assert.match(labels,/<Barcode128 value=\{item\.sscc\}\/>/);
 assert.match(labels,/barcode-human/);
});

test('the label contains product, SSCC, SKU, lot and units only',()=>{
 for(const field of ['IDENTIFICACIÓN DE PALLET','SSCC','CÓDIGO \/ SKU','LOTE','UNIDADES'])assert.ok(labels.includes(field),`missing ${field}`);
 assert.doesNotMatch(labels,/UBICACIÓN|ubicaciones|locationLabels|locationFilter|MapPin|wms\/locations/);
});

test('only inventory is requested and pallet search filters by code, SKU, SSCC and lot',()=>{
 assert.match(labels,/fetch\('\/api\/wms\/inventory'/);
 assert.doesNotMatch(labels,/\/api\/wms\/locations/);
 assert.match(labels,/\[item\.sku,item\.description,item\.sscc\]/);
 assert.match(labels,/normalizedLot/);
});

test('print waits for the selected label to render and invokes one individual print',()=>{
 assert.match(labels,/useEffect\(\(\)=>\{\s*if\(!printTarget\)return;/);
 assert.match(labels,/requestAnimationFrame\(\(\)=>window\.print\(\)\)/);
 assert.match(labels,/printTarget===item\.id\?'is-print-target'/);
 assert.doesNotMatch(labels,/onClick=\{\(\)=>window\.print\(\)\}/);
});

test('print CSS fixes one page to 75 by 50 millimetres and hides every non-selected label',()=>{
 assert.match(styles,/@page labels-pallet\{size:75mm 50mm;margin:0\}/);
 assert.match(styles,/\.labels-module \.labels-print-area \.is-print-target/);
 assert.match(styles,/width:75mm!important;height:50mm!important/);
 assert.match(styles,/\.label-card-wrap:has\(\.is-print-target\)/);
});

test('the screen preview uses the exact physical dimensions and a horizontal barcode',()=>{
 assert.match(styles,/\.labels-module \.product-print-label\{display:flex;flex-direction:column;gap:1\.2mm;width:75mm!important;height:50mm!important/);
 assert.match(styles,/\.print-barcode-svg\{width:100%/);
 assert.match(styles,/object-fit:fill/);
});
