/**
 * WMS Ranchillo — deterministic inventory domain engine.
 * Pure functions: callers persist the returned state atomically.
 * No authentication or external database dependency.
 */

export const WAREHOUSES = Object.freeze({
  INSUMOS: "INSUMOS",
  AND_INSUMOS: "AND_INSUMOS",
});

export const ROLES = Object.freeze([
  "ADMIN", "SUPERVISOR", "RECEPCION", "OPERADOR_BODEGA",
  "PICKING_DESPACHO", "CONTROL_CALIDAD", "AUDITOR",
]);

export function validateLocation(value) {
  return /^\d{1,3}-\d{1,3}-\d{1,3}$/.test(String(value ?? "").trim());
}

export function normalizeSku(value) {
  const sku = String(value ?? "").trim();
  if (!sku) throw new Error("El código de artículo es obligatorio");
  return sku; // Deliberately preserve leading zeroes.
}

function qty(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error("La cantidad debe ser mayor que cero");
  return n;
}

function clone(state) {
  const source = structuredClone(state ?? {});
  return {
    stock: Array.isArray(source.stock) ? source.stock : [],
    reservations: Array.isArray(source.reservations) ? source.reservations : [],
    movements: Array.isArray(source.movements) ? source.movements : [],
    audit: Array.isArray(source.audit) ? source.audit : [],
    operations: Array.isArray(source.operations) ? source.operations : [],
  };
}

function balanceKey(row) {
  return [row.sku, row.warehouse, row.location, row.lot ?? "", row.sscc ?? ""].join("|");
}

function writeAudit(next, event) {
  next.audit.push(Object.freeze({ ...event, at: event.at ?? new Date().toISOString() }));
}

function record(next, operation, actor, details, idempotencyKey) {
  if (!actor?.id) throw new Error("Se requiere identificar al operador");
  if (!idempotencyKey) throw new Error("Se requiere clave de idempotencia");
  if (next.operations.some(x => x.idempotencyKey === idempotencyKey)) {
    return { state: next, duplicate: true };
  }
  const op = { id: crypto.randomUUID(), type: operation, actorId: actor.id, actorName: actor.name ?? "", idempotencyKey, ...details, at: new Date().toISOString() };
  next.operations.push(op);
  writeAudit(next, { operationId: op.id, actorId: actor.id, actorName: op.actorName, action: operation, details });
  return { state: next, duplicate: false, operationId: op.id };
}

function movement(next, actor, type, row, delta, details = {}) {
  const before = Number(row.quantity ?? 0);
  const after = before + delta;
  if (after < 0) throw new Error("Stock insuficiente");
  row.quantity = after;
  next.movements.push({
    id: crypto.randomUUID(), actorId: actor.id, actorName: actor.name ?? "",
    type, sku: row.sku, lot: row.lot ?? null, sscc: row.sscc ?? null,
    warehouse: row.warehouse, location: row.location, quantityDelta: delta,
    balanceBefore: before, balanceAfter: after, ...details,
    at: new Date().toISOString(),
  });
}

function findBalance(next, item) {
  return next.stock.find(x => balanceKey(x) === balanceKey(item));
}

function applyOperation(state, actor, type, details, idempotencyKey, fn) {
  const next = clone(state);
  const prior = next.operations.find(x => x.idempotencyKey === idempotencyKey);
  if (prior && prior.type !== type) throw new Error("La clave de idempotencia ya fue utilizada por otra operación");
  if (prior) return { state: next, duplicate: true, operationId: prior.id };
  const result = fn(next);
  const saved = record(next, type, actor, details, idempotencyKey);
  return { ...saved, state: next, ...result };
}

export function receiveStock(state, actor, item, idempotencyKey) {
  const amount = qty(item.quantity);
  const sku = normalizeSku(item.sku);
  if (!Object.values(WAREHOUSES).includes(item.warehouse)) throw new Error("Bodega no válida");
  if (item.warehouse === WAREHOUSES.INSUMOS && !validateLocation(item.location)) throw new Error("Ubicación debe usar Pasillo-Columna-Nivel");
  return applyOperation(state, actor, "RECEPCION", { sku, quantity: amount, warehouse: item.warehouse }, idempotencyKey, next => {
    let row = findBalance(next, { ...item, sku });
    if (!row) {
      row = { sku, description: String(item.description ?? ""), warehouse: item.warehouse, location: item.location ?? "RECEPCION", lot: item.lot ?? "", sscc: item.sscc ?? "", quantity: 0, reserved: 0, status: item.status ?? "DISPONIBLE", expiryDate: item.expiryDate ?? null, kgNet: 0, kgGross: 0, sourceItem: item.sourceItem ?? null, uiId: item.uiId ?? null };
      next.stock.push(row);
    }
    row.kgNet = Number(row.kgNet ?? 0) + Number(item.kgNet ?? 0);
    row.kgGross = Number(row.kgGross ?? 0) + Number(item.kgGross ?? 0);
    movement(next, actor, "RECEPCION", row, amount, { reference: item.reference ?? null });
    return { balance: row.quantity };
  });
}

export function transferStock(state, actor, from, to, amount, idempotencyKey) {
  const n = qty(amount);
  if (!Object.values(WAREHOUSES).includes(from?.warehouse) || !Object.values(WAREHOUSES).includes(to?.warehouse)) {
    throw new Error("Bodega de origen o destino no válida");
  }
  if (!String(from?.location ?? "").trim() || !String(to?.location ?? "").trim()) {
    throw new Error("Se requiere ubicación de origen y destino");
  }
  if (from.warehouse === WAREHOUSES.INSUMOS && !validateLocation(from.location)) {
    throw new Error("Ubicación de origen debe usar Pasillo-Columna-Nivel");
  }
  if (to.warehouse === WAREHOUSES.INSUMOS && !validateLocation(to.location)) {
    throw new Error("Ubicación destino debe usar Pasillo-Columna-Nivel");
  }
  if (from.warehouse === to.warehouse && from.location === to.location && (from.lot ?? "") === (to.lot ?? "") && (from.sscc ?? "") === (to.sscc ?? "")) {
    throw new Error("El origen y destino del traslado no pueden ser iguales");
  }
  return applyOperation(state, actor, "TRASLADO", { from, to, quantity: n }, idempotencyKey, next => {
    const source = findBalance(next, from);
    if (!source || source.quantity - source.reserved < n) throw new Error("Disponible insuficiente en origen");
    if (source.sscc && n !== Number(source.quantity)) throw new Error("No se permite trasladar parcialmente una unidad logística identificada");
    const sourceQuantity = Number(source.quantity);
    const movedNet = sourceQuantity > 0 ? Number(source.kgNet ?? 0) * n / sourceQuantity : 0;
    const movedGross = sourceQuantity > 0 ? Number(source.kgGross ?? 0) * n / sourceQuantity : 0;
    movement(next, actor, "TRASLADO_SALIDA", source, -n, { destination: to });
    source.kgNet = Math.max(0, Number(source.kgNet ?? 0) - movedNet);
    source.kgGross = Math.max(0, Number(source.kgGross ?? 0) - movedGross);
    let target = findBalance(next, { ...source, ...to });
    if (!target) { target = { ...source, ...to, quantity: 0, reserved: 0, kgNet: 0, kgGross: 0 }; next.stock.push(target); }
    target.kgNet = Number(target.kgNet ?? 0) + movedNet;
    target.kgGross = Number(target.kgGross ?? 0) + movedGross;
    movement(next, actor, "TRASLADO_ENTRADA", target, n, { origin: from });
    return { balance: target.quantity };
  });
}

export function reserveStock(state, actor, item, amount, idempotencyKey) {
  const n = qty(amount);
  if (!item?.sku || !item?.warehouse || !item?.location) throw new Error("Se requiere identificar el saldo a reservar");
  return applyOperation(state, actor, "RESERVA", { item, quantity: n }, idempotencyKey, next => {
    const row = findBalance(next, item);
    if (!row || row.quantity - row.reserved < n) throw new Error("Disponible insuficiente para reservar");
    row.reserved = Number(row.reserved ?? 0) + n;
    writeAudit(next, { actorId: actor.id, action: "RESERVA_STOCK", sku: row.sku, quantity: n, balance: row.quantity, reserved: row.reserved });
    return { reserved: row.reserved, available: row.quantity - row.reserved };
  });
}

export function releaseReservation(state, actor, item, amount, idempotencyKey) {
  const n = qty(amount);
  if (!item?.sku || !item?.warehouse || !item?.location) throw new Error("Se requiere identificar el saldo de la reserva");
  return applyOperation(state, actor, "LIBERAR_RESERVA", { item, quantity: n }, idempotencyKey, next => {
    const row = findBalance(next, item);
    if (!row || Number(row.reserved ?? 0) < n) throw new Error("La reserva a liberar no existe");
    row.reserved -= n;
    writeAudit(next, { actorId: actor.id, action: "LIBERAR_RESERVA_STOCK", sku: row.sku, quantity: n, reserved: row.reserved });
    return { reserved: row.reserved, available: row.quantity - row.reserved };
  });
}

export function dispatchStock(state, actor, item, amount, idempotencyKey) {
  const n = qty(amount);
  if (!item?.sku || !item?.warehouse || !item?.location) throw new Error("Se requiere identificar el saldo a despachar");
  return applyOperation(state, actor, "DESPACHO", { item, quantity: n }, idempotencyKey, next => {
    const row = findBalance(next, item);
    if (!row || row.quantity - row.reserved < n) throw new Error("Disponible insuficiente para despachar");
    if (row.sscc && n !== Number(row.quantity)) throw new Error("No se permite despachar parcialmente una unidad logística identificada");
    const beforeQuantity = Number(row.quantity);
    const movedNet = beforeQuantity > 0 ? Number(row.kgNet ?? 0) * n / beforeQuantity : 0;
    const movedGross = beforeQuantity > 0 ? Number(row.kgGross ?? 0) * n / beforeQuantity : 0;
    movement(next, actor, "DESPACHO", row, -n);
    row.kgNet = Math.max(0, Number(row.kgNet ?? 0) - movedNet);
    row.kgGross = Math.max(0, Number(row.kgGross ?? 0) - movedGross);
    return { balance: row.quantity };
  });
}

export function adjustStock(state, actor, item, countedQuantity, reason, idempotencyKey) {
  const counted = Number(countedQuantity);
  if (!Number.isFinite(counted) || counted < 0) throw new Error("El conteo debe ser cero o mayor");
  if (!String(reason ?? "").trim()) throw new Error("El motivo del ajuste es obligatorio");
  return applyOperation(state, actor, "AJUSTE_INVENTARIO", { item, countedQuantity: counted, reason }, idempotencyKey, next => {
    const row = findBalance(next, item);
    if (!row) throw new Error("No existe saldo para ajustar");
    const delta = counted - row.quantity;
    if (delta < 0 && row.quantity + delta < Number(row.reserved ?? 0)) throw new Error("El ajuste dejaría reservas sin respaldo");
    movement(next, actor, "AJUSTE", row, delta, { reason });
    return { balance: row.quantity, difference: delta };
  });
}

export function listFefoCandidates(stock, sku, warehouse = WAREHOUSES.INSUMOS) {
  return (stock ?? []).filter(x => x.sku === sku && x.warehouse === warehouse && x.status === "DISPONIBLE" && x.quantity > (x.reserved ?? 0))
    .sort((a, b) => String(a.expiryDate ?? "9999-12-31").localeCompare(String(b.expiryDate ?? "9999-12-31")));
}

export function inventorySummary(stock = []) {
  return stock.reduce((acc, row) => {
    acc.skus.add(row.sku);
    acc.physical += Number(row.quantity ?? 0);
    acc.reserved += Number(row.reserved ?? 0);
    acc.available += Number(row.quantity ?? 0) - Number(row.reserved ?? 0);
    return acc;
  }, { skus: new Set(), physical: 0, reserved: 0, available: 0 });
}
