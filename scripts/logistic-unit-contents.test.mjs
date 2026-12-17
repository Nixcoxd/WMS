import test from "node:test";
import assert from "node:assert/strict";
import { createInternalLogisticUnit, appendInternalLogisticUnitContents } from "../lib/logistic-units.mjs";

test("una unidad logística puede contener varios SKU y lotes", () => {
  const unit = createInternalLogisticUnit({
    idFactory: () => "11111111-1111-4111-8111-111111111111",
    contents: [{ sku: "000123", description: "Artículo A", lot: "L1", quantity: 10, unit: "UN" }],
  });
  const pallet = appendInternalLogisticUnitContents(unit, [
    { sku: "000456", description: "Artículo B", lot: "L2", quantity: 5, unit: "UN" },
    { sku: "000123", description: "Artículo A", lot: "L3", quantity: 2, unit: "UN" },
  ]);
  assert.equal(pallet.internalId, unit.internalId);
  assert.equal(pallet.contents.length, 3);
  assert.equal(pallet.totalQuantity, 17);
  assert.equal(pallet.contents[0].sku, "000123");
  assert.equal(pallet.contents[1].sku, "000456");
});

test("rechaza líneas de contenido inválidas", () => {
  const unit = createInternalLogisticUnit({
    idFactory: () => "22222222-2222-4222-8222-222222222222",
    contents: [{ sku: "A", description: "Artículo A", quantity: 1 }],
  });
  assert.throws(() => appendInternalLogisticUnitContents(unit, [{ sku: "", description: "X", quantity: 1 }]), /SKU y descripción/);
  assert.throws(() => appendInternalLogisticUnitContents(unit, [{ sku: "B", description: "B", quantity: 0 }]), /Cantidad/);
});
