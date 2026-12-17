import test from "node:test";
import assert from "node:assert/strict";
import { validateWmsBackup } from "../lib/backup.mjs";

const backup = () => ({version:1,items:[{id:"i1",codigoArticulo:"000123",articulo:"Artículo A",totalUnids:10,reserva:2}],moves:[{id:"m1",type:"RECEPCIÓN",sku:"000123",qty:10}],guides:[{number:"GUIA-1",lines:[]}],issuer:{name:"Bodega"},operatorName:"Operador"});

test("valida backup completo y conserva SKU con ceros iniciales en round-trip JSON",()=>{
  const restored=validateWmsBackup(JSON.parse(JSON.stringify(backup())));
  assert.equal(restored.items[0].codigoArticulo,"000123");
  assert.equal(restored.items[0].disponible,undefined);
  assert.equal(restored.guides.length,1);
  assert.equal(restored.issuer.name,"Bodega");
});

test("rechaza respaldo incompatible sin producir un objeto restaurable",()=>{
  assert.throws(()=>validateWmsBackup({version:2,items:[],moves:[]}),/Versión/);
  assert.throws(()=>validateWmsBackup({...backup(),items:[{codigoArticulo:123,articulo:"A",totalUnids:1,reserva:0}]}),/SKU debe conservarse como texto/);
  assert.throws(()=>validateWmsBackup({...backup(),items:[{codigoArticulo:"A",articulo:"A",totalUnids:2,reserva:3}]}),/Cantidades inválidas/);
  assert.throws(()=>validateWmsBackup({...backup(),guides:{}}),/Historial de guías/);
});

test("respaldo conserva operaciones, auditoría y movimientos del motor WMS",()=>{
  const state={version:1,state:{stock:[{sku:"000123",warehouse:"",lot:"",sscc:"",quantity:10,reserved:2}],reservations:[],movements:[{id:"dm1"}],audit:[{id:"a1"}],operations:[{id:"op1",type:"RECEPCION",idempotencyKey:"receipt-1"}]}};
  const restored=validateWmsBackup({...backup(),domainState:state});
  assert.equal(restored.domainState.state.operations[0].idempotencyKey,"receipt-1");
  assert.equal(restored.domainState.state.audit.length,1);
  assert.equal(restored.domainState.state.movements.length,1);
});

test("rechaza estado de motor WMS corrupto",()=>{
  assert.throws(()=>validateWmsBackup({...backup(),domainState:{version:1,state:{stock:[],operations:[]}}}),/Historial del motor/);
  assert.throws(()=>validateWmsBackup({...backup(),domainState:{version:1,state:{stock:[{sku:"A",quantity:1,reserved:2}],reservations:[],movements:[],audit:[],operations:[]}}}),/Saldo del motor/);
});

test("rechaza respaldo cuando el saldo del motor no coincide con el inventario visible",()=>{
  const domainState={version:1,state:{stock:[{sku:"000123",warehouse:"INSUMOS",location:"01-01-01",lot:"",sscc:"",quantity:99,reserved:2}],reservations:[],movements:[],audit:[],operations:[]}};
  assert.throws(()=>validateWmsBackup({...backup(),domainState}),/no coincide entre inventario y motor/);
});
