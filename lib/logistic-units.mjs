/**
 * WMS Ranchillo internal logistic-unit identifiers.
 *
 * These identifiers are intentionally NOT GS1 SSCCs and must never be
 * encoded as GS1 AI (00). They are suitable for internal development and
 * migration staging until the company obtains an authorized GS1 prefix and
 * a central transactional sequence service.
 */
export const INTERNAL_LU_PREFIX = "WMS-UL";

/** @param {{existing?: Array<{internalId?: string}>, contents?: Array<{sku?: string, description?: string, lot?: string, expiryDate?: string|null, quantity?: number, unit?: string}>, createdAt?: string, idFactory?: () => string}} [options] */
export function createInternalLogisticUnit({ existing = [], contents = [], createdAt = new Date().toISOString(), idFactory = () => crypto.randomUUID() } = {}) {
  if (!Array.isArray(contents) || contents.length === 0) {
    throw new Error("La unidad logística debe contener al menos un artículo");
  }
  const normalizedContents = contents.map(line => {
    const sku = String(line.sku ?? "").trim();
    const description = String(line.description ?? "").trim();
    const quantity = Number(line.quantity);
    if (!sku || !description) throw new Error("Cada contenido requiere SKU y descripción");
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Cantidad de contenido inválida");
    return {
      sku,
      description,
      lot: String(line.lot ?? ""),
      expiryDate: line.expiryDate ?? null,
      quantity,
      unit: String(line.unit ?? "UN"),
    };
  });
  const id = String(idFactory()).toLowerCase().replace(/[^a-f0-9-]/g, "");
  if (!id || (existing ?? []).some(unit => unit.internalId === `${INTERNAL_LU_PREFIX}-${id}`)) {
    throw new Error("No fue posible generar un identificador interno único");
  }
  return Object.freeze({
    internalId: `${INTERNAL_LU_PREFIX}-${id}`,
    identifierType: "INTERNAL_WMS",
    gs1Sscc: null,
    status: "CREATED",
    createdAt,
    contents: normalizedContents,
    totalQuantity: normalizedContents.reduce((sum, line) => sum + line.quantity, 0),
  });
}

export function assertNotGs1Sscc(value) {
  if (/^\d{18}$/.test(String(value ?? ""))) {
    throw new Error("No usar SSCC numérico GS1: la empresa aún no tiene prefijo autorizado");
  }
  return true;
}

/**
 * Append product/lot lines to an existing internal logistic unit.
 * A pallet is one unit; its contents may include several SKUs and lots.
 */
export function appendInternalLogisticUnitContents(unit, additions = []) {
  if (!unit || unit.identifierType !== "INTERNAL_WMS" || !String(unit.internalId ?? "").startsWith("WMS-UL-")) {
    throw new Error("Se requiere una unidad logística interna WMS válida");
  }
  if (!Array.isArray(additions) || additions.length === 0) {
    throw new Error("Debes agregar al menos una línea de contenido");
  }
  const normalized = additions.map(line => {
    const sku = String(line.sku ?? "").trim();
    const description = String(line.description ?? "").trim();
    const quantity = Number(line.quantity);
    if (!sku || !description) throw new Error("Cada contenido requiere SKU y descripción");
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Cantidad de contenido inválida");
    return {
      sku, description, lot: String(line.lot ?? ""),
      expiryDate: line.expiryDate ?? null, quantity,
      unit: String(line.unit ?? "UN"),
    };
  });
  const contents = [...(unit.contents ?? []), ...normalized];
  return Object.freeze({
    ...unit,
    contents,
    totalQuantity: contents.reduce((sum, line) => sum + Number(line.quantity), 0),
  });
}
