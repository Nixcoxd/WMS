'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import JsBarcode from 'jsbarcode';
import {BarcodeFormat,QRCodeWriter} from '@zxing/library';
import {QrCode as QrCodeIcon,Printer,RefreshCw,Tag,MapPin,AlertTriangle,Search,X} from 'lucide-react';
type Row=Record<string,unknown>;
type LoadState='loading'|'ready'|'error';
const s=(v:unknown)=>String(v??'');
const one=(v:unknown):Row=>Array.isArray(v)?(v[0] as Row||{}):(v&&typeof v==='object'?v as Row:{});
const date=(v:unknown)=>{if(!v)return '—';const x=String(v).slice(0,10).split('-');return x.length===3?x.reverse().join('/'):String(v);};
async function fetchList(url:string):Promise<Row[]>{
 const response=await fetch(url,{cache:'no-store'});
 const payload=await response.json().catch(()=>null);
 if(!response.ok)throw new Error(typeof payload?.error==='string'?payload.error:'HTTP '+response.status+' al cargar '+url);
 if(!Array.isArray(payload))throw new Error('La API '+url+' no devolvió una lista válida.');
 return payload as Row[];
}
function QrCode({value}:{value:string}){
 const result=useMemo(()=>{
  try{
   const matrix=new QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,256,256,new Map());
   const width=matrix.getWidth(),height=matrix.getHeight();let path='';
   for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(matrix.get(x,y))path+=\`M\${x} \${y}h1v1h-1z\`;
   return {width,height,path,error:''};
  }catch{return {width:0,height:0,path:'',error:'No se pudo generar el QR'};}
 },[value]);
 if(result.error)return <span className="labels-qr-error" role="alert">{result.error}</span>;
 return <svg className="print-qr-svg" viewBox={\`-4 -4 \${result.width+8} \${result.height+8}\`} role="img" aria-label="Código QR del SSCC" shapeRendering="crispEdges"><rect x="-4" y="-4" width={result.width+8} height={result.height+8} fill="#fff"/><path d={result.path} fill="#000"/></svg>;
}
const PALLET_PRINT_CSS=\`
*{box-sizing:border-box}
@page{size:95mm 70mm;margin:0}
html,body{width:95mm;height:70mm;margin:0!important;padding:0!important;background:#fff!important;overflow:hidden!important}
body{font-family:Arial,sans-serif;color:#000}
.product-print-label{display:flex;flex-direction:column;box-sizing:border-box;width:95mm;height:70mm;min-width:95mm;max-width:95mm;min-height:70mm;max-height:70mm;overflow:hidden;border:0;padding:.45mm;background:#fff;color:#000;gap:0}
.product-print-label>.print-label-brand,.label-print-one{display:none!important}
.print-label-body{display:grid;grid-template-columns:42mm minmax(0,1fr);align-items:center;gap:1mm;width:100%;height:100%;min-height:0;min-width:0}
.print-qr-panel{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.2mm;min-width:0;width:100%;height:100%}
.print-qr-svg{display:block;width:40mm;height:40mm;max-width:100%;background:#fff;shape-rendering:crispEdges}
.print-sscc{display:flex;align-items:center;justify-content:center;width:100%;min-width:0;border:0;padding:0;text-align:center}
.print-sscc b{display:block;font:900 6pt/1 Arial,sans-serif;letter-spacing:.05px;white-space:nowrap;font-variant-numeric:tabular-nums}
.print-label-info{display:flex;flex-direction:column;justify-content:center;gap:3mm;min-width:0;width:100%;height:100%;overflow:hidden}
.print-product-name{font:900 10pt/1.12 Arial,sans-serif;max-height:15mm;overflow:hidden;overflow-wrap:anywhere;color:#111}
.print-label-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:3mm 2mm;align-items:end;min-width:0}
.print-label-grid>div{display:flex;flex-direction:column;gap:.7mm;min-width:0}
.print-label-grid small{font:900 7pt/1 Arial,sans-serif;letter-spacing:.2px;color:#222}
.print-label-grid b{font:900 12pt/1.05 Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word;color:#000}
.print-label-lot{grid-column:1/-1;gap:1.2mm!important}
.print-label-lot b{display:block;font-family:Arial,sans-serif;font-weight:900;letter-spacing:-.6px;overflow-wrap:anywhere;word-break:break-word;line-height:.96}
\`;
const LOCATION_PRINT_CSS=\`
*{box-sizing:border-box}
@page{size:75mm 50mm;margin:0}
html,body{width:75mm;height:50mm;margin:0!important;padding:0!important;background:#fff!important;overflow:hidden!important}
body{font-family:Arial,sans-serif;color:#111}
.location-print-label{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:1.5mm;text-align:center;width:75mm;height:50mm;min-width:75mm;max-width:75mm;min-height:50mm;max-height:50mm;margin:0;padding:2mm;overflow:hidden;border:.25mm solid #111;background:#fff;color:#111}
.location-print-label .print-label-brand{display:flex;align-items:center;justify-content:space-between;width:100%;padding-bottom:1mm;gap:1mm}
.print-label-brand b{font:900 7pt Arial,sans-serif;letter-spacing:.3px}
.print-label-brand span{font:700 5.2pt Arial,sans-serif}
.location-print-code{font:900 19pt Arial,sans-serif;letter-spacing:.5px;margin:2mm 0 0}
.location-print-warehouse{font:700 7pt Arial,sans-serif}
.location-print-label .barcode-svg{display:block;width:62mm;height:13mm;max-width:62mm;max-height:13mm;margin:0 auto}
.location-barcode-text{font:800 6pt Arial,sans-serif;letter-spacing:.3px}
.label-print-one{display:none!important}
\`;
export default function Labels(){
 const [inventory,setInventory]=useState<Row[]>([]),[locations,setLocations]=useState<Row[]>([]);
 const [inventoryState,setInventoryState]=useState<LoadState>('loading'),[locationsState,setLocationsState]=useState<LoadState>('loading');
 const [inventoryError,setInventoryError]=useState(''),[locationsError,setLocationsError]=useState('');
 const [codeFilter,setCodeFilter]=useState(''),[lotFilter,setLotFilter]=useState(''),[locationFilter,setLocationFilter]=useState('all');
 const [printTarget,setPrintTarget]=useState(''),[qrState,setQrState]=useState('Pendiente de validar'),[printState,setPrintState]=useState('Sin etiqueta seleccionada');
 const printing=useRef(false),activePrintFrame=useRef<HTMLIFrameElement|null>(null);
 const busy=inventoryState==='loading'||locationsState==='loading';
 const load=useCallback(async()=>{
  setInventoryState('loading');setLocationsState('loading');setInventoryError('');setLocationsError('');
  await Promise.all([
   fetchList('/api/wms/inventory').then(rows=>{setInventory(rows);setInventoryState('ready');}).catch(error=>{setInventoryError(error instanceof Error?error.message:'Error al cargar inventario');setInventoryState('error');}),
   fetchList('/api/wms/locations').then(rows=>{setLocations(rows);setLocationsState('ready');}).catch(error=>{setLocationsError(error instanceof Error?error.message:'Error al cargar ubicaciones');setLocationsState('error');})
  ]);
 },[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(locationsState!=='ready')return;
  document.querySelectorAll<SVGSVGElement>('svg[data-barcode]').forEach(svg=>{
   const code=svg.dataset.barcode;if(!code)return;
   try{JsBarcode(svg,code,{format:'CODE128',lineColor:'#111111',width:1.35,height:34,displayValue:false,margin:1});}
   catch{svg.replaceChildren();}
  });
 },[locationsState,locations]);
 const productLabels=useMemo(()=>inventory.map(row=>{
  const p=one(row.wms_products),w=one(row.wms_warehouses),u=one(row.wms_logistic_units),l=one(row.wms_locations);
  return {id:s(row.id),sku:s(p.sku),description:s(p.description),lot:s(row.lot),received:date(row.received_on),manufactured:date(row.manufactured_on),expires:date(row.expires_on),sscc:s(u.sscc).trim(),warehouse:s(w.name||w.code),location:s(l.code),quantity:s(row.total_units),packages:s(row.package_count??row.packages_count??row.cant_empaques),netKg:s(row.net_kg??row.kg_net),grossKg:s(row.gross_kg??row.kg_bruto)};
 }).filter(x=>x.sscc),[inventory]);
 const locationLabels=useMemo(()=>locations.map(row=>{
  const w=one(row.wms_warehouses);
  return {id:'location-'+s(row.id),warehouse:s(w.name||w.code),code:s(row.code),barcode:s(row.barcode_value)||('LOC-'+s(w.code)+'-'+s(row.code))};
 }),[locations]);
 const locationOptions=useMemo(()=>Array.from(new Set([...productLabels.map(x=>x.location),...locationLabels.map(x=>x.code)].filter(Boolean))).sort((a,b)=>a.localeCompare(b,'es')),[productLabels,locationLabels]);
 const normalizedCode=codeFilter.trim().toLocaleLowerCase('es');
 const filteredProducts=productLabels.filter(x=>(!normalizedCode||[x.sku,x.description,x.sscc,x.location].some(v=>v.toLocaleLowerCase('es').includes(normalizedCode)))&&(!lotFilter.trim()||x.lot.toLocaleLowerCase('es').includes(lotFilter.trim().toLocaleLowerCase('es')))&&(locationFilter==='all'||x.location===locationFilter));
 const filteredLocations=locationLabels.filter(x=>!lotFilter.trim()&&(!normalizedCode||[x.code,x.barcode,x.warehouse].some(v=>v.toLocaleLowerCase('es').includes(normalizedCode)))&&(locationFilter==='all'||x.code===locationFilter));
 const cleanupPrint=useCallback(()=>{
  const frame=activePrintFrame.current;
  if(frame){frame.remove();activePrintFrame.current=null;}
  printing.current=false;setPrintTarget('');
 },[]);
 useEffect(()=>{
  window.addEventListener('afterprint',cleanupPrint);
  return()=>window.removeEventListener('afterprint',cleanupPrint);
 },[cleanupPrint]);
 const printOne=(id:string)=>{
  if(printing.current)return;
  printing.current=true;setPrintState('Preparando etiqueta…');
  try{
   flushSync(()=>setPrintTarget(id));
   const target=Array.from(document.querySelectorAll<HTMLElement>('[data-print-id]')).find(node=>node.dataset.printId===id);
   if(!target)throw new Error('No se encontró la etiqueta renderizada. Actualiza los datos e inténtalo otra vez.');
   const isLocation=id.startsWith('location-');
   const clone=target.cloneNode(true) as HTMLElement;
   clone.querySelector('.label-print-one')?.remove();
   if(isLocation){
    const barcodeSvg=clone.querySelector<SVGSVGElement>('svg[data-barcode]');
    const barcode=barcodeSvg?.dataset.barcode||'';
    if(barcodeSvg&&barcode&&!barcodeSvg.querySelector('path,rect'))JsBarcode(barcodeSvg,barcode,{format:'CODE128',lineColor:'#111111',width:1.35,height:34,displayValue:false,margin:1});
    if(!barcodeSvg||!barcodeSvg.querySelector('path,rect'))throw new Error('No se pudo generar el código de barras de la ubicación.');
    setQrState('No aplica a etiquetas de ubicación');
   }else{
    const qr=clone.querySelector<SVGSVGElement>('.print-qr-svg');
    const path=qr?.querySelector('path')?.getAttribute('d')||'';
    if(!qr||!path)throw new Error('El QR de esta etiqueta no se generó. No se enviará una etiqueta en blanco a imprimir.');
    setQrState('Generado y verificado');
   }
   const frame=document.createElement('iframe');
   frame.title='Documento aislado de impresión WMS';
   frame.setAttribute('aria-hidden','true');
   Object.assign(frame.style,{position:'fixed',left:'0',top:'0',width:'1px',height:'1px',border:'0',opacity:'0',pointerEvents:'none',zIndex:'-1'});
   document.body.appendChild(frame);activePrintFrame.current=frame;
   const doc=frame.contentDocument;
   if(!doc)throw new Error('El navegador no permitió preparar la vista de impresión.');
   const style=isLocation?LOCATION_PRINT_CSS:PALLET_PRINT_CSS;
   doc.open();doc.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Etiqueta WMS Ranchillo</title><style>'+style+'</style></head><body>'+clone.outerHTML+'</body></html>');doc.close();
   const printWindow=frame.contentWindow;
   if(!printWindow)throw new Error('No se pudo abrir el documento de impresión.');
   const after=()=>cleanupPrint();
   printWindow.addEventListener('afterprint',after,{once:true});
   window.addEventListener('afterprint',after,{once:true});
   setPrintState('Documento listo; solicitando diálogo de impresión');
   printWindow.focus();
   printWindow.print();
  }catch(error){
   cleanupPrint();
   setPrintState(error instanceof Error?error.message:'No se pudo preparar la impresión');
  }
 };
 const clearFilters=()=>{setCodeFilter('');setLotFilter('');setLocationFilter('all');};
 const hasFilters=Boolean(codeFilter||lotFilter||locationFilter!=='all');
 const missingSscc=Math.max(0,inventory.length-productLabels.length);
 const statusText=(status:LoadState)=>status==='ready'?'Correcto':status==='error'?'Error':'Cargando';
 return <section className="labels-module">
  <div className="labels-toolbar"><div className="labels-heading"><div className="labels-icon"><Tag size={22}/></div><div><span className="eyebrow">IDENTIFICACIÓN Y TRAZABILIDAD</span><h2>Etiquetas de pallets y ubicaciones</h2><p>QR con SSCC registrado · una etiqueta por acción · formato 95 × 70 mm.</p></div></div><div className="labels-actions"><button className="secondary-button" onClick={()=>void load()} disabled={busy}><RefreshCw size={14}/> Actualizar</button></div></div>
  <div className="labels-counts"><span><QrCodeIcon size={16}/><b>{filteredProducts.length}</b> pallets visibles</span><span><MapPin size={16}/><b>{filteredLocations.length}</b> ubicaciones visibles</span><span><Printer size={16}/><b>95 × 70 mm</b> impresión individual</span></div>
  <section className="labels-diagnostics" aria-live="polite" aria-label="Diagnóstico de etiquetas">
   <div><span>Inventario</span><b className={inventoryState==='error'?'is-error':''}>{statusText(inventoryState)}</b><small>{inventory.length} registros recibidos</small></div>
   <div><span>Ubicaciones</span><b className={locationsState==='error'?'is-error':''}>{statusText(locationsState)}</b><small>{locations.length} posiciones recibidas</small></div>
   <div><span>SSCC y etiquetas</span><b>{productLabels.length} con SSCC válido</b><small>{missingSscc} registros sin SSCC · {filteredProducts.length} visibles por filtro</small></div>
   <div><span>QR / impresión</span><b>{qrState}</b><small>{printState}</small></div>
  </section>
  {inventoryError&&<div className="auth-error">Inventario: {inventoryError}</div>}
  {locationsError&&<div className="auth-error">Ubicaciones: {locationsError}</div>}
  <section className="labels-filter-panel" aria-label="Filtros de etiquetas">
   <label><span>Código / SKU / SSCC</span><div className="labels-filter-input"><Search size={15}/><input value={codeFilter} onChange={e=>setCodeFilter(e.target.value)} placeholder="Buscar código, SKU o SSCC…"/></div></label>
   <label><span>Lote</span><input value={lotFilter} onChange={e=>setLotFilter(e.target.value)} placeholder="Filtrar por lote…"/></label>
   <label><span>Ubicación</span><select value={locationFilter} onChange={e=>setLocationFilter(e.target.value)}><option value="all">Todas las ubicaciones</option>{locationOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
   <button type="button" className="secondary-button labels-clear-filters" onClick={clearFilters} disabled={!hasFilters}><X size={14}/> Limpiar filtros</button>
  </section>
  <div className={\`labels-print-area \${filteredProducts.some(x=>x.id===printTarget)?'is-pallet-print':''}\`}>
   {inventoryState==='loading'&&inventory.length===0&&<div className="empty-state">Cargando inventario y unidades logísticas…</div>}
   {inventoryState==='error'&&inventory.length===0&&<div className="labels-empty"><AlertTriangle size={25}/><b>No se pudo cargar el inventario</b><p>{inventoryError}</p></div>}
   {filteredProducts.length>0&&<><h3 className="labels-section-title">Pallets / unidades logísticas</h3><div className="labels-grid">{filteredProducts.map(x=><article data-print-id={x.id} className={\`wms-print-label product-print-label \${printTarget===x.id?'is-print-target':''}\`} key={x.id}>
    <div className="print-label-body"><div className="print-qr-panel"><QrCode value={x.sscc}/><div className="print-sscc"><b>{x.sscc}</b></div></div><div className="print-label-info">
     <div className="print-product-name">{x.description}</div>
     <div className="print-label-grid"><div className="print-label-lot"><small>LOTE</small><b style={{fontSize:x.lot.length>26?'17pt':x.lot.length>20?'20pt':x.lot.length>14?'24pt':x.lot.length>9?'28pt':'32pt'}}>{x.lot||'—'}</b></div><div><small>SKU</small><b>{x.sku||'—'}</b></div><div><small>UNIDADES</small><b>{x.quantity||'—'}</b></div></div>
    </div></div>
    <button type="button" className="primary-button label-print-one" onClick={()=>printOne(x.id)}><Printer size={14}/> Imprimir esta etiqueta</button>
   </article>)}</div></>}
   {locationsState==='loading'&&locations.length===0&&<div className="empty-state">Cargando ubicaciones…</div>}
   {locationsState==='error'&&locations.length===0&&<div className="labels-empty"><AlertTriangle size={25}/><b>No se pudieron cargar las ubicaciones</b><p>{locationsError}</p></div>}
   {filteredLocations.length>0&&<><h3 className="labels-section-title">Ubicaciones de bodega</h3><div className="labels-grid location-label-grid">{filteredLocations.map(x=><article data-print-id={x.id} className={\`wms-print-label location-print-label \${printTarget===x.id?'is-print-target':''}\`} key={x.id}>
    <div className="print-label-brand"><b>RANCHILLO WMS</b><span>UBICACIÓN DE ALMACENAJE</span></div><div className="location-print-code">{x.code}</div><div className="location-print-warehouse">{x.warehouse}</div><svg className="barcode-svg" data-barcode={x.barcode} aria-label={'Código de barras '+x.barcode}/><b className="location-barcode-text">{x.barcode}</b>
    <button type="button" className="primary-button label-print-one" onClick={()=>printOne(x.id)}><Printer size={14}/> Imprimir esta etiqueta</button>
   </article>)}</div></>}
   {!busy&&!filteredProducts.length&&!filteredLocations.length&&(hasFilters?<div className="labels-empty"><AlertTriangle size={25}/><b>No hay etiquetas que coincidan con los filtros</b><p>Cambia o limpia los filtros para ver otras etiquetas.</p></div>:inventoryState==='ready'&&inventory.length>0&&missingSscc>0?<div className="labels-empty"><AlertTriangle size={25}/><b>Hay registros de inventario sin SSCC relacionado</b><p>{missingSscc} registros no contienen un SSCC utilizable. No se generarán identificadores ficticios.</p></div>:<div className="labels-empty"><AlertTriangle size={25}/><b>Aún no hay etiquetas disponibles</b><p>El diagnóstico superior muestra si el inventario o las ubicaciones no pudieron cargarse.</p></div>)}
  </div>
 </section>;
}
