/**
 * WMS internal dispatch document domain.
 * This is an operational warehouse guide, not a Chilean SII DTE.
 */
export function nextDispatchNumber(existing = [], prefix = "WMS") {
  const max = (existing ?? []).map(x => String(x.number ?? x)).map(value => {
    if (!value.startsWith(`${prefix}-`)) return 0;
    const suffix = value.slice(prefix.length + 1);
    return /^\d{6}$/.test(suffix) ? Number(suffix) : 0;
  }).reduce((a,b)=>Math.max(a,b),0);
  return `${prefix}-${String(max+1).padStart(6,"0")}`;
}

/**
 * @param {{number:string,date?:string,issuer?:Record<string, unknown>,customer:{name:string},destination:string,carrier?:Record<string, unknown>,reference?:string,lines:Array<{sku:string,description:string,lot?:string,expiryDate?:string|null,quantity:number,unit?:string,netWeight?:number,grossWeight?:number,sscc:string}>,operator?:string,notes?:string}} input
 */
export function createDispatchGuide({ number, date = new Date().toISOString(), issuer, customer, destination, carrier = {}, reference = "", lines = [], operator = "", notes = "" }) {
  if (!number) throw new Error("Número de despacho obligatorio");
  if (!String(customer?.name ?? "").trim()) throw new Error("Nombre del receptor obligatorio");
  if (!String(destination ?? "").trim()) throw new Error("Dirección de destino obligatoria");
  if (!Array.isArray(lines) || !lines.length) throw new Error("El despacho debe contener al menos una línea");
  const normalized = lines.map(line => {
    const quantity = Number(line.quantity);
    if (!String(line.sku ?? "").trim() || !String(line.description ?? "").trim()) throw new Error("Cada línea requiere SKU y descripción");
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Cantidad de despacho inválida");
    if (!String(line.sscc ?? "").startsWith("WMS-UL-")) throw new Error("Cada bulto requiere un identificador interno WMS-UL-; no se permite emitir SSCC GS1 sin prefijo autorizado");
    return { sku:String(line.sku), description:String(line.description), lot:String(line.lot ?? ""), expiryDate:line.expiryDate ?? null, quantity, unit:String(line.unit ?? "UN"), netWeight:Number(line.netWeight ?? 0), grossWeight:Number(line.grossWeight ?? 0), logisticUnitId:String(line.sscc), identifierType:"INTERNAL_WMS" };
  });
  return Object.freeze({
    number, date, status:"DESPACHADO", issuer:issuer ?? {}, customer:{...customer}, destination,
    carrier:{...carrier}, reference, lines:normalized,
    packageCount:new Set(normalized.map(x=>x.logisticUnitId)).size,
    totalQuantity:normalized.reduce((sum,x)=>sum+x.quantity,0),
    totalNetWeight:normalized.reduce((sum,x)=>sum+x.netWeight,0),
    totalGrossWeight:normalized.reduce((sum,x)=>sum+x.grossWeight,0),
    operator, notes, documentType:"GUIA DE DESPACHO INTERNA WMS",
    taxDocument:false
  });
}
