import test from "node:test";
import assert from "node:assert/strict";
import { findCatalogItem, normalizeSku, uniqueCatalog, validateCatalogItem } from "../lib/catalog.mjs";

test("SKU conserva ceros iniciales", () => {
  assert.equal(normalizeSku("000781"), "000781");
});
test("busca coincidencia exacta por SKU", () => {
  const rows=[{codigoArticulo:"0001",articulo:"Harina"},{codigoArticulo:"01",articulo:"Azúcar"}];
  assert.equal(findCatalogItem(rows,"0001").articulo,"Harina");
  assert.equal(findCatalogItem(rows,"1"),null);
});
test("maestro único conserva primera ficha de cada SKU", () => {
  const rows=[{codigoArticulo:"A",articulo:"Producto A"},{codigoArticulo:"A",articulo:"Otra descripción"},{codigoArticulo:"B",articulo:"Producto B"}];
  assert.deepEqual(uniqueCatalog(rows).map(x=>x.codigoArticulo),["A","B"]);
});
test("valida descripción al crear artículo", () => {
  assert.throws(()=>validateCatalogItem({codigoArticulo:"0002",articulo:""}),/Falta descripción/);
});
