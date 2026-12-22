'use client';

import {useCallback,useEffect,useMemo,useState} from 'react';
import {AlertTriangle,ArrowLeft,ArrowRight,Check,CheckCircle2,ClipboardList,FileText,Package,Plus,RefreshCw,Save,ShieldCheck,Trash2,Boxes} from 'lucide-react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row=Record<string,any>;
type Receipt=Row;
type Pallet={key:string;id?:string;sscc?:string;expected_quantity:string;counted_quantity:string;location_id:string;net_kg:string;gross_kg:string;status?:string;sscc_verified:boolean};
type Line={key:string;product_id:string;expected_quantity:string;net_kg:string;gross_kg:string;manufactured_on:string;expires_on:string;split_count:string;pallets:Pallet[]};
const makeKey=()=>typeof crypto!=='undefined'&&'randomUUID'in crypto?crypto.randomUUID():String(Math.random()).slice(2);
const num=(v:unknown)=>Number(v||0);
const money=(v:number)=>new Intl.NumberFormat('es-CL',{maximumFractionDigits:3}).format(v);
const normalizeRut=(v:string)=>v.toUpperCase().replace(/[^0-9K]/g,'');
function validRut(value:string){
 const clean=normalizeRut(value);if(clean.length<7||clean.length>9)return false;
 const body=clean.slice(0,-1);let sum=0,weight=2;
 for(let i=body.length-1;i>=0;i--){sum+=Number(body[i])*weight;weight=weight===7?2:weight+1;}
 const n=11-(sum%11),dv=n===11?'0':n===10?'K':String(n);
 return clean.slice(-1)===dv;
}
function formatRut(value:string){
 const clean=normalizeRut(value);return clean.length>1?clean.slice(0,-1)+'-'+clean.slice(-1):value;
}
function newLine():Line{
 return {key:makeKey(),product_id:'',expected_quantity:'',net_kg:'0',gross_kg:'0',manufactured_on:'',expires_on:'',split_count:'1',pallets:[{key:makeKey(),expected_quantity:'',counted_quantity:'0',location_id:'',net_kg:'0',gross_kg:'0',sscc_verified:false}]};
}
function responseError(data:Row,fallback:string){return data?.error||data?.message||fallback;}
export default function Receiving(){
 const [products,setProducts]=useState<Row[]>([]);
 const [productSearch,setProductSearch]=useState<Record<string,string>>({});
 const [warehouses,setWarehouses]=useState<Row[]>([]);
 const [locations,setLocations]=useState<Row[]>([]);
 const [suppliers,setSuppliers]=useState<Row[]>([]);
 const [drafts,setDrafts]=useState<Row[]>([]);
 const [busy,setBusy]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [success,setSuccess]=useState('');
 const [step,setStep]=useState<'order'|'items'|'verify'>('order');
 const [receipt,setReceipt]=useState<Receipt|null>(null);
 const [rut,setRut]=useState('');
 const [supplierName,setSupplierName]=useState('');
 const [company,setCompany]=useState('LO_INFANTE');
 const [documentType,setDocumentType]=useState('FACTURA');
 const [documentNumber,setDocumentNumber]=useState('');
 const [warehouseId,setWarehouseId]=useState('');
 const [notes,setNotes]=useState('');
 const [lines,setLines]=useState<Line[]>([]);

 const loadBase=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const [p,w,l,s,r]=await Promise.all(['products','warehouses','locations','suppliers','receipts'].map(async resource=>{
    const res=await fetch('/api/wms/'+resource,{cache:'no-store'});const data=await res.json();
    if(!res.ok)throw new Error(responseError(data,'No se pudieron cargar los datos de recepción.'));
    return data;
   }));
   setProducts(Array.isArray(p)?p:[]);setWarehouses(Array.isArray(w)?w.filter((x:Row)=>x.active!==false):[]);
   setLocations(Array.isArray(l)?l.filter((x:Row)=>x.active!==false):[]);
   setSuppliers(Array.isArray(s)?s:[]);setDrafts(Array.isArray(r)?r.filter((x:Row)=>x.status==='draft'):[]);
  }catch(e){setError(e instanceof Error?e.message:'Error de conexión con el WMS.');}
  finally{setBusy(false);}
 },[]);
 useEffect(()=>{void loadBase();},[loadBase]);

 const availableLocations=useMemo(()=>locations.filter(l=>l.warehouse_id===warehouseId&&l.code!=='A PISO'),[locations,warehouseId]);
 const selectedSupplier=useMemo(()=>suppliers.find(s=>normalizeRut(String(s.rut))===normalizeRut(rut)),[suppliers,rut]);
 const totalExpected=useMemo(()=>lines.reduce((sum,line)=>sum+num(line.expected_quantity),0),[lines]);
 const totalCounted=useMemo(()=>lines.reduce((sum,line)=>sum+line.pallets.reduce((p,pallet)=>p+num(pallet.counted_quantity),0),0),[lines]);
 const totalPallets=useMemo(()=>lines.reduce((sum,line)=>sum+line.pallets.length,0),[lines]);

 const post=async(body:Row)=>{
  const res=await fetch('/api/wms/receipts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();if(!res.ok||data.ok===false)throw new Error(responseError(data,'No se pudo completar la operación.'));
  return data.data;
 };
 const updateLine=(key:string,patch:Partial<Line>)=>setLines(current=>current.map(line=>line.key===key?{...line,...patch}:line));
 const updatePallet=(lineKey:string,palletKey:string,patch:Partial<Pallet>)=>setLines(current=>current.map(line=>line.key!==lineKey?line:{...line,pallets:line.pallets.map(p=>p.key===palletKey?{...p,...patch}:p)}));

 const beginOrder=async(e:React.FormEvent)=>{
  e.preventDefault();setError('');setSuccess('');
  if(!validRut(rut)){setError('El RUT del proveedor no es válido. Revisa el dígito verificador.');return;}
  if(!supplierName.trim()){setError('Ingresa el nombre o razón social del proveedor.');return;}
  if(!documentNumber.trim()){setError('Ingresa el número de factura o guía de despacho.');return;}
  if(!warehouseId){setError('Selecciona el almacén de recepción.');return;}
  setSaving(true);
  try{
   const data=await post({action:'create_order',supplier_rut:formatRut(rut),supplier_name:supplierName.trim(),destination_company:company,document_type:documentType,document_number:documentNumber.trim(),warehouse_id:warehouseId,notes});
   setReceipt(data);setRut(formatRut(rut));setStep('items');setLines([newLine()]);
   setSuppliers(current=>{const exists=current.some(s=>normalizeRut(String(s.rut))===normalizeRut(rut));return exists?current.map(s=>normalizeRut(String(s.rut))===normalizeRut(rut)?{...s,name:supplierName.trim()}:s):[...current,{id:data.supplier_id,rut:data.supplier_rut,name:data.supplier_name,active:true}];});
   await loadDrafts();
  }catch(e){setError(e instanceof Error?e.message:'No se pudo crear la orden de ingreso.');}
  finally{setSaving(false);}
 };
 const loadDrafts=async()=>{
  try{const r=await fetch('/api/wms/receipts',{cache:'no-store'});const d=await r.json();if(r.ok)setDrafts(Array.isArray(d)?d.filter((x:Row)=>x.status==='draft'):[]);}catch{}
 };
 const resumeDraft=async(id:string)=>{
  setSaving(true);setError('');setSuccess('');
  try{
   const r=await fetch('/api/wms/receipts?id='+encodeURIComponent(id),{cache:'no-store'});const d=await r.json();
   if(!r.ok||!Array.isArray(d)||!d[0])throw new Error(responseError(d,'No se pudo abrir la orden.'));
   const x=d[0];setReceipt(x);setRut(x.supplier_rut||'');setSupplierName(x.supplier_name||'');setCompany(x.destination_company||'LO_INFANTE');setDocumentType(x.document_type||'FACTURA');setDocumentNumber(x.document_number||'');setWarehouseId(x.warehouse_id||'');setNotes(x.notes||'');
   const itemRows=Array.isArray(x.wms_receipt_items)?x.wms_receipt_items:[];
   setLines(itemRows.map((item:Row)=>({key:makeKey(),product_id:item.product_id,expected_quantity:String(item.expected_quantity),net_kg:String(item.net_kg||0),gross_kg:String(item.gross_kg||0),manufactured_on:item.manufactured_on||'',expires_on:item.expires_on||'',split_count:String(item.wms_receipt_pallets?.length||1),pallets:(item.wms_receipt_pallets||[]).map((p:Row)=>({key:makeKey(),id:p.id,sscc:p.sscc,expected_quantity:String(p.expected_quantity),counted_quantity:String(p.counted_quantity??0),location_id:p.location_id||null,net_kg:String(p.net_kg||0),gross_kg:String(p.gross_kg||0),status:p.status,sscc_verified:p.sscc_verified===true}))})));
   setStep(itemRows.length?'verify':'items');
  }catch(e){setError(e instanceof Error?e.message:'No se pudo abrir la recepción.');}
  finally{setSaving(false);}
 };
 const splitLine=(line:Line)=>{
  const count=Math.max(1,Math.min(100,Math.floor(num(line.split_count)||1)));
  const quantity=num(line.expected_quantity);
  if(quantity<=0){setError('Ingresa primero la cantidad de factura para distribuir los pallets.');return;}
  const base=Math.floor((quantity/count)*1000)/1000;
  let remaining=quantity;
  const palletRows=Array.from({length:count},(_,i)=>{
   const q=i===count-1?Number(remaining.toFixed(3)):base;remaining=Number((remaining-q).toFixed(3));
   return {key:makeKey(),expected_quantity:String(q),counted_quantity:'0',location_id:'',net_kg:String(num(line.net_kg)*q/quantity),gross_kg:String(num(line.gross_kg)*q/quantity),sscc_verified:false};
  });
  updateLine(line.key,{pallets:palletRows});setError('');
 };
 const addPallet=(line:Line)=>{
  const assigned=line.pallets.reduce((sum,p)=>sum+num(p.expected_quantity),0);
  const remaining=Math.max(0,num(line.expected_quantity)-assigned);
  updateLine(line.key,{pallets:[...line.pallets,{key:makeKey(),expected_quantity:String(remaining),counted_quantity:'0',location_id:'',net_kg:'0',gross_kg:'0',sscc_verified:false}]});
 };
 const removePallet=(line:Line,key:string)=>{
  if(line.pallets.length<=1)return;
  updateLine(line.key,{pallets:line.pallets.filter(p=>p.key!==key)});
 };
 const savePlan=async()=>{
  setError('');setSuccess('');
  if(!receipt?.id){setError('No hay una orden de ingreso abierta.');return;}
  if(!lines.length){setError('Agrega al menos un artículo.');return;}
  const seen=new Set<string>();
  for(const line of lines){
   if(!line.product_id||num(line.expected_quantity)<=0){setError('Cada artículo debe tener SKU y cantidad de factura.');return;}
   if(seen.has(line.product_id)){setError('No repitas el mismo código de artículo en dos líneas. Ajusta la cantidad en una sola línea.');return;}
   seen.add(line.product_id);
   if(!line.pallets.length){setError('Cada artículo debe tener al menos un pallet.');return;}
   const planned=line.pallets.reduce((sum,p)=>sum+num(p.expected_quantity),0);
   if(Math.abs(planned-num(line.expected_quantity))>0.001){setError('La suma de cantidades planificadas en los pallets debe coincidir con la factura para '+(products.find(p=>p.id===line.product_id)?.sku||'el artículo')+'.');return;}
   if(line.pallets.some(p=>num(p.expected_quantity)<=0)){setError('Cada pallet debe tener cantidad planificada y ubicación.');return;}
  }
  setSaving(true);
  try{
   const payload=lines.map(line=>({product_id:line.product_id,expected_quantity:num(line.expected_quantity),net_kg:num(line.net_kg),gross_kg:num(line.gross_kg),manufactured_on:line.manufactured_on||null,expires_on:line.expires_on||null,pallets:line.pallets.map(p=>({expected_quantity:num(p.expected_quantity),counted_quantity:0,location_id:p.location_id||null,net_kg:num(line.expected_quantity)>0?num(line.net_kg)*num(p.expected_quantity)/num(line.expected_quantity):0,gross_kg:num(line.expected_quantity)>0?num(line.gross_kg)*num(p.expected_quantity)/num(line.expected_quantity):0}))}));
   const data=await post({action:'save_plan',receipt_id:receipt.id,lines:payload});
   const saved=(data?.items||[]).map((item:Row,index:number)=>({...lines[index],product_id:item.product_id,pallets:(item.pallets||[]).map((p:Row,pIndex:number)=>({...lines[index].pallets[pIndex],id:p.id,sscc:p.sscc,expected_quantity:String(p.expected_quantity),counted_quantity:String(p.counted_quantity),location_id:p.location_id,status:p.status,sscc_verified:p.sscc_verified===true}))}));
   setLines(saved);setStep('verify');setSuccess('Planificación guardada. Se asignó una ubicación libre automáticamente cuando no elegiste una manualmente y se generó un SSCC interno único para cada pallet.');await loadDrafts();
  }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar la planificación.');}
  finally{setSaving(false);}
 };
 const confirmReceipt=async()=>{
  setError('');setSuccess('');
  if(!receipt?.id||!lines.length){setError('No hay una recepción lista para confirmar.');return;}
  const counts=lines.flatMap(line=>line.pallets.map(p=>({pallet_id:p.id,counted_quantity:num(p.counted_quantity),sscc_verified:p.sscc_verified===true})));
  if(counts.some(p=>!p.pallet_id)){setError('Guarda primero la planificación para asignar los SSCC.');return;}
  if(counts.some(p=>!p.sscc_verified)){setError('Confirma que el código SSCC de cada pallet sea correcto antes de cerrar la recepción.');return;}
  if(totalCounted<=0){setError('No puedes confirmar una recepción sin unidades físicas contadas.');return;}
  if(lines.some(line=>line.pallets.some(p=>num(p.counted_quantity)>num(p.expected_quantity)))){
   setError('Hay un pallet con más unidades que su cantidad planificada. Corrige el conteo antes de confirmar.');return;
  }
  if(lines.some(line=>line.pallets.reduce((sum,p)=>sum+num(p.counted_quantity),0)>num(line.expected_quantity))){
   setError('El total contado de un artículo supera la cantidad de la factura. No se puede confirmar.');return;
  }
  const shortage=lines.reduce((sum,line)=>sum+num(line.expected_quantity)-line.pallets.reduce((s,p)=>s+num(p.counted_quantity),0),0);
  if(shortage>0&&!window.confirm('Hay un faltante de '+money(shortage)+' unidades respecto de la factura. La recepción se registrará como parcial y solo se ingresará el conteo real. ¿Deseas continuar?'))return;
  setSaving(true);
  try{
   const result=await post({action:'confirm',receipt_id:receipt.id,counts});
   setSuccess('Recepción '+result.receipt_no+' confirmada. Lote '+result.lot_code+'. Ingresadas '+money(num(result.counted_quantity))+' unidades.'+(result.has_discrepancy?' Faltante registrado: '+money(num(result.shortage_quantity))+' unidades.':' Todas las cantidades coinciden.'));
   setReceipt(null);setLines([]);setStep('order');setDocumentNumber('');setNotes('');await loadBase();
  }catch(e){setError(e instanceof Error?e.message:'No se pudo confirmar la recepción.');}
  finally{setSaving(false);}
 };
 const cancelCurrent=()=>{setReceipt(null);setLines([]);setStep('order');setError('');setSuccess('');};
 const selectProductByCode=(lineKey:string,query:string)=>{
  const code=query.trim().toLocaleLowerCase('es');
  if(!code)return false;
  const match=products.find(p=>String(p.sku||'').trim().toLocaleLowerCase('es')===code);
  if(!match)return false;
  updateLine(lineKey,{product_id:match.id});
  setProductSearch(current=>({...current,[lineKey]:String(match.sku)}));
  setError('');
  return true;
 };

 return <section className="receiving-module">
  <div className="receiving-header"><div><span className="eyebrow">INGRESO CONTROLADO · TRAZABILIDAD POR LOTE Y SSCC</span><h2>Registrar recepción</h2><p>Orden de ingreso, distribución de pallets y validación de cantidades contra factura o guía.</p></div><button className="secondary-button" onClick={()=>void loadBase()} disabled={busy}><RefreshCw size={14}/> Actualizar</button></div>
  <div className="receiving-steps two-step">
   <div className={step==='order'?'receiving-step active':'receiving-step'}><span>01</span><div><b>Orden de ingreso</b><small>Proveedor, empresa y documento</small></div></div>
   <div className={step!=='order'?'receiving-step active':'receiving-step'}><span>02</span><div><b>Artículos, pallets y verificación</b><small>{step==='verify'?'Validar SSCC, contar y confirmar':'Códigos, cantidades y distribución de pallets'}</small></div></div>
  </div>
  {error&&<div className="receiving-alert error"><AlertTriangle size={17}/><span>{error}</span></div>}
  {success&&<div className="receiving-alert success"><CheckCircle2 size={17}/><span>{success}</span></div>}

  {!receipt&&step==='order'&&<div className="receiving-layout">
   <form className="receiving-card" onSubmit={beginOrder}>
    <div className="receiving-card-title"><div className="receiving-card-icon"><FileText size={19}/></div><div><h3>1. Datos de la orden de ingreso</h3><p>Los datos del proveedor quedan guardados para próximas recepciones.</p></div></div>
    <div className="receiving-form-grid">
     <label>RUT del proveedor<input value={rut} onChange={e=>{setRut(e.target.value);setError('');}} onBlur={()=>{if(rut.trim()){setRut(formatRut(rut));const saved=suppliers.find(s=>normalizeRut(String(s.rut))===normalizeRut(rut));if(saved)setSupplierName(saved.name);}}} placeholder="76.123.456-0" required/></label>
     <label>Nombre / razón social<input value={supplierName} onChange={e=>setSupplierName(e.target.value)} placeholder="Nombre del proveedor" list="wms-supplier-names" required/><datalist id="wms-supplier-names">{suppliers.map(s=><option key={s.id} value={s.name}/>)}</datalist></label>
     {selectedSupplier&&<div className="receiving-supplier-match"><CheckCircle2 size={14}/> Proveedor registrado: {selectedSupplier.name}</div>}
     <label>Empresa de destino<select value={company} onChange={e=>setCompany(e.target.value)}><option value="LO_INFANTE">Lo Infante · Lote MLxxxxx</option><option value="PORVENIR_SPA">Porvenir SpA · Lote Mxxxxx</option></select></label>
     <label>Almacén de recepción<select required value={warehouseId} onChange={e=>setWarehouseId(e.target.value)}><option value="">Selecciona almacén</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}</select></label>
     <label>Tipo de documento<select value={documentType} onChange={e=>setDocumentType(e.target.value)}><option value="FACTURA">Factura</option><option value="GUIA_DESPACHO">Guía de despacho</option></select></label>
     <label>Número de documento<input required value={documentNumber} onChange={e=>setDocumentNumber(e.target.value)} placeholder="Número de factura o guía"/></label>
     <label className="receiving-full">Observaciones (opcional)<textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2} placeholder="Datos adicionales de la recepción"/></label>
    </div>
    <div className="receiving-rule"><ShieldCheck size={16}/><span>El sistema genera el número de recepción y asigna un lote correlativo único según la empresa seleccionada.</span></div>
    <button className="primary-button receiving-main-action" disabled={saving||busy}>{saving?'Creando orden…':'Crear orden de ingreso'} <ArrowRight size={16}/></button>
   </form>
   <aside className="receiving-card receiving-drafts"><div className="receiving-card-title"><div className="receiving-card-icon"><ClipboardList size={19}/></div><div><h3>Órdenes pendientes</h3><p>Continúa una recepción guardada sin comenzar de nuevo.</p></div></div>
    {busy?<p className="receiving-muted">Cargando…</p>:drafts.length===0?<div className="receiving-empty">No hay órdenes pendientes.</div>:drafts.map(d=><article className="receiving-draft" key={d.id}><div><b>{d.receipt_no}</b><span>{d.supplier_name||'Proveedor'} · {d.document_type==='FACTURA'?'Factura':'Guía'} {d.document_number}</span><small>{d.lot_code} · {d.destination_company==='LO_INFANTE'?'Lo Infante':'Porvenir SpA'}</small></div><button className="secondary-button" onClick={()=>void resumeDraft(d.id)} disabled={saving}>Continuar</button></article>)}
   </aside>
  </div>}

  {receipt&&step==='items'&&<div className="receiving-card">
   <div className="receiving-order-summary"><div><span className="eyebrow">ORDEN DE INGRESO · BORRADOR</span><h3>{receipt.receipt_no}</h3><p>{receipt.supplier_name} · RUT {receipt.supplier_rut} · {receipt.document_type==='FACTURA'?'Factura':'Guía de despacho'} {receipt.document_number}</p></div><div className="receiving-lot"><small>LOTE CORRELATIVO</small><b>{receipt.lot_code}</b><span>{receipt.destination_company==='LO_INFANTE'?'LO INFANTE':'PORVENIR SPA'}</span></div></div>
   <div className="receiving-card-title"><div className="receiving-card-icon"><Package size={19}/></div><div><h3>2. Artículos y distribución de pallets</h3><p>Selecciona el SKU: la descripción se completa automáticamente. La cantidad debe coincidir con el documento.</p></div></div>
   <div className="receiving-lines">{lines.map((line,index)=>{
    const product=products.find(p=>p.id===line.product_id);
    const palletExpected=line.pallets.reduce((sum,p)=>sum+num(p.expected_quantity),0);
    return <article className="receiving-line-card" key={line.key}>
     <div className="receiving-line-heading"><b>Artículo {index+1}</b>{lines.length>1&&<button type="button" className="receiving-remove" onClick={()=>setLines(v=>v.filter(x=>x.key!==line.key))}><Trash2 size={14}/> Quitar artículo</button>}</div>
     <div className="receiving-form-grid">
      <label className="receiving-product-search">Código de artículo ERP<input value={productSearch[line.key]??(product?String(product.sku):'')} onChange={e=>{setProductSearch(v=>({...v,[line.key]:e.target.value}));if(line.product_id)updateLine(line.key,{product_id:''});}} onKeyDown={e=>{if(e.key==='Enter'&&selectProductByCode(line.key,e.currentTarget.value))e.preventDefault();}} onBlur={e=>{selectProductByCode(line.key,e.currentTarget.value);}} placeholder="Ingresa el SKU o busca por descripción…" autoComplete="off" role="combobox" aria-expanded={Boolean((productSearch[line.key]||'').trim())} aria-controls={"receiving-product-results-"+line.key} aria-label="Ingresar código de artículo ERP o buscar por descripción"/>{(productSearch[line.key]||'').trim()&&!line.product_id&&<div id={"receiving-product-results-"+line.key} className="receiving-product-results" role="listbox">{products.filter(p=>{const q=String(productSearch[line.key]||'').trim().toLocaleLowerCase('es');return String(p.sku||'').toLocaleLowerCase('es').includes(q)||String(p.description||'').toLocaleLowerCase('es').includes(q);}).slice(0,15).map(p=><button type="button" role="option" aria-selected="false" key={p.id} onClick={()=>{updateLine(line.key,{product_id:p.id});setProductSearch(v=>({...v,[line.key]:String(p.sku)}));setError('');}}><b>{p.sku}</b><span>{p.description}</span></button>)}{products.filter(p=>{const q=String(productSearch[line.key]||'').trim().toLocaleLowerCase('es');return String(p.sku||'').toLocaleLowerCase('es').includes(q)||String(p.description||'').toLocaleLowerCase('es').includes(q);}).length===0&&<small>No se encontraron artículos. Revisa el código o la descripción.</small>}</div>}</label>
      <label>Cantidad según factura<input type="number" min="0.001" step="0.001" value={line.expected_quantity} onChange={e=>updateLine(line.key,{expected_quantity:e.target.value})} placeholder="Ej. 3000"/></label>
      {product&&<div className="receiving-product-auto"><CheckCircle2 size={15}/><span><b>{product.description}</b><small>SKU {product.sku} · artículo reconocido automáticamente</small></span></div>}
      <label>KG neto total<input type="number" min="0" step="0.001" value={line.net_kg} onChange={e=>updateLine(line.key,{net_kg:e.target.value})}/></label>
      <label>KG bruto total<input type="number" min="0" step="0.001" value={line.gross_kg} onChange={e=>updateLine(line.key,{gross_kg:e.target.value})}/></label>
      <label>Fecha de producción<input type="date" value={line.manufactured_on} onChange={e=>updateLine(line.key,{manufactured_on:e.target.value})}/></label>
      <label>Fecha de vencimiento<input type="date" value={line.expires_on} onChange={e=>updateLine(line.key,{expires_on:e.target.value})}/></label>
     </div>
     <div className="receiving-pallet-builder"><div><b>Distribución de pallets</b><span>Planificado: {money(palletExpected)} / {money(num(line.expected_quantity))} unidades</span></div><div className="receiving-split-control"><label>N° de pallets<input type="number" min="1" max="100" value={line.split_count} onChange={e=>updateLine(line.key,{split_count:e.target.value})}/></label><button type="button" className="secondary-button" onClick={()=>splitLine(line)}><Boxes size={14}/> Distribuir cantidad</button><button type="button" className="secondary-button" onClick={()=>addPallet(line)}><Plus size={14}/> Agregar pallet</button></div>
      {line.pallets.map((p,pIndex)=><div className="receiving-pallet-row" key={p.key}><div className="receiving-pallet-number"><Package size={15}/><b>Pallet {pIndex+1}</b>{p.sscc&&<small>{p.sscc}</small>}</div><label>Cantidad planificada<input type="number" min="0.001" step="0.001" value={p.expected_quantity} onChange={e=>updatePallet(line.key,p.key,{expected_quantity:e.target.value})}/></label><label>Ubicación<select value={p.location_id} onChange={e=>updatePallet(line.key,p.key,{location_id:e.target.value})}><option value="">Automática — primer rack libre; 0-0-0 como respaldo</option>{availableLocations.map(l=><option key={l.id} value={l.id}>{l.code}</option>)}</select></label><small className="receiving-muted">Las ubicaciones ocupadas o reservadas se consideran completas. La asignación automática usa un rack libre y recurre a 0-0-0 solo si no quedan racks disponibles.</small>{line.pallets.length>1&&<button type="button" className="receiving-remove-icon" aria-label="Quitar pallet" onClick={()=>removePallet(line,p.key)}><Trash2 size={15}/></button>}</div>)}
      {Math.abs(palletExpected-num(line.expected_quantity))>0.001&&<div className="receiving-inline-warning"><AlertTriangle size={14}/> La distribución de pallets debe sumar exactamente la cantidad de la factura.</div>}
     </div>
    </article>;
   })}</div>
   <div className="receiving-lines-footer"><button type="button" className="secondary-button" onClick={()=>setLines(v=>[...v,newLine()])}><Plus size={15}/> Agregar otro código de artículo</button><div><span>Total documento: <b>{money(totalExpected)} unidades</b></span><span>{lines.length} artículos · {totalPallets} pallets</span></div></div>
   <div className="receiving-actions"><button type="button" className="secondary-button" onClick={cancelCurrent}><ArrowLeft size={15}/> Cancelar edición</button><button type="button" className="primary-button" onClick={()=>void savePlan()} disabled={saving||busy}><Save size={15}/> {saving?'Guardando…':'Guardar pallets y generar SSCC'}</button></div>
  </div>}

  {receipt&&step==='verify'&&<div className="receiving-card">
   <div className="receiving-order-summary"><div><span className="eyebrow">VERIFICACIÓN DE RECEPCIÓN</span><h3>{receipt.receipt_no}</h3><p>{receipt.supplier_name} · {receipt.document_type==='FACTURA'?'Factura':'Guía'} {receipt.document_number} · Lote {receipt.lot_code}</p></div><div className="receiving-lot"><small>UNIDADES DOCUMENTO</small><b>{money(totalExpected)}</b><span>{totalPallets} pallets con SSCC asignado</span></div></div>
   <div className="receiving-card-title"><div className="receiving-card-icon"><ShieldCheck size={19}/></div><div><h3>3. Verificar cada SSCC y cantidad física</h3><p>Cuenta las cajas de cada pallet. El sistema compara lo recibido con lo declarado en factura.</p></div></div>
   <div className="receiving-lines">{lines.map(line=>{
    const product=products.find(p=>p.id===line.product_id);
    const counted=line.pallets.reduce((sum,p)=>sum+num(p.counted_quantity),0);
    const over=line.pallets.some(p=>num(p.counted_quantity)>num(p.expected_quantity));
    return <article className="receiving-line-card" key={line.key}>
     <div className="receiving-line-heading"><b>{product?.sku||'Artículo'} · {product?.description||''}</b><span className={over?'receiving-total over':counted===num(line.expected_quantity)?'receiving-total ok':'receiving-total warn'}>{money(counted)} / {money(num(line.expected_quantity))} unidades</span></div>
     {line.pallets.map((p,pIndex)=>{
      const actual=num(p.counted_quantity),expected=num(p.expected_quantity),state=actual>expected?'over':actual===expected?'ok':actual===0?'missing':'short';
      return <div className={'receiving-verify-pallet '+state} key={p.key}>
       <div className="receiving-verify-identity"><Package size={17}/><div><b>Pallet {pIndex+1}</b><strong>{p.sscc||'SSCC pendiente'}</strong><small>Ubicación: {locations.find(l=>l.id===p.location_id)?.code||'—'}</small></div></div><label className="receiving-sscc-verify"><input type="checkbox" checked={p.sscc_verified===true} onChange={e=>updatePallet(line.key,p.key,{sscc_verified:e.target.checked})}/><span>Confirmar SSCC correcto</span></label>
       <div className="receiving-verify-expected"><small>Factura / planificado</small><b>{money(expected)}</b></div>
       <label className="receiving-count-input">Cantidad física contada<input type="number" min="0" step="0.001" value={p.counted_quantity} onChange={e=>updatePallet(line.key,p.key,{counted_quantity:e.target.value})}/></label>
       <div className="receiving-verify-status">{state==='ok'?<><CheckCircle2 size={16}/> Correcto</>:state==='over'?<><AlertTriangle size={16}/> EXCESO: supera la cantidad planificada</>:state==='missing'?<><AlertTriangle size={16}/> Sin unidades contadas</>:<><AlertTriangle size={16}/> Faltan {money(expected-actual)} unidades</>}</div>
      </div>;
     })}
    </article>;
   })}</div>
   <div className="receiving-reconciliation">
    <div><small>CANTIDAD DOCUMENTO</small><b>{money(totalExpected)}</b></div><div><small>CONTEO FÍSICO</small><b>{money(totalCounted)}</b></div><div className={totalCounted>totalExpected?'over':totalCounted<totalExpected?'warn':'ok'}><small>{totalCounted>totalExpected?'EXCESO':totalCounted<totalExpected?'FALTANTE':'DIFERENCIA'}</small><b>{money(Math.abs(totalExpected-totalCounted))}</b></div>
   </div>
   {lines.some(line=>line.pallets.some(p=>p.sscc_verified!==true))&&<div className="receiving-alert warning"><AlertTriangle size={17}/> Debes marcar como correcto el SSCC de cada pallet antes de confirmar.</div>}
   {lines.some(line=>line.pallets.some(p=>num(p.counted_quantity)>num(p.expected_quantity)))&&<div className="receiving-alert error"><AlertTriangle size={17}/> Un pallet supera la cantidad autorizada. Corrige el conteo; no se permitirá confirmar un exceso.</div>}
   {totalCounted<totalExpected&&<div className="receiving-alert warning"><AlertTriangle size={17}/> Hay un faltante de {money(totalExpected-totalCounted)} unidades. Puedes registrar la recepción parcial; el faltante quedará auditado y no ingresará al stock.</div>}
   <div className="receiving-actions"><button type="button" className="secondary-button" onClick={()=>setStep('items')}><ArrowLeft size={15}/> Volver a pallets</button><button type="button" className="primary-button" onClick={()=>void confirmReceipt()} disabled={saving||lines.some(line=>line.pallets.some(p=>num(p.counted_quantity)>num(p.expected_quantity)||p.sscc_verified!==true))||totalCounted<=0}><Check size={16}/> {saving?'Confirmando…':totalCounted<totalExpected?'Confirmar recepción parcial':'Confirmar recepción'}</button></div>
  </div>}

  <div className="receiving-footnote"><ShieldCheck size={15}/><span>Los borradores no modifican el inventario. El stock real, los movimientos, los SSCC y la auditoría se registran en una sola transacción al confirmar la recepción.</span></div>
 </section>;
}
