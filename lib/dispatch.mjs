/**
 * WMS internal dispatch document domain.
 * This is an operational warehouse guide, not a Chilean SII DTE.
 */
export function nextDispatchNumber(existing = [], prefix = "WMS") {
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d{6})$`);
  const max = (existing ?? []).map(x => String(x.number ?? x)).map(x => {
    const match = x.match(pattern);
    return match ? Number(match[1]) : 0;
  }).reduce((a,b)=>Math.max(a,b),0);
  return `${prefix}-${String(max+1).padStart(6,"0")}`;
}

export function createDispatchGuide({ number, date = new Date().toISOString(), issuer, customer, destination, carrier = {}, reference = "", lines = [], operator = "", notes = "" }) {
  if (!number) throw new Error("Número de despacho obligatorio");
  if (!String(customer?.name ?? "").trim()) throw new Error("Nombre del receptor obligatorio");
  if (!String(destination ?? "").trim()) throw new Error("Dirección de destino obligatoria");
  if (!Array.isArray(lines) || !lines.length) throw new Error("El despacho debe contener al menos una línea");
  const normalized = lines.map(line => {
    const quantity = Number(line.quantity);
    if (!String(line.sku ?? "").trim() || !String(line.description ?? "").trim()) throw new Error("Cada línea requiere SKU y descripción");
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Cantidad de despacho inválida");
    if (!/^\d{18}$/.test(String(line.sscc ?? ""))) throw new Error("Cada bulto debe tener SSCC de 18 dígitos");
    return { sku:String(line.sku), description:String(line.description), lot:String(line.lot ?? ""), expiryDate:line.expiryDate ?? null, quantity, unit:String(line.unit ?? "UN"), netWeight:Number(line.netWeight ?? 0), grossWeight:Number(line.grossWeight ?? 0), sscc:String(line.sscc) };
  });
  return Object.freeze({
    number, date, status:"DESPACHADO", issuer:issuer ?? {}, customer:{...customer}, destination,
    carrier:{...carrier}, reference, lines:normalized,
    packageCount:new Set(normalized.map(x=>x.sscc)).size,
    totalQuantity:normalized.reduce((sum,x)=>sum+x.quantity,0),
    totalNetWeight:normalized.reduce((sum,x)=>sum+x.netWeight,0),
    totalGrossWeight:normalized.reduce((sum,x)=>sum+x.grossWeight,0),
    operator, notes, documentType:"GUIA DE DESPACHO INTERNA WMS",
    taxDocument:false
  });
}
