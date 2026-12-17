import test from "node:test";
import assert from "node:assert/strict";
import {
  receiveStock, transferStock, reserveStock, releaseReservation,
  dispatchStock, adjustStock, listFefoCandidates, validateLocation,
  normalizeSku, inventorySummary,
} from "../lib/wms-engine.mjs";

const actor = { id: "operator-01", name: "Operador de prueba" };
const item = { sku: "000123", warehouse: "INSUMOS", location: "01-02-03", lot: "L-01", sscc: "WMS-UL-TEST-0001" };

test("valida ubicaciones y conserva ceros a la izquierda del SKU", () => {
  assert.equal(validateLocation("01-02-03"), true);
  assert.equal(validateLocation("A-02-03"), false);
  assert.equal(normalizeSku("000123"), "000123");
});

test("recepción crea saldo y movimiento trazable; idempotencia evita duplicar", () => {
  const a = receiveStock({}, actor, { ...item, quantity: 100 }, "receipt-1");
  assert.equal(a.state.stock[0].quantity, 100);
  assert.equal(a.state.movements.length, 1);
  const b = receiveStock(a.state, actor, { ...item, quantity: 100 }, "receipt-1");
  assert.equal(b.duplicate, true);
  assert.equal(b.state.stock[0].quantity, 100);
});

test("reserva, liberación y despacho respetan disponible", () => {
  const unlabelled = { ...item, sscc: "" };
  let s = receiveStock({}, actor, { ...unlabelled, quantity: 50 }, "r-1").state;
  s = reserveStock(s, actor, unlabelled, 20, "r-2").state;
  assert.equal(s.stock[0].reserved, 20);
  assert.throws(() => dispatchStock(s, actor, unlabelled, 31, "r-3"), /Disponible insuficiente/);
  s = releaseReservation(s, actor, unlabelled, 5, "r-4").state;
  s = dispatchStock(s, actor, unlabelled, 30, "r-5").state;
  assert.equal(s.stock[0].quantity, 20);
  assert.equal(s.stock[0].reserved, 15);
});

test("traslado descuenta origen y suma destino sin perder trazabilidad", () => {
  const unlabelled = { ...item, sscc: "" };
  let s = receiveStock({}, actor, { ...unlabelled, quantity: 40 }, "t-1").state;
  s = transferStock(s, actor, unlabelled, { warehouse: "INSUMOS", location: "02-01-01" }, 12, "t-2").state;
  assert.equal(s.stock.find(x => x.location === "01-02-03").quantity, 28);
  assert.equal(s.stock.find(x => x.location === "02-01-01").quantity, 12);
  assert.equal(s.movements.length, 3);
});

test("ajuste requiere motivo y no deja reservas sin respaldo", () => {
  let s = receiveStock({}, actor, { ...item, quantity: 25 }, "a-1").state;
  s = reserveStock(s, actor, item, 10, "a-2").state;
  assert.throws(() => adjustStock(s, actor, item, 5, "conteo", "a-3"), /reservas sin respaldo/);
  s = adjustStock(s, actor, item, 18, "conteo físico", "a-4").state;
  assert.equal(s.stock[0].quantity, 18);
});

test("FEFO ordena lotes por vencimiento y resumen calcula físico/reservado/disponible", () => {
  const s = receiveStock({}, actor, { ...item, quantity: 10, lot: "L2", sscc: "2", expiryDate: "2027-12-01" }, "f-1").state;
  const s2 = receiveStock(s, actor, { ...item, quantity: 5, lot: "L1", sscc: "1", expiryDate: "2027-01-01" }, "f-2").state;
  assert.equal(listFefoCandidates(s2.stock, item.sku)[0].lot, "L1");
  const summary = inventorySummary(s2.stock);
  assert.equal(summary.physical, 15);
  assert.equal(summary.available, 15);
  assert.equal(summary.skus.size, 1);
});


test("traslado valida bodegas, ubicación de rack y evita movimientos al mismo origen", () => {
  const s = receiveStock({}, actor, { ...item, quantity: 10 }, "boundary-r-1").state;
  assert.throws(
    () => transferStock(s, actor, item, { warehouse: "OTRA", location: "MUELLE" }, 1, "boundary-t-1"),
    /Bodega de origen o destino no válida/
  );
  assert.throws(
    () => transferStock(s, actor, item, { warehouse: "INSUMOS", location: "MUELLE" }, 1, "boundary-t-2"),
    /Ubicación destino debe usar Pasillo-Columna-Nivel/
  );
  assert.throws(
    () => transferStock(s, actor, item, { warehouse: "INSUMOS", location: item.location, lot: item.lot, sscc: item.sscc }, 1, "boundary-t-3"),
    /no pueden ser iguales/
  );
  assert.equal(s.stock[0].quantity, 10, "una operación inválida no debe alterar el saldo original");
});

test("traslado completo a muelle conserva SKU, lote y saldo total", () => {
  let s = receiveStock({}, actor, { ...item, quantity: 7 }, "dock-r-1").state;
  s = transferStock(s, actor, item, { warehouse: "AND_INSUMOS", location: "MUELLE" }, 7, "dock-t-1").state;
  assert.equal(s.stock.find(x => x.warehouse === "INSUMOS").quantity, 0);
  const dock = s.stock.find(x => x.warehouse === "AND_INSUMOS");
  assert.equal(dock.quantity, 7);
  assert.equal(dock.sku, "000123");
  assert.equal(dock.lot, "L-01");
  assert.equal(s.stock.reduce((sum, row) => sum + row.quantity, 0), 7);
});

test("idempotencia evita duplicar traslados aunque se reintente la misma orden", () => {
  const unlabelled = { ...item, sscc: "" };
  let s = receiveStock({}, actor, { ...unlabelled, quantity: 20 }, "idem-transfer-r").state;
  const first = transferStock(s, actor, unlabelled, { warehouse: "AND_INSUMOS", location: "MUELLE" }, 5, "idem-transfer-t");
  const retry = transferStock(first.state, actor, unlabelled, { warehouse: "AND_INSUMOS", location: "MUELLE" }, 5, "idem-transfer-t");
  assert.equal(retry.duplicate, true);
  assert.equal(retry.state.stock.reduce((sum, row) => sum + row.quantity, 0), 20);
  assert.equal(retry.state.movements.length, first.state.movements.length);
  assert.equal(retry.state.audit.length, first.state.audit.length);
});

test("despacho es idempotente, auditable y nunca deja saldo negativo", () => {
  const unlabelled = { ...item, sscc: "" };
  let s = receiveStock({}, actor, { ...unlabelled, quantity: 12 }, "idem-dispatch-r").state;
  s = reserveStock(s, actor, unlabelled, 3, "idem-dispatch-reserve").state;
  const first = dispatchStock(s, actor, unlabelled, 9, "idem-dispatch-out");
  const retry = dispatchStock(first.state, actor, unlabelled, 9, "idem-dispatch-out");
  assert.equal(retry.duplicate, true);
  assert.equal(retry.state.stock[0].quantity, 3);
  assert.equal(retry.state.stock[0].reserved, 3);
  assert.equal(retry.state.movements.filter(x => x.type === "DESPACHO").length, 1);
  assert.equal(retry.state.audit.filter(x => x.action === "DESPACHO").length, 1);
  assert.throws(() => dispatchStock(retry.state, actor, item, 1, "idem-dispatch-overdraw"), /Disponible insuficiente/);
  assert.equal(retry.state.stock[0].quantity, 3);
});


test("el motor bloquea transferencias y despachos parciales de unidades logísticas", () => {
  let s = receiveStock({}, actor, { ...item, quantity: 10 }, "unit-guard-r").state;
  assert.throws(
    () => transferStock(s, actor, item, { warehouse: "AND_INSUMOS", location: "MUELLE" }, 4, "unit-guard-t"),
    /No se permite trasladar parcialmente una unidad logística identificada/
  );
  assert.throws(
    () => dispatchStock(s, actor, item, 4, "unit-guard-d"),
    /No se permite despachar parcialmente una unidad logística identificada/
  );
  assert.equal(s.stock[0].quantity, 10, "las operaciones rechazadas no deben mutar el estado original");
  const fullTransfer = transferStock(s, actor, item, { warehouse: "AND_INSUMOS", location: "MUELLE" }, 10, "unit-guard-full-t");
  assert.equal(fullTransfer.state.stock.find(x => x.warehouse === "INSUMOS").quantity, 0);
  assert.equal(fullTransfer.state.stock.find(x => x.warehouse === "AND_INSUMOS").quantity, 10);
});


test("una clave de idempotencia no puede reutilizarse para otra operación", () => {
  const received = receiveStock({}, actor, { ...item, quantity: 6 }, "cross-op-key");
  assert.throws(
    () => dispatchStock(received.state, actor, item, 1, "cross-op-key"),
    /clave de idempotencia ya fue utilizada por otra operación/
  );
  assert.equal(received.state.stock[0].quantity, 6);
  assert.equal(received.state.movements.length, 1);
});

import { createDomainState, hydrateDomainState, applyUiOperation } from "../lib/wms-ui-operations.mjs";

test("adaptador UI ejecuta recepción, reserva, traslado y despacho con un único estado de dominio", () => {
  const actor = { id: "operador-ui", name: "Operador UI" };
  const initial = [{
    id: "ui-row-1", createdAt: "2026-12-17T00:00:00.000Z",
    codigoArticulo: "000045", articulo: "Producto prueba", lote: "L-UI",
    ubicacion: "01-01-01", totalUnids: 0, reserva: 0, disponible: 0,
    kgNeto: 0, kgBruto: 0, sscc: "WMS-UL-UI-1", almacen: "INSUMOS",
    ssccPadre: "", fechaRecepcion: "", fechaProduccion: "", fechaVencimiento: "",
    info1: "", info2: "", cantEmpaques: 0, codEmpaque: ""
  }];
  let state = createDomainState(initial);
  let items = initial;
  const run = (operation, payload, key) => {
    const result = applyUiOperation({ state, items, actor, operation, payload, idempotencyKey: key });
    state = result.state;
    items = result.items;
    return result;
  };
  run("RECEPCION", { item: initial[0], quantity: 8 }, "ui-receive");
  assert.equal(items[0].totalUnids, 8);
  run("RESERVA", { item: items[0], quantity: 2 }, "ui-reserve");
  assert.equal(items[0].disponible, 6);
  run("LIBERAR_RESERVA", { item: items[0], quantity: 2 }, "ui-release");
  run("TRASLADO", { item: items[0], warehouse: "and insumos", location: "MUELLE", quantity: 8 }, "ui-transfer");
  assert.equal(items.find(x => x.almacen === "and insumos").totalUnids, 8);
  run("DESPACHO", { item: items.find(x => x.almacen === "and insumos"), quantity: 8 }, "ui-dispatch");
  assert.equal(items.find(x => x.almacen === "and insumos").totalUnids, 0);
  assert.equal(state.movements.length, 4);
  assert.equal(state.audit.length >= 4, true);
});

test("adaptador conserva el estado persistido y rechaza operador no identificado", () => {
  const seed = [{ id: "r", codigoArticulo: "001", articulo: "A", lote: "L", ubicacion: "01-01-01", totalUnids: 3, reserva: 0, disponible: 3, almacen: "INSUMOS", sscc: "" }];
  const state = createDomainState(seed);
  assert.equal(hydrateDomainState(seed, { version: 1, state }), state);
  assert.throws(() => applyUiOperation({ state, items: seed, actor: { id: "x", name: "" }, operation: "RESERVA", payload: { item: seed[0], quantity: 1 }, idempotencyKey: "k" }), /Identifica al operador/);
});

test("pesos neto y bruto se conservan proporcionalmente en traslados y despachos parciales", () => {
  const unlabelled = { ...item, sscc: "" };
  let state = receiveStock({}, actor, { ...unlabelled, quantity: 10, kgNet: 100, kgGross: 120 }, "weight-r").state;
  state = transferStock(state, actor, unlabelled, { warehouse: "AND_INSUMOS", location: "MUELLE" }, 4, "weight-t").state;
  const source = state.stock.find(x => x.warehouse === "INSUMOS");
  const dock = state.stock.find(x => x.warehouse === "AND_INSUMOS");
  assert.equal(source.kgNet, 60);
  assert.equal(source.kgGross, 72);
  assert.equal(dock.kgNet, 40);
  assert.equal(dock.kgGross, 48);
  state = dispatchStock(state, actor, { ...unlabelled, warehouse: "AND_INSUMOS", location: "MUELLE" }, 2, "weight-d").state;
  const remaining = state.stock.find(x => x.warehouse === "AND_INSUMOS");
  assert.equal(remaining.kgNet, 20);
  assert.equal(remaining.kgGross, 24);
});
