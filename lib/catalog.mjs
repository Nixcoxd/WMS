/**
 * WMS Ranchillo catalog helpers.
 * SKU values are identifiers, never numbers: leading zeroes are significant.
 */
export function normalizeSku(value) {
  const sku = String(value ?? "").trim();
  if (!sku) throw new Error("El código de artículo es obligatorio");
  return sku;
}

export function findCatalogItem(rows, code) {
  const sku = normalizeSku(code);
  return (rows ?? []).find(row => String(row.codigoArticulo ?? "").trim() === sku) ?? null;
}

export function uniqueCatalog(rows) {
  const bySku = new Map();
  for (const row of rows ?? []) {
    const sku = String(row.codigoArticulo ?? "").trim();
    if (sku && !bySku.has(sku)) bySku.set(sku, row);
  }
  return [...bySku.values()];
}

export function validateCatalogItem(item) {
  const sku = normalizeSku(item?.codigoArticulo);
  const description = String(item?.articulo ?? "").trim();
  if (!description) throw new Error(`Falta descripción para el artículo ${sku}`);
  return { ...item, codigoArticulo: sku, articulo: description };
}
