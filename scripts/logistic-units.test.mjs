import test from "node:test";
import assert from "node:assert/strict";
import { assertNotGs1Sscc, createInternalLogisticUnit } from "../lib/logistic-units.mjs";

test("crea identificador logístico interno claramente no GS1",()=>{
  const unit=createInternalLogisticUnit({idFactory:()=>"a1b2c3d4-e5f6-7890-abcd-ef1234567890",contents:[{sku:"0001",description:"Producto",quantity:4}]});
  assert.equal(unit.internalId,"WMS-UL-a1b2c3d4-e5f6-7890-abcd-ef1234567890");
  assert.equal(unit.identifierType,"INTERNAL_WMS");
  assert.equal(unit.gs1Sscc,null);
  assert.equal(unit.totalQuantity,4);
});
test("no permite unidad logística vacía ni cantidades inválidas",()=>{
  assert.throws(()=>createInternalLogisticUnit({contents:[]}),/al menos un artículo/);
  assert.throws(()=>createInternalLogisticUnit({contents:[{sku:"1",description:"Producto",quantity:0}]}),/Cantidad/);
});
test("bloquea identificador interno duplicado",()=>{
  const id="a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  assert.throws(()=>createInternalLogisticUnit({idFactory:()=>id,existing:[{internalId:`WMS-UL-${id}`}],contents:[{sku:"1",description:"Producto",quantity:1}]}),/único/);
});
test("rechaza representar un número GS1 de 18 dígitos sin prefijo autorizado",()=>{
  assert.throws(()=>assertNotGs1Sscc("007800000000000014"),/prefijo autorizado/);
});
