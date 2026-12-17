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
