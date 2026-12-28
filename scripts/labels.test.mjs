import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BarcodeFormat,QRCodeWriter} from '@zxing/library';

const labels=await readFile(new URL('../components/Labels.tsx',import.meta.url),'utf8');
const styles=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');

test('SSCC pallet label uses a real QR encoding of the registered SSCC',()=>{
 assert.ok(labels.includes('function QrCode({value}:{value:string})'));
 assert.ok(labels.includes('new QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,256,256,new Map())'));
 assert.ok(labels.includes('<QrCode value={x.sscc}/>'));
 assert.ok(!labels.includes('data-qr=')&&!labels.includes('data-barcode={x.sscc}'));
});

test('pallet label shows QR left and logistics details right with a large lot',()=>{
 assert.match(labels,/className="print-label-body"/);
 assert.match(labels,/className="print-qr-panel"/);
 assert.match(labels,/className="print-label-info"/);
 assert.doesNotMatch(labels,/ALMACÉN \/ POSICIÓN/);
 assert.match(styles,/\.product-print-label \.print-label-body\{[\s\S]*?grid-template-columns:42mm minmax\(0,1fr\)/);
});

test('existing A4 print settings remain unchanged and location labels retain their barcode',()=>{
 assert.match(styles,/@page\{size:A4;margin:8mm\}/);
 assert.match(labels,/location-print-label/);
 assert.match(labels,/data-barcode=\{x\.barcode\}/);
});

test('thermal labels are filtered by code, lot and location and printed one at a time',()=>{
 assert.match(labels,/codeFilter/);
 assert.match(labels,/lotFilter/);
 assert.match(labels,/locationFilter/);
 assert.match(labels,/Imprimir esta etiqueta/);
 assert.match(labels,/printTarget===x\.id/);
 assert.ok(labels.includes("flushSync(()=>setPrintTarget(id));"));
 assert.ok(labels.includes("printWindow.print();"));
 assert.match(labels,/printing\.current=false;setPrintTarget\(''\)/);
 assert.doesNotMatch(labels,/onClick=\{\(\)=>window\.print\(\)\}/);
 assert.match(styles,/@page wms-pallet\{size:95mm 70mm;margin:0\}/);
 assert.match(styles,/\.labels-module \.labels-print-area \.is-print-target/);
});
test('pallet label carries SKU, lot, units and SSCC beneath the large QR without location',()=>{
 assert.match(labels,/<small>SKU<\/small>/);
 assert.match(labels,/LOTE/);
 assert.doesNotMatch(labels,/className="print-label-body"[\s\S]*?className="label-print-one"[\s\S]*?UBICACIÓN/);
 assert.match(labels,/<QrCode value=\{x\.sscc\}\/>/);
 assert.match(labels,/className=\"print-label-lot\"/);
});

test('pallet print area is borderless and uses the full 95 x 70 mm label',()=>{
 assert.match(styles,/\.labels-module \.product-print-label\{[\s\S]*?border:0!important;border-radius:0!important;box-shadow:none!important/);
 assert.match(styles,/@page wms-pallet\{size:95mm 70mm;margin:0\}/);
 assert.match(styles,/width:95mm!important;height:70mm!important/);
 assert.match(styles,/padding:\.45mm!important/);
 assert.match(styles,/\.print-label-lot b\{[\s\S]*?32pt/);
 assert.match(styles,/\.print-qr-svg\{[\s\S]*?width:40mm;height:40mm/);
 assert.ok(labels.includes('className="print-sscc"><b>{x.sscc}</b>'));
 assert.ok(labels.includes('fontSize:x.lot.length>26'));
});

test('pallet label uses a dedicated physical 95 x 70 mm page without changing location-label A4 printing',()=>{
 assert.match(labels,/formato 95 × 70 mm/);
 assert.match(labels,/<b>95 × 70 mm<\/b> impresión individual/);
 assert.match(labels,/is-pallet-print/);
 assert.match(styles,/@page wms-pallet\{size:95mm 70mm;margin:0\}/);
 assert.match(styles,/width:95mm!important;height:70mm!important/);
 assert.match(styles,/\.print-qr-svg\{display:block;width:40mm;height:40mm/);
 assert.match(styles,/\.print-label-lot b\{display:block;font:900 32pt/);
 assert.doesNotMatch(styles,/@page\{size:95mm 70mm/);
});

test('print dialog is invoked synchronously from the user click using an isolated iframe document',()=>{
 assert.ok(labels.includes("import {flushSync} from 'react-dom';"));
 assert.ok(labels.includes("flushSync(()=>setPrintTarget(id));"));
 assert.ok(labels.includes("doc.close();"));
 assert.ok(labels.includes("printWindow.print();"));
 assert.doesNotMatch(labels,/document\\.fonts\\?\\.ready/);
 assert.doesNotMatch(labels,/requestAnimationFrame/);
});
test('pallets and location labels select separate named paper sizes',()=>{
 assert.doesNotMatch(styles,/@page wms-label\{size:75mm 50mm/);
 assert.doesNotMatch(styles,/\.labels-module\{page:wms-label/);
 assert.match(styles,/@page wms-pallet\{size:95mm 70mm;margin:0\}/);
 assert.match(styles,/@page wms-location\{size:75mm 50mm;margin:0\}/);
 assert.match(styles,/\.location-print-label\.is-print-target\{page:wms-location!important\}/);
});


test('label data requests fail independently and expose inventory and location diagnostics',()=>{
 assert.ok(labels.includes("fetchList('/api/wms/inventory')"));
 assert.ok(labels.includes("fetchList('/api/wms/locations')"));
 assert.ok(labels.includes("Promise.all(["));
 assert.ok(labels.includes("registros recibidos"));
 assert.ok(labels.includes("sin SSCC"));
 assert.ok(labels.includes("No se generarán identificadores ficticios"));
});
test('pallet and location labels print in isolated documents with independent physical page sizes',()=>{
 assert.ok(labels.includes("@page{size:95mm 70mm;margin:0}"));
 assert.ok(labels.includes("@page{size:75mm 50mm;margin:0}"));
 assert.ok(labels.includes("doc.write("));
 assert.ok(labels.includes("printWindow.print();"));
 assert.ok(labels.includes("No se enviará una etiqueta en blanco"));
});
test('locations API paginates beyond the PostgREST 1000-row cap',async()=>{
 const route=await readFile(new URL('../app/api/wms/[resource]/route.ts',import.meta.url),'utf8');
 assert.ok(route.includes("const pageSize=1000"));
 assert.ok(route.includes("'Range-Unit':'items'"));
 assert.ok(route.includes("offset+=pageSize"));
});

test('ZXing generates QR matrices for the current stored internal SSCC length range',()=>{
 const writer=new QRCodeWriter();
 for(const sscc of ['ABC123','WMS-000000000000000001']){
  const matrix=writer.encode(sscc,BarcodeFormat.QR_CODE,256,256,new Map());
  assert.ok(matrix.getWidth()>0);
  assert.ok(matrix.getHeight()>0);
 }
});
