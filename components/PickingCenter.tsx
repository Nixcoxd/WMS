'use client';

import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {Activity,AlertTriangle,ClipboardList,PackageCheck,RefreshCw,Search,ShieldCheck,Truck} from 'lucide-react';
import OrderPicking from '@/components/OrderPicking';
import DispatchGuide from '@/components/DispatchGuide';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row=Record<string,any>;
type Guide=Row;
const statusLabel:Record<string,string>={draft:'Borrador',reserved:'Pendiente',picking:'En preparación',ready:'Preparado',dispatched:'Despachado',cancelled:'Cancelado'};
const fmt=(v:unknown)=>Number(v||0).toLocaleString('es-CL',{maximumFractionDigits:3});

export default function PickingCenter(){
 const [profile,setProfile]=useState<Row|null>(null);
 const [orders,setOrders]=useState<Row[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('active');
 const [selected,setSelected]=useState('');
 const [guide,setGuide]=useState<Guide|null>(null);
 const [staff,setStaff]=useState<Row[]>([]);
 const [canAssign,setCanAssign]=useState(false);
 const [issueOrder,setIssueOrder]=useState('');
 const [issueType,setIssueType]=useState('missing_product');
 const [issueDescription,setIssueDescription]=useState('');
 const [actionError,setActionError]=useState('');
 const [actionBusy,setActionBusy]=useState(false);

 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const session=await fetch('/api/auth/session',{cache:'no-store'});
   const sessionData=await session.json();
   if(!session.ok)throw new Error('La sesión WMS no está activa.');
   setProfile(sessionData.profile);
   const response=await fetch('/api/wms/orders',{cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'No se pudieron consultar los pedidos.');
   setOrders(Array.isArray(data)?data:[]);
   const pickingMeta=await fetch('/api/wms/picking',{cache:'no-store'});
   if(pickingMeta.ok){const meta=await pickingMeta.json();setStaff(Array.isArray(meta.staff)?meta.staff:[]);setCanAssign(meta.canAssign===true);}
  }catch(e){setError(e instanceof Error?e.message:'No se pudo cargar el centro de picking.');}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);

 const canStart=profile?.role==='admin_principal'||profile?.permissions?.['picking.prepare']===true;
 const canContinue=profile?.role==='admin_principal'||profile?.permissions?.['picking.confirm']===true;
  const canDispatch=profile?.role==='admin_principal'||profile?.permissions?.['dispatches.confirm']===true;
 const isSupervisor=profile?.role==='admin_principal'||profile?.role==='supervisor'||profile?.permissions?.['orders.view']===true;
 const stats=useMemo(()=>({
  pending:orders.filter(o=>o.status==='reserved').length,
  picking:orders.filter(o=>o.status==='picking').length,
  ready:orders.filter(o=>o.status==='ready').length,
  issues:orders.filter(o=>(o.wms_order_lines||[]).some((l:Row)=>(l.wms_order_picking_allocations||[]).some((a:Row)=>Number(a.picked_quantity)<Number(a.reserved_quantity)&&a.confirmed))).length,
 }),[orders]);
 const filtered=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase('es-CL');
  return orders.filter(o=>{
   const hay=[o.order_no,o.customer,o.destination,o.wms_warehouses?.code,o.wms_warehouses?.name,o.status].filter(Boolean).join(' ').toLocaleLowerCase('es-CL');
   const statusOk=filter==='active'?['reserved','picking','ready'].includes(o.status):filter==='all'?true:o.status===filter;
   return statusOk&&(!q||hay.includes(q));
  }).sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime());
 },[orders,query,filter]);

 return <main className="picking-center">
  <header className="picking-top">
   <div><span className="picking-eyebrow">WMS RANCHILLO · OPERACIÓN</span><h1>Centro de picking</h1><p>Preparación, control de pedidos y continuidad hacia despacho.</p></div>
   <div className="picking-top-actions"><span className="picking-role"><ShieldCheck size={15}/>{isSupervisor?'Vista de supervisión':'Vista de operario'}</span><button className="secondary-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Actualizar</button><Link className="secondary-button" href="/">Volver al WMS</Link></div>
  </header>
  {error&&<div className="picking-error" role="alert"><AlertTriangle size={17}/>{error}</div>}
  <section className="picking-kpis">
   <article><span><ClipboardList size={17}/> Pendientes</span><b>{stats.pending}</b><small>Reservados para preparar</small></article>
   <article><span><Activity size={17}/> En preparación</span><b>{stats.picking}</b><small>Pedidos con avance</small></article>
   <article><span><PackageCheck size={17}/> Preparados</span><b>{stats.ready}</b><small>Esperan despacho</small></article>
   <article><span><AlertTriangle size={17}/> Diferencias</span><b>{stats.issues}</b><small>Asignaciones confirmadas con faltante</small></article>
  </section>
  <section className="picking-list-panel">
   <div className="picking-list-heading"><div><h2>Pedidos de preparación</h2><p>{isSupervisor?'Seguimiento global de pedidos visibles según los permisos de supervisión.':'Pedidos disponibles para tu operación.'}</p></div><strong>{filtered.length} pedidos</strong></div>
   <div className="picking-filters">
    <label className="picking-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar pedido, cliente, destino o almacén…"/></label>
    <select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filtrar estado"><option value="active">Activos</option><option value="reserved">Pendientes</option><option value="picking">En preparación</option><option value="ready">Preparados</option><option value="dispatched">Despachados</option><option value="all">Todos</option></select>
   </div>
   {loading?<div className="picking-empty">Cargando pedidos y reservas…</div>:filtered.length===0?<div className="picking-empty"><ClipboardList size={28}/><b>No hay pedidos para este filtro</b><span>Los pedidos reservados aparecerán aquí cuando estén disponibles para picking.</span></div>:
    <div className="picking-order-list">{filtered.map(order=>{
     const lines=Array.isArray(order.wms_order_lines)?order.wms_order_lines:[];
     const allocations=lines.flatMap((line:Row)=>Array.isArray(line.wms_order_picking_allocations)?line.wms_order_picking_allocations:[]);
     const picked=allocations.reduce((n:number,a:Row)=>n+Number(a.picked_quantity||0),0);
     const reserved=allocations.reduce((n:number,a:Row)=>n+Number(a.reserved_quantity||0),0);
     const confirmed=allocations.filter((a:Row)=>a.confirmed).length;
     const canOpen=(order.status==='reserved'&&canStart)||(order.status==='picking'&&canContinue)||(order.status==='ready'&&canDispatch);
     return <article className="picking-order-card" key={order.id}>
      <div className="picking-order-main"><div className="picking-order-title"><b>{order.order_no}</b><span className={'picking-status status-'+order.status}>{statusLabel[order.status]||order.status}</span></div><h3>{order.customer||'Cliente sin nombre'}</h3><p>{order.wms_warehouses?.code||'—'} · {order.wms_warehouses?.name||'Almacén'} <span>→</span> {order.destination||'Destino no indicado'}</p><small>Creado: {order.created_at?new Date(order.created_at).toLocaleString('es-CL'):'—'}</small></div>
      <div className="picking-order-progress"><div className="picking-progress-label"><span>Avance recogido</span><b>{fmt(picked)} / {fmt(reserved)}</b></div><div className="picking-progress-track"><i style={{width:(reserved?Math.min(100,picked/reserved*100):0)+'%'}}/></div><small>{confirmed} de {allocations.length} asignaciones confirmadas · {lines.length} líneas</small></div>
      <div className="picking-order-action">{canAssign&&['reserved','picking'].includes(order.status)&&<label className="picking-assignee">Preparador<select value={order.assigned_picker_id||''} onChange={async e=>{const picker_id=e.target.value;if(!picker_id)return;setActionBusy(true);setActionError('');try{const r=await fetch('/api/wms/picking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'assign',order_id:order.id,picker_id})});const d=await r.json();if(!r.ok||d.ok===false)throw new Error(d.error||'No se pudo asignar');await load();}catch(err){setActionError(err instanceof Error?err.message:'Error de asignación');}finally{setActionBusy(false);}}} disabled={actionBusy}><option value="">Sin asignar</option>{staff.filter((u:Row)=>['picking','supervisor','admin'].includes(u.role)).map((u:Row)=><option key={u.id} value={u.id}>{u.display_name} · {u.username}</option>)}</select></label>}{canOpen?<button className="primary-button" onClick={()=>setSelected(order.id)}>{order.status==='ready'?'Revisar despacho':'Abrir preparación'}</button>:order.status==='dispatched'&&Array.isArray(order.wms_dispatch_guides)&&order.wms_dispatch_guides[0]?<button className="secondary-button" onClick={()=>setGuide(order.wms_dispatch_guides[0])}><Truck size={15}/> Ver guía</button>:<span className="picking-no-action">Sin permiso de operación</span>}</div>
     </article>;
    })}</div>}
  </section>
  {(profile?.role==='admin_principal'||profile?.permissions?.['picking.prepare']===true)&&<div className="picking-incident-form"><h3>Registrar incidencia de pedido</h3><div className="picking-filters"><select value={issueOrder} onChange={e=>setIssueOrder(e.target.value)}><option value="">Seleccionar pedido</option>{orders.filter(o=>['reserved','picking','ready'].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.order_no} · {o.customer}</option>)}</select><select value={issueType} onChange={e=>setIssueType(e.target.value)}><option value="missing_product">Producto faltante</option><option value="incomplete_pallet">Pallet incompleto</option><option value="damaged_product">Producto dañado</option><option value="wrong_lot">Lote incorrecto</option><option value="wrong_sscc">SSCC incorrecto</option><option value="wrong_location">Ubicación incorrecta</option><option value="reservation_stock_mismatch">Diferencia reserva-stock</option><option value="other">Otra</option></select><input value={issueDescription} onChange={e=>setIssueDescription(e.target.value)} placeholder="Describe la incidencia"/></div><button className="primary-button" disabled={!issueOrder||issueDescription.trim().length<3||actionBusy} onClick={async()=>{setActionBusy(true);setActionError('');try{const r=await fetch('/api/wms/picking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'report_incident',order_id:issueOrder,incident_type:issueType,description:issueDescription})});const d=await r.json();if(!r.ok||d.ok===false)throw new Error(d.error||'No se pudo registrar la incidencia');setIssueDescription('');setIssueOrder('');setActionError('Incidencia registrada correctamente.');}catch(err){setActionError(err instanceof Error?err.message:'Error al registrar incidencia');}finally{setActionBusy(false);}}}>Registrar incidencia</button></div>}
  {actionError&&<div className="picking-error" role="alert">{actionError}</div>}
  <footer className="picking-footnote">Las cantidades y estados se consultan desde PostgreSQL. El centro no modifica inventario al abrir un pedido.</footer>
  {selected&&<OrderPicking orderId={selected} onClose={()=>setSelected('')} onComplete={g=>{setSelected('');setGuide(g);void load();}}/>}
  {guide&&<DispatchGuide guide={guide} onClose={()=>setGuide(null)}/>}
 </main>;
}
