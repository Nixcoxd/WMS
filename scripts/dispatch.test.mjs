import test from "node:test";
import assert from "node:assert/strict";
import { createDispatchGuide, nextDispatchNumber } from "../lib/dispatch.mjs";

test("correlativo interno avanza sin repetir",()=>{
  assert.equal(nextDispatchNumber(["WMS-000001","WMS-000009"]),"WMS-000010");
});
test("guía calcula bultos y totales desde líneas",()=>{
  const guide=createDispatchGuide({number:"WMS-000001",customer:{name:"Cliente"},destination:"Santiago",lines:[{sku:"0001",description:"Producto",quantity:3,sscc:"WMS-UL-123e4567-e89b-12d3-a456-426614174000",netWeight:2,grossWeight:2.5}]});
  assert.equal(guide.packageCount,1);
  assert.equal(guide.totalQuantity,3);
  assert.equal(guide.taxDocument,false);
});
test("guía rechaza línea sin identificador interno",()=>{
  assert.throws(()=>createDispatchGuide({number:"WMS-000002",customer:{name:"Cliente"},destination:"Santiago",lines:[{sku:"1",description:"Producto",quantity:1}]}),/WMS-UL/);
});
