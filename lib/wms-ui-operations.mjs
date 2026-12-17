import {
  receiveStock, transferStock, reserveStock, releaseReservation,
  dispatchStock, adjustStock,
} from "./wms-engine.mjs";

const toDomainWarehouse = value => value === "and insumos" ? "AND_INSUMOS" : value;
const fromDomainWarehouse = value => value === "AND_INSUMOS" ? "and insumos" : value;
const keyOf = x => [String(x.sku ?? x.codigoArticulo ?? ""), String(x.warehouse ?? x.almacen ?? ""), String(x.location ?? x.ubicacion ?? ""), String(x.lot ?? x.lote ?? ""), String(x.sscc ?? "")].join("|");

export function createDomainState(items = []) {
  return {
    stock: (items ?? []).map(item => ({
      uiId: item.id,
      sku: String(item.codigoArticulo ?? ""),
      description: String(item.articulo ?? ""),
      warehouse: toDomainWarehouse(item.almacen),
      location: String(item.ubicacion ?? ""),
      lot: String(item.lote ?? ""),
      sscc: String(item.sscc ?? ""),
      quantity: Number(item.totalUnids ?? 0),
      reserved: Number(item.reserva ?? 0),
      status: "DISPONIBLE",
      expiryDate: item.fechaVencimiento || null,
      kgNet: Number(item.kgNeto ?? 0),
      kgGross: Number(item.kgBruto ?? 0),
      sourceItem: { ...item },
    })),
    reservations: [],
    movements: [],
    audit: [],
    operations: [],
  };
}

export function hydrateDomainState(items = [], persisted = null) {
  if (persisted && persisted.version === 1 && Array.isArray(persisted.state?.stock) && Array.isArray(persisted.state?.operations)) {
    return persisted.state;
  }
  return createDomainState(items);
}

export function toDomainItem(item) {
  return {
    sku: String(item.codigoArticulo ?? ""),
    warehouse: toDomainWarehouse(item.almacen),
    location: String(item.ubicacion ?? ""),
    lot: String(item.lote ?? ""),
    sscc: String(item.sscc ?? ""),
  };
}

function fromDomainStock(stock, currentItems) {
  const currentByKey = new Map((currentItems ?? []).map(item => [keyOf(item), item]));
  const usedIds = new Set();
  return stock.map(row => {
    const key = keyOf(row);
    const previous = currentByKey.get(key) ?? row.sourceItem ?? {};
    let id = previous.id ?? row.uiId;
    if (!id || usedIds.has(id)) id = crypto.randomUUID();
    usedIds.add(id);
    const totalUnids = Number(row.quantity ?? 0);
    const reserva = Number(row.reserved ?? 0);
    return {
      ...previous,
      id,
      codigoArticulo: String(row.sku),
      articulo: String(row.description ?? previous.articulo ?? ""),
      almacen: fromDomainWarehouse(row.warehouse),
      ubicacion: String(row.location ?? ""),
      lote: String(row.lot ?? ""),
      sscc: String(row.sscc ?? ""),
      totalUnids,
      reserva,
      disponible: Math.max(0, totalUnids - reserva),
      kgNeto: row.kgNet ?? previous.kgNeto ?? 0,
      kgBruto: row.kgGross ?? previous.kgBruto ?? 0,
    };
  });
}

/**
 * Runs one business operation through the deterministic domain engine and
 * returns both the next domain state and the UI projection. The caller must
 * persist both together. This is a browser/offline adapter, not a server
 * transaction or multi-user persistence layer.
 */
export function applyUiOperation({ state, items, actor, operation, payload, idempotencyKey }) {
  if (!state || !Array.isArray(state.stock)) throw new Error("El motor WMS no está inicializado");
  if (!actor?.id || !String(actor.name ?? "").trim()) throw new Error("Identifica al operador antes de ejecutar operaciones");
  let result;
  switch (operation) {
    case "RECEPCION":
      result = receiveStock(state, actor, {
        sku: payload.item.codigoArticulo,
        description: payload.item.articulo,
        warehouse: toDomainWarehouse(payload.item.almacen),
        location: payload.item.ubicacion,
        lot: payload.item.lote,
        sscc: payload.item.sscc,
        quantity: payload.quantity,
        expiryDate: payload.item.fechaVencimiento || null,
        kgNet: Number(payload.item.kgNeto ?? 0),
        kgGross: Number(payload.item.kgBruto ?? 0),
        sourceItem: { ...payload.item },
        uiId: payload.item.id,
      }, idempotencyKey);
      break;
    case "TRASLADO":
      result = transferStock(state, actor, toDomainItem(payload.item), {
        warehouse: toDomainWarehouse(payload.warehouse),
        location: payload.location,
        lot: payload.item.lote,
        sscc: payload.item.sscc,
      }, payload.quantity, idempotencyKey);
      break;
    case "RESERVA":
      result = reserveStock(state, actor, toDomainItem(payload.item), payload.quantity, idempotencyKey);
      break;
    case "LIBERAR_RESERVA":
      result = releaseReservation(state, actor, toDomainItem(payload.item), payload.quantity, idempotencyKey);
      break;
    case "DESPACHO":
      result = dispatchStock(state, actor, toDomainItem(payload.item), payload.quantity, idempotencyKey);
      break;
    case "CONTEO":
      result = adjustStock(state, actor, toDomainItem(payload.item), payload.quantity, payload.reason, idempotencyKey);
      break;
    default:
      throw new Error("Operación WMS no soportada por el motor");
  }
  return {
    state: result.state,
    items: fromDomainStock(result.state.stock, items),
    duplicate: Boolean(result.duplicate),
    operationId: result.operationId ?? null,
  };
}

/** @param {Array<Record<string, unknown>>} items @param {{operations?:Array<Record<string, unknown>>,movements?:Array<Record<string, unknown>>,audit?:Array<Record<string, unknown>>,reservations?:Array<unknown>} | null} [previous] */
export function rebaseDomainState(items = [], previous = null) {
  const fresh = createDomainState(items);
  return {
    ...fresh,
    operations: Array.isArray(previous?.operations) ? previous.operations : [],
    movements: Array.isArray(previous?.movements) ? previous.movements : [],
    audit: Array.isArray(previous?.audit) ? previous.audit : [],
    reservations: Array.isArray(previous?.reservations) ? previous.reservations : [],
  };
}
