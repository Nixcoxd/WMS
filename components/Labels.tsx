'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import JsBarcode from 'jsbarcode';
import {BarcodeFormat,QRCodeWriter} from '@zxing/library';
import {QrCode as QrCodeIcon,Printer,RefreshCw,Tag,MapPin,AlertTriangle,Search,X} from 'lucide-react';
type Row=Record<string,unknown>;
const s=(v:unknown)=>String(v??'');
const one=(v:unknown):Row=>Array.isArray(v)?(v[0] as Row||{}):(v as Row||{});
const date=(v:unknown)=>{if(!v)return '—';const x=String(v).slice(0,10).split('-');return x.length===3?x.reverse().join('/'):String(v);};

function QrCode({value}:{value:string}){
 const matrix=useMemo(()=>new QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,256,256,new Map()),[value]);
 const width=matrix.getWidth(),height=matrix.getHeight();
 const path=useMemo(()=>{let d='';for(let y=0;y<height;y++){for(let x=0;x<width;x++){if(matrix.get(x,y))d+=`M${x} ${y}h1v1h-1z`;}}return d;},[matrix,width,height]);
 return <svg className="print-qr-svg" viewBox={`-4 -4 ${width+8} ${height+8}`} role="img" aria-label={`Código QR ${value}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={width+8} height={height+8} fill="#fff"/><path d={path} fill="#000"/></svg>;
}
export default function Labels(){
 const [inventory,setInventory]=useState<Row[]>([]),[locations,setLocations]=useState<Row[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const [codeFilter,setCodeFilter]=useState(''),[lotFilter,setLotFilter]=useState(''),[locationFilter,setLocationFilter]=useState('all');
 const [printTarget,setPrintTarget]=useState('');
 const printing=useRef(false);
 const load=useCallback(async()=>{setBusy(true);setError('');try{const [a,b]=await Promise.all(['/api/wms/inventory','/api/wms/locations'].map(async u=>{const r=await fetch(u,{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudieron cargar los datos');return d;}));setInventory(Array.isArray(a)?a:[]);setLocations(Array.isArray(b)?b:[]);}catch(e){setError(e instanceof Error?e.message:'Error de conexión');}finally{setBusy(false);}},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(busy)return;document.querySelectorAll<SVGSVGElement>('svg[data-barcode]').forEach(svg=>{const code=svg.dataset.barcode;if(!code)return;try{JsBarcode(svg,code,{format:'CODE128',lineColor:'#111111',width:1.35,height:34,displayValue:false,margin:1});}catch{svg.replaceChildren();}});},[busy,inventory,locations]);
 useEffect(()=>{const after=()=>{printing.current=false;setPrintTarget('');};window.addEventListener('afterprint',after);return()=>window.removeEventListener('afterprint',after);},[]);
 useEffect(()=>{if(!printTarget)return;let cancelled=false;const frame=window.requestAnimationFrame(()=>{void (document.fonts?.ready??Promise.resolve()).then(()=>{if(cancelled)return;window.requestAnimationFrame(()=>{if(!cancelled)window.print();});});});return()=>{cancelled=true;window.cancelAnimationFrame(frame);};},[printTarget]);
 const productLabels=useMemo(()=>inventory.map(row=>{const p=one(row.wms_products),w=one(row.wms_warehouses),u=one(row.wms_logistic_units),l=one(row.wms_locations);return {id:s(row.id),sku:s(p.sku),description:s(p.description),lot:s(row.lot),received:date(row.received_on),manufactured:date(row.manufactured_on),expires:date(row.expires_on),sscc:s(u.sscc),warehouse:s(w.name||w.code),location:s(l.code),quantity:s(row.total_units),packages:s(row.package_count??row.packages_count??row.cant_empaques),netKg:s(row.net_kg??row.kg_net),grossKg:s(row.gross_kg??row.kg_bruto)};}).filter(x=>x.sscc),[inventory]);
 const locationLabels=useMemo(()=>locations.map(row=>{const w=one(row.wms_warehouses);return {id:'location-'+s(row.id),warehouse:s(w.name||w.code),code:s(row.code),barcode:s(row.barcode_value)||('LOC-'+s(w.code)+'-'+s(row.code))};}),[locations]);
 const locationOptions=useMemo(()=>Array.from(new Set([...productLabels.map(x=>x.location),...locationLabels.map(x=>x.code)].filter(Boolean))).sort((a,b)=>a.localeCompare(b,'es')),[productLabels,locationLabels]);
 const normalizedCode=codeFilter.trim().toLocaleLowerCase('es');
 const filteredProducts=productLabels.filter(x=>(!normalizedCode||[x.sku,x.description,x.sscc,x.location].some(v=>v.toLocaleLowerCase('es').includes(normalizedCode)))&&(!lotFilter.trim()||x.lot.toLocaleLowerCase('es').includes(lotFilter.trim().toLocaleLowerCase('es')))&& (locationFilter==='all'||x.location===locationFilter));
 const filteredLocations=locationLabels.filter(x=>!lotFilter.trim()&&( !normalizedCode||[x.code,x.barcode,x.warehouse].some(v=>v.toLocaleLowerCase('es').includes(normalizedCode)))&&(locationFilter==='all'||x.code===locationFilter));
 const printOne=(id:string)=>{if(printing.current)return;printing.current=true;setPrintTarget(id);};
 const clearFilters=()=>{setCodeFilter('');setLotFilter('');setLocationFilter('all');};
 const hasFilters=Boolean(codeFilter||lotFilter||locationFilter!=='all');
 return <section className="labels-module">
  <div className="labels-toolbar"><div className="labels-heading"><div className="labels-icon"><Tag size={22}/></div><div><span className="eyebrow">IDENTIFICACIÓN Y TRAZABILIDAD</span><h2>Etiquetas de pallets y ubicaciones</h2><p>QR con SSCC registrado · una etiqueta por acción · formato 95 × 70 mm.</p></div></div><div className="labels-actions"><button className="secondary-button" onClick={()=>void load()} disabled={busy}><RefreshCw size={14}/> Actualizar</button></div></div>
  <div className="labels-counts"><span><QrCodeIcon size={16}/><b>{filteredProducts.length}</b> pallets visibles</span><span><MapPin size={16}/><b>{filteredLocations.length}</b> ubicaciones visibles</span><span><Printer size={16}/><b>95 × 70 mm</b> impresión individual</span></div>
  <section className="labels-filter-panel" aria-label="Filtros de etiquetas">
   <label><span>Código / SKU / SSCC</span><div className="labels-filter-input"><Search size={15}/><input value={codeFilter} onChange={e=>setCodeFilter(e.target.value)} placeholder="Buscar código, SKU o SSCC…"/></div></label>
   <label><span>Lote</span><input value={lotFilter} onChange={e=>setLotFilter(e.target.value)} placeholder="Filtrar por lote…"/></label>
   <label><span>Ubicación</span><select value={locationFilter} onChange={e=>setLocationFilter(e.target.value)}><option value="all">Todas las ubicaciones</option>{locationOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
   <button type="button" className="secondary-button labels-clear-filters" onClick={clearFilters} disabled={!hasFilters}><X size={14}/> Limpiar filtros</button>
  </section>
  {error&&<div className="auth-error">{error}</div>}
  {busy?<div className="empty-state">Cargando unidades logísticas y posiciones…</div>:<div className={`labels-print-area ${filteredProducts.some(x=>x.id===printTarget)?'is-pallet-print':''}`}>
   {filteredProducts.length>0&&<><h3 className="labels-section-title">Pallets / unidades logísticas</h3><div className="labels-grid">{filteredProducts.map(x=><article className={`wms-print-label product-print-label ${printTarget===x.id?'is-print-target':''}`} key={x.id}>
    <div className="print-label-body"><div className="print-qr-panel"><QrCode value={x.sscc}/><div className="print-sscc"><b>{x.sscc}</b></div></div><div className="print-label-info">
     <div className="print-product-name">{x.description}</div>
     <div className="print-label-grid"><div className="print-label-lot"><small>LOTE</small><b style={{fontSize:x.lot.length>26?'17pt':x.lot.length>20?'20pt':x.lot.length>14?'24pt':x.lot.length>9?'28pt':'32pt'}}>{x.lot||'—'}</b></div><div><small>SKU</small><b>{x.sku||'—'}</b></div><div><small>UNIDADES</small><b>{x.quantity||'—'}</b></div></div>
    </div></div>
    <button type="button" className="primary-button label-print-one" onClick={()=>printOne(x.id)}><Printer size={14}/> Imprimir esta etiqueta</button>
   </article>)}</div></>}
   {filteredLocations.length>0&&<><h3 className="labels-section-title">Ubicaciones de bodega</h3><div className="labels-grid location-label-grid">{filteredLocations.map(x=><article className={`wms-print-label location-print-label ${printTarget===x.id?'is-print-target':''}`} key={x.id}>
    <div className="print-label-brand"><b>RANCHILLO WMS</b><span>UBICACIÓN DE ALMACENAJE</span></div><div className="location-print-code">{x.code}</div><div className="location-print-warehouse">{x.warehouse}</div><svg className="barcode-svg" data-barcode={x.barcode} aria-label={'Código de barras '+x.barcode}/><b className="location-barcode-text">{x.barcode}</b>
    <button type="button" className="primary-button label-print-one" onClick={()=>printOne(x.id)}><Printer size={14}/> Imprimir esta etiqueta</button>
   </article>)}</div></>}
   {!filteredProducts.length&&!filteredLocations.length&&<div className="labels-empty"><AlertTriangle size={25}/><b>{hasFilters?'No hay etiquetas que coincidan con los filtros':'Aún no hay etiquetas para imprimir'}</b><p>{hasFilters?'Cambia o limpia los filtros para ver otras etiquetas.':'Primero registra ubicaciones y realiza recepciones. Cada ingreso generará su SSCC interno automáticamente.'}</p></div>}
  </div>}
 </section>;
}
