'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {AlertTriangle,CheckCircle2,ClipboardCheck,MapPin,PackageCheck,RefreshCw,Truck,X} from 'lucide-react';
import Scanner from '@/components/Scanner';

type Allocation={
 allocation_id:string;order_line_id:string;inventory_id:string;sku:string;description:string;lot:string;
 requested_quantity:number|string;reserved_quantity:number|string;picked_quantity:number|string;
 confirmed:boolean;shortage_reason:string|null;notes:string|null;location_id:string;location_code:string;barcode_value:string|null;
 warehouse_code:string;warehouse_name:string;
};
type Payload={order_id:string;order_no:string;customer:string;destination:string;status:string;allocations:Allocation[]};
const qty=(v:number|string)=>Number(v).toLocaleString('es-CL',{maximumFractionDigits:3});
export default function OrderPicking({orderId,onClose,onComplete}:{orderId:string;onClose:()=>void;onComplete:(guide:Record<string,unknown>)=>void}){
 const [payload,setPayload]=useState<Payload|null>(null);
 const [allocations,setAllocations]=useState<Allocation[]>([]);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [scanMessage,setScanMessage]=useState('');
 const [activeAllocation,setActiveAllocation]=useState('');
 const [notes,setNotes]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const r=await fetch('/api/wms/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start_picking',order_id:orderId})});
   const d=await r.json();if(!r.ok||d.ok===false)throw Error(d.error||'No se pudo abrir el picking');
   const data=d.data as Payload;setPayload(data);setAllocations(Array.isArray(data.allocations)?data.allocations:[]);
  }catch(e){setError(e instanceof Error?e.message:'Error al cargar el picking');}
  finally{setLoading(false);}
 },[orderId]);
 useEffect(()=>{void load();},[load]);
 const update=(id:string,patch:Partial<Allocation>)=>setAllocations(rows=>rows.map(row=>row.allocation_id===id?{...row,...patch}:row));
 const onScan=useCallback((raw:string)=>{
  const code=raw.trim().toUpperCase();
  const match=allocations.find(a=>[a.sku,a.lot,a.location_code,a.barcode_value].some(v=>String(v||'').trim().toUpperCase()===code));
  if(match){setActiveAllocation(match.allocation_id);setScanMessage('Lectura válida: '+match.sku+' · lote '+match.lot+' · ubicación '+match.location_code+'. Confirma físicamente la cantidad recogida.');}
  else setScanMessage('El código '+code+' no corresponde a un SKU, lote o ubicación de este pedido.');
 },[allocations]);
 const totals=useMemo(()=>({reserved:allocations.reduce((s,a)=>s+Number(a.reserved_quantity),0),picked:allocations.reduce((s,a)=>s+Number(a.picked_quantity),0),confirmed:allocations.filter(a=>a.confirmed).length}),[allocations]);
 const save=async()=>{
  setSaving(true);setError('');setNotice('');
  try{
   const r=await fetch('/api/wms/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save_picking',order_id:orderId,lines:allocations.map(a=>({allocation_id:a.allocation_id,picked_quantity:Number(a.picked_quantity),confirmed:a.confirmed,shortage_reason:a.shortage_reason||'',notes:a.notes||''}))})});
   const d=await r.json();if(!r.ok||d.ok===false)throw Error(d.error||'No se pudo guardar el picking');
   const status=d.data?.status||'picking';setPayload(p=>p?{...p,status}:p);
   setNotice(status==='ready'?'Picking completado. Revisa las cantidades y confirma el despacho.':'Avance de picking guardado. Quedan líneas por confirmar.');
  }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar');}
  finally{setSaving(false);}
 };
 const confirmDispatch=async()=>{
  if(!window.confirm('¿Confirmas la salida de las cantidades recogidas? Esta acción descontará el stock y liberará las reservas no entregadas.'))return;
  setSaving(true);setError('');
  try{
   const r=await fetch('/api/wms/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'confirm_dispatch',order_id:orderId,notes})});
   const d=await r.json();if(!r.ok||d.ok===false)throw Error(d.error||'No se pudo confirmar el despacho');
   if(!d.data?.guide)throw Error('El despacho se confirmó, pero no se recibió la guía. Verifica el pedido antes de repetir la operación.');
   onComplete(d.data.guide as Record<string,unknown>);
  }catch(e){setError(e instanceof Error?e.message:'No se pudo confirmar el despacho');}
  finally{setSaving(false);}
 };
 return <div className="order-picking-backdrop">
  <section className="order-picking-modal" role="dialog" aria-modal="true" aria-label="Preparación y despacho de pedido">
   <header className="order-picking-header"><div><span className="eyebrow">OPERACIÓN DE BODEGA</span><h2>{payload?.status==='ready'?'Revisar y confirmar despacho':'Preparación de pedido · Picking'}</h2><p>{payload?.order_no||'Cargando pedido…'} · {payload?.customer||''} · {payload?.destination||''}</p></div><button className="dialog-close" onClick={onClose} aria-label="Cerrar"><X size={19}/></button></header>
   {loading?<div className="empty-state">Cargando reservas y ubicaciones…</div>:error&&!payload?<div className="auth-error">{error}</div>:<>
    <div className="order-picking-summary"><div><small>UNIDADES RESERVADAS</small><b>{qty(totals.reserved)}</b></div><div><small>UNIDADES RECOGIDAS</small><b>{qty(totals.picked)}</b></div><div><small>ASIGNACIONES CONFIRMADAS</small><b>{totals.confirmed}/{allocations.length}</b></div><div><small>ESTADO</small><b>{payload?.status==='ready'?'LISTO PARA DESPACHO':'EN PICKING'}</b></div></div>
    {payload?.status==='picking'&&<details className="picking-scanner"><summary>Usar escáner existente (cámara / pistola USB / Bluetooth)</summary><Scanner onScan={onScan}/>{scanMessage&&<p className="picking-scan-message">{scanMessage}</p>}</details>}
    {scanMessage&&payload?.status!=='picking'&&<p className="picking-scan-message">{scanMessage}</p>}
    <div className="order-picking-lines">{allocations.map((a,i)=>{
     const shortage=Number(a.picked_quantity)<Number(a.reserved_quantity);
     return <article key={a.allocation_id} className={'order-picking-line '+(activeAllocation===a.allocation_id?'is-scan-match':'')}>
      <div className="order-picking-line-head"><b>{i+1}. {a.sku} · {a.description}</b>{a.confirmed?<span className="picking-confirmed"><CheckCircle2 size={14}/> Confirmada</span>:<span className="picking-pending">Pendiente</span>}</div>
      <div className="picking-line-meta"><span><b>Lote</b> {a.lot}</span><span><MapPin size={13}/> {a.warehouse_code} / {a.location_code}</span><span><b>Solicitado</b> {qty(a.requested_quantity)}</span><span><b>Reservado aquí</b> {qty(a.reserved_quantity)}</span><span><b>Pendiente</b> {qty(Math.max(0,Number(a.reserved_quantity)-Number(a.picked_quantity)))}</span></div>
      <div className="picking-input-grid">
       <label>Cantidad recogida<input type="number" min="0" max={Number(a.reserved_quantity)} step="0.001" disabled={payload?.status==='ready'} value={a.picked_quantity} onChange={e=>update(a.allocation_id,{picked_quantity:e.target.value as unknown as number,confirmed:false})}/></label>
       <label>Observación de línea<input type="text" disabled={payload?.status==='ready'||a.confirmed} value={a.notes||''} onChange={e=>update(a.allocation_id,{notes:e.target.value})} placeholder="Opcional"/></label>
      </div>
      {shortage&&<label className="picking-shortage">Motivo de diferencia (obligatorio al confirmar)<input disabled={payload?.status==='ready'||a.confirmed} value={a.shortage_reason||''} onChange={e=>update(a.allocation_id,{shortage_reason:e.target.value})} placeholder="Ej.: faltante físico, pallet incompleto…"/></label>}
      <label className="picking-check"><input type="checkbox" disabled={payload?.status==='ready'||a.confirmed} checked={a.confirmed} onChange={e=>update(a.allocation_id,{confirmed:e.target.checked})}/><span>Confirmo el conteo físico de esta ubicación y lote</span></label>
      {shortage&&<small className="picking-difference"><AlertTriangle size={13}/> Diferencia pendiente: {qty(Number(a.reserved_quantity)-Number(a.picked_quantity))} unidades. Se liberará al confirmar el despacho.</small>}
     </article>;
    })}</div>
    {payload?.status==='ready'&&<div className="picking-dispatch-notes"><label>Observaciones del despacho<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Observaciones para la guía definitiva"/></label><p>El despacho descontará solamente las cantidades recogidas y liberará el saldo reservado no entregado. No hay descuentos efectuados todavía.</p></div>}
    {error&&<div className="auth-error" role="alert">{error}</div>}{notice&&<div className="notice"><CheckCircle2 size={17}/><b>{notice}</b></div>}
    <footer className="order-picking-footer"><button className="secondary-button" onClick={onClose} disabled={saving}>Cerrar</button>{payload?.status==='ready'?<button className="primary-button" onClick={()=>void confirmDispatch()} disabled={saving}><Truck size={16}/>{saving?'Confirmando…':'Confirmar entrega y despacho'}</button>:<button className="primary-button" onClick={()=>void save()} disabled={saving||allocations.length===0}><ClipboardCheck size={16}/>{saving?'Guardando…':'Guardar picking'}</button>}</footer>
   </>}
  </section>
 </div>;
}
