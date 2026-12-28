'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {BrowserQRCodeSvgWriter} from '@zxing/browser';
import {QrCode,Printer,RefreshCw,Tag,AlertTriangle,Search,X} from 'lucide-react';

type Row=Record<string,unknown>;
const s=(value:unknown)=>String(value??'');
const one=(value:unknown):Row=>Array.isArray(value)?(value[0] as Row||{}):(value as Row||{});
const escapeText=(value:unknown)=>s(value).trim();

function QrCodeLabel({value}:{value:string}){
 const ref=useRef<HTMLDivElement|null>(null);
 const [invalid,setInvalid]=useState(false);
 useEffect(()=>{
  const host=ref.current;
  if(!host)return;
  host.replaceChildren();
  try{
   const svg=new BrowserQRCodeSvgWriter().write(value,320,320);
   svg.setAttribute('class','print-qr-svg');
   svg.setAttribute('role','img');
   svg.setAttribute('aria-label',`Código QR del SSCC ${value}`);
   svg.setAttribute('shape-rendering','crispEdges');
   host.appendChild(svg);
   setInvalid(false);
  }catch{
   host.replaceChildren();
   setInvalid(true);
  }
 },[value]);
 return <div className="print-qr-panel">
  <div ref={ref} className="print-qr-host"/>
  {invalid?<small className="barcode-error">No se pudo generar el QR</small>:<small className="barcode-human">QR · SSCC</small>}
 </div>;
}

export default function Labels(){
 const [inventory,setInventory]=useState<Row[]>([]);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState('');
 const [codeFilter,setCodeFilter]=useState('');
 const [lotFilter,setLotFilter]=useState('');
 const [printTarget,setPrintTarget]=useState('');
 const printing=useRef(false);

 const load=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/wms/inventory',{cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'No se pudo cargar el inventario');
   setInventory(Array.isArray(data)?data:[]);
  }catch(cause){
   setError(cause instanceof Error?cause.message:'Error de conexión');
  }finally{setBusy(false);}
 },[]);

 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!printTarget)return;
  const frame=window.requestAnimationFrame(()=>window.print());
  return()=>window.cancelAnimationFrame(frame);
 },[printTarget]);
 useEffect(()=>{
  const afterPrint=()=>{printing.current=false;setPrintTarget('');};
  window.addEventListener('afterprint',afterPrint);
  return()=>window.removeEventListener('afterprint',afterPrint);
 },[]);

 const productLabels=useMemo(()=>inventory.map(row=>{
  const product=one(row.wms_products);
  const unit=one(row.wms_logistic_units);
  return {
   id:s(row.id),
   sku:escapeText(product.sku),
   description:escapeText(product.description)||'Producto sin descripción',
   lot:escapeText(row.lot),
   sscc:escapeText(unit.sscc),
   quantity:s(row.total_units)
  };
 }).filter(item=>item.id&&item.sscc),[inventory]);

 const normalizedCode=codeFilter.trim().toLocaleLowerCase('es');
 const normalizedLot=lotFilter.trim().toLocaleLowerCase('es');
 const filteredProducts=productLabels.filter(item=>
  (!normalizedCode||[item.sku,item.description,item.sscc].some(value=>value.toLocaleLowerCase('es').includes(normalizedCode)))&&
  (!normalizedLot||item.lot.toLocaleLowerCase('es').includes(normalizedLot))
 );
 const clearFilters=()=>{setCodeFilter('');setLotFilter('');};
 const hasFilters=Boolean(codeFilter||lotFilter);
 const printOne=(id:string)=>{if(printing.current)return;printing.current=true;setPrintTarget(id);};

 return <section className="labels-module">
  <div className="labels-toolbar">
   <div className="labels-heading">
    <div className="labels-icon"><Tag size={22}/></div>
    <div>
     <span className="eyebrow">IDENTIFICACIÓN Y TRAZABILIDAD</span>
     <h2>Etiquetas de pallets</h2>
     <p>QR con SSCC registrado · una etiqueta por acción · formato 75 × 50 mm.</p>
    </div>
   </div>
   <div className="labels-actions"><button className="secondary-button" onClick={()=>void load()} disabled={busy}><RefreshCw size={14}/> Actualizar</button></div>
  </div>

  <div className="labels-counts">
   <span><QrCode size={16}/><b>{filteredProducts.length}</b> pallets visibles</span>
   <span><Printer size={16}/><b>75 × 50 mm</b> impresión individual</span>
  </div>

  <section className="labels-filter-panel labels-pallet-filter-panel" aria-label="Filtros de etiquetas de pallets">
   <label>
    <span>Código / SKU / SSCC</span>
    <div className="labels-filter-input"><Search size={15}/><input value={codeFilter} onChange={event=>setCodeFilter(event.target.value)} placeholder="Buscar código, SKU o SSCC…"/></div>
   </label>
   <label><span>Lote</span><input value={lotFilter} onChange={event=>setLotFilter(event.target.value)} placeholder="Filtrar por lote…"/></label>
   <button type="button" className="secondary-button labels-clear-filters" onClick={clearFilters} disabled={!hasFilters}><X size={14}/> Limpiar filtros</button>
  </section>

  {error&&<div className="auth-error" role="alert">{error}</div>}
  {busy?<div className="empty-state">Cargando pallets…</div>:<div className="labels-print-area">
   {filteredProducts.length>0?<>
    <h3 className="labels-section-title">Pallets / unidades logísticas</h3>
    <div className="labels-grid labels-pallet-grid">
     {filteredProducts.map(item=><div className="label-card-wrap" key={item.id}>
      <article className={`wms-print-label product-print-label ${printTarget===item.id?'is-print-target':''}`}>
       <div className="print-label-body">
        <QrCodeLabel value={item.sscc}/>
        <div className="print-label-info">
         <div className="print-product-name">{item.description}</div>
         <div className="print-sscc"><small>SSCC</small><b>{item.sscc}</b></div>
         <div className="print-label-grid">
          <div><small>CÓDIGO / SKU</small><b>{item.sku||'—'}</b></div>
          <div className="print-label-lot"><small>LOTE</small><b>{item.lot||'—'}</b></div>
          <div className="print-label-units"><small>UNIDADES</small><b>{item.quantity||'—'}</b></div>
         </div>
        </div>
       </div>
      </article>
      <button type="button" className="primary-button label-print-one" onClick={()=>printOne(item.id)}><Printer size={14}/> Imprimir esta etiqueta</button>
     </div>)}
    </div>
   </>:<div className="labels-empty"><AlertTriangle size={25}/><b>{hasFilters?'No hay pallets que coincidan con los filtros':'Aún no hay pallets con SSCC para imprimir'}</b><p>{hasFilters?'Cambia o limpia los filtros para ver otros pallets.':'Los pallets aparecerán aquí cuando tengan un identificador logístico registrado.'}</p></div>}
  </div>}
 </section>;
}
