/**
 * Exact, type-aware barcode matching. Values are never trimmed, uppercased,
 * numerically coerced, or otherwise normalized.
 */
const asRow = value => Array.isArray(value) ? (value[0] || {}) : (value || {});
const exact = (candidate, value) => typeof candidate === 'string' && candidate === value;

export function resolveBarcode(value, { locations = [], inventory = [], products = [] } = {}) {
  if (typeof value !== 'string' || value.length === 0) return { kind: 'not-found', matches: [] };

  const locationMatches = locations.filter(row =>
    exact(row?.barcode_value, value) || exact(row?.code, value)
  );
  const palletMatches = inventory.filter(row =>
    exact(asRow(row?.wms_logistic_units)?.sscc, value)
  );
  const lotMatches = inventory.filter(row => exact(row?.lot, value));
  const productMatches = products.filter(row =>
    exact(row?.barcode, value) || exact(row?.sku, value)
  );
  const stockSkuMatches = inventory.filter(row =>
    exact(asRow(row?.wms_products)?.sku, value)
  );

  const kinds = [];
  if (locationMatches.length) kinds.push('location');
  if (palletMatches.length) kinds.push('pallet');
  if (lotMatches.length) kinds.push('lot');
  if (productMatches.length || stockSkuMatches.length) kinds.push('product');

  if (kinds.length > 1) return { kind: 'ambiguous', matches: kinds };

  if (kinds[0] === 'product') {
    const identities = new Set(productMatches.map(row =>
      typeof row?.id === 'string' ? row.id :
      typeof row?.sku === 'string' ? row.sku + '\u0000' + (typeof row?.barcode === 'string' ? row.barcode : '') :
      JSON.stringify(row)
    ));
    if (identities.size > 1) return { kind: 'ambiguous', matches: ['product'] };
  }

  return { kind: kinds[0] || 'not-found', matches: kinds };
}
