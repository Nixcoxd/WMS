'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, RefreshCw, Save, UserRound, LockKeyhole } from 'lucide-react';

type Permission = { key: string; label: string };
type Group = { title: string; permissions: Permission[] };
type WmsUser = { id:string; username:string; display_name:string; role:string; active:boolean; permissions:Record<string,boolean> };

const groups:Group[]=[
 {title:'INVENTARIO Y ARTÍCULOS',permissions:[{key:'inventory.view',label:'Ver inventario'},{key:'products.view',label:'Ver artículos'},{key:'products.create',label:'Crear artículos'},{key:'products.edit',label:'Modificar artículos'},{key:'products.adjust',label:'Ajustar existencias'},{key:'products.trace',label:'Consultar lotes y trazabilidad'},{key:'products.export',label:'Exportar inventario'}]},
 {title:'RECEPCIÓN',permissions:[{key:'receipts.view',label:'Ver recepciones'},{key:'receipts.create',label:'Crear recepciones'},{key:'receipts.confirm',label:'Confirmar recepción'},{key:'receipts.edit',label:'Modificar recepciones'},{key:'receipts.history',label:'Consultar historial'}]},
 {title:'PEDIDOS',permissions:[{key:'orders.view',label:'Ver pedidos'},{key:'orders.create',label:'Crear pedidos'},{key:'orders.edit',label:'Modificar pedidos'},{key:'orders.approve',label:'Aprobar pedidos'},{key:'orders.cancel',label:'Cancelar pedidos'},{key:'orders.status',label:'Consultar estado'}]},
 {title:'PICKING Y DESPACHO',permissions:[{key:'picking.view',label:'Ver tareas de picking'},{key:'picking.prepare',label:'Preparar pedidos'},{key:'picking.confirm',label:'Confirmar picking'},{key:'dispatches.create',label:'Generar despacho'},{key:'dispatches.confirm',label:'Confirmar despacho'},{key:'dispatches.guide',label:'Generar guía'},{key:'dispatches.history',label:'Consultar despachos'}]},
 {title:'MOVIMIENTOS',permissions:[{key:'movements.view',label:'Consultar movimientos'},{key:'movements.transfer',label:'Crear transferencias'},{key:'movements.confirm',label:'Confirmar transferencias'},{key:'movements.history',label:'Consultar historial'}]},
 {title:'CONTEO CÍCLICO',permissions:[{key:'counts.view',label:'Consultar conteos'},{key:'counts.create',label:'Crear conteos'},{key:'counts.record',label:'Registrar cantidades'},{key:'counts.post',label:'Confirmar diferencias'}]},
 {title:'INFORMES Y AUDITORÍA',permissions:[{key:'reports.view',label:'Consultar informes'},{key:'reports.export',label:'Exportar informes'},{key:'audit.view',label:'Consultar auditoría'}]},
 {title:'MAESTROS Y CONFIGURACIÓN',permissions:[{key:'locations.view',label:'Consultar almacenes y ubicaciones'},{key:'locations.create',label:'Crear ubicaciones'},{key:'locations.manage',label:'Administrar almacenes'},{key:'settings.manage',label:'Administrar parámetros'},{key:'logistic_units.view',label:'Consultar SSCC'},{key:'logistic_units.create',label:'Crear SSCC'}]}
];
const emptyForm={username:'',display_name:'',password:'',role:'inventario'};

export default function UserAdmin(){
 const [users,setUsers]=useState<WmsUser[]>([]);
 const [form,setForm]=useState(emptyForm);
 const [selected,setSelected]=useState<Record<string,boolean>>({});
 const [editing,setEditing]=useState<string|null>(null);
 const [editPermissions,setEditPermissions]=useState<Record<string,boolean>>({});
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const load=useCallback(async()=>{setLoading(true);setError('');try{const r=await fetch('/api/wms/users',{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudieron cargar los usuarios');setUsers(Array.isArray(d)?d:[]);}catch(e){setError(e instanceof Error?e.message:'Error al consultar usuarios');}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const toggle=(key:string,value:boolean,setter:(v:Record<string,boolean>)=>void,current:Record<string,boolean>)=>setter({...current,[key]:value});
 const create=async(e:React.FormEvent)=>{e.preventDefault();setSaving(true);setError('');setMessage('');try{const r=await fetch('/api/wms/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,permissions:selected})});const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudo crear el usuario');setMessage('Usuario creado y permisos guardados.');setForm(emptyForm);setSelected({});await load();}catch(e){setError(e instanceof Error?e.message:'No se pudo crear el usuario');}finally{setSaving(false);}};
 const savePermissions=async(user:WmsUser)=>{setSaving(true);setError('');setMessage('');try{const r=await fetch('/api/wms/users',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:user.id,permissions:editPermissions})});const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudieron guardar los permisos');setEditing(null);setMessage('Permisos actualizados.');await load();}catch(e){setError(e instanceof Error?e.message:'No se pudieron guardar los permisos');}finally{setSaving(false);}};
 const updateActive=async(user:WmsUser)=>{setSaving(true);setError('');try{const r=await fetch('/api/wms/users',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:user.id,active:!user.active})});const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudo actualizar la cuenta');await load();}catch(e){setError(e instanceof Error?e.message:'No se pudo actualizar la cuenta');}finally{setSaving(false);}};
 const permissionCards=(values:Record<string,boolean>,setter:(v:Record<string,boolean>)=>void)=><div className="permission-grid">{groups.map(group=><section className="permission-card" key={group.title}><h4>{group.title}</h4>{group.permissions.map(p=><label className="permission-option" key={p.key}><input type="checkbox" checked={values[p.key]===true} onChange={e=>toggle(p.key,e.target.checked,setter,values)}/><span>{p.label}</span></label>)}</section>)}</div>;
 return <div className="user-admin">
  <div className="user-admin-intro"><div className="user-admin-icon"><ShieldCheck size={22}/></div><div><b>Administración exclusiva de NBETANCUR</b><p>Crea trabajadores y marca en cuadros las funciones que podrán ejecutar. Los permisos se verifican también en el servidor y en PostgreSQL.</p></div></div>
  {error&&<div className="auth-error" role="alert">{error}</div>}{message&&<div className="success-message">{message}</div>}
  <section className="panel user-create-panel"><div className="panel-head"><div><span className="eyebrow">NUEVA CUENTA</span><h3><UserPlus size={17}/> Crear trabajador</h3></div><LockKeyhole size={18}/></div>
   <form onSubmit={create} className="user-create-form">
    <label>Nombre de usuario<input required minLength={3} maxLength={32} value={form.username} onChange={e=>setForm(v=>({...v,username:e.target.value.toUpperCase()}))} placeholder="Ej. JPEREZ"/></label>
    <label>Nombre del trabajador<input required maxLength={80} value={form.display_name} onChange={e=>setForm(v=>({...v,display_name:e.target.value}))} placeholder="Nombre completo"/></label>
    <label>Contraseña inicial<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={e=>setForm(v=>({...v,password:e.target.value}))} placeholder="Mínimo 12 caracteres"/></label>
    <label>Cargo / rol base<select value={form.role} onChange={e=>setForm(v=>({...v,role:e.target.value}))}><option value="recepcion">Recepción</option><option value="inventario">Inventario</option><option value="picking">Picking</option><option value="supervisor">Supervisor</option><option value="auditor">Auditor</option><option value="admin">Administrador operativo</option></select></label>
    <div className="permissions-heading"><b>Permisos individuales</b><span>Selecciona solo las tareas que autorizas.</span></div>
    {permissionCards(selected,setSelected)}
    <button className="auth-submit user-save" disabled={saving}>{saving?'Guardando…':'Crear usuario y guardar permisos'}</button>
   </form>
  </section>
  <section className="panel user-list-panel"><div className="panel-head"><div><span className="eyebrow">CUENTAS EXISTENTES</span><h3>Trabajadores del WMS</h3></div><button className="secondary-button" onClick={()=>void load()}><RefreshCw size={14}/> Actualizar</button></div>
   {loading?<div className="empty-state">Cargando usuarios…</div>:users.length===0?<div className="empty-state"><UserRound size={25}/><b>No hay trabajadores registrados</b><span>Las cuentas aparecerán aquí al crearlas.</span></div>:<div className="user-list">{users.filter(u=>u.username!=='NBETANCUR').map(user=><article className="user-row-card" key={user.id}><div className="user-row-head"><div className="avatar">{user.username.slice(0,2)}</div><div className="user-row-info"><b>{user.display_name}</b><span>{user.username} · {user.role}</span></div><span className={user.active?'user-state active':'user-state'}>{user.active?'ACTIVO':'INACTIVO'}</span></div><div className="user-row-actions"><button className="secondary-button" onClick={()=>{setEditing(editing===user.id?null:user.id);setEditPermissions(user.permissions||{});}}>Permisos</button><button className="secondary-button" onClick={()=>{setSelected(user.permissions||{});setMessage("Permisos de "+user.username+" copiados como plantilla para el próximo trabajador.");window.scrollTo({top:0,behavior:"smooth"});}}>Copiar permisos</button><button className="secondary-button" disabled={saving} onClick={()=>void updateActive(user)}>{user.active?'Desactivar':'Activar'}</button></div>
    {editing===user.id&&<div className="user-edit-permissions"><b>Permisos de {user.username}</b>{permissionCards(editPermissions,setEditPermissions)}<button className="primary-button" disabled={saving} onClick={()=>void savePermissions(user)}><Save size={14}/> Guardar cambios</button></div>}
   </article>)}</div>}
  </section>
 </div>;
}
