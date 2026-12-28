import { NextRequest, NextResponse } from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';

const tables:Record<string,string>={
 inventory:'wms_inventory?select=*,wms_products(sku,description),wms_warehouses(code,name),wms_locations(code,barcode_value),wms_logistic_units(sscc,sscc_scheme)&order=created_at.desc',
 products:'wms_products?select=*&order=created_at.desc',
 warehouses:'wms_warehouses?select=*&order=code.asc',
 locations:'wms_locations?select=*,wms_warehouses(code,name)&order=code.asc',
 receipts:'wms_receipts?select=*,wms_warehouses(code,name),wms_suppliers(rut,name),created_by,received_by,wms_receipt_items(id,expected_quantity,product_id,wms_products(sku,description),wms_receipt_pallets(id,sscc,expected_quantity,counted_quantity,status,location_id,wms_locations(code)))&order=created_at.desc&limit=100',
 suppliers:'wms_suppliers?select=id,rut,name,active&active=eq.true&order=name.asc&limit=500',
 movements:'wms_movements?select=movement_no,movement_type,quantity,lot,reference_type,reference_id,notes,created_at,wms_products(sku,description),from_warehouse:wms_warehouses!wms_movements_from_warehouse_id_fkey(code,name),from_location:wms_locations!wms_movements_from_location_id_fkey(code),to_warehouse:wms_warehouses!wms_movements_to_warehouse_id_fkey(code,name),to_location:wms_locations!wms_movements_to_location_id_fkey(code),performed_by,wms_inventory(wms_logistic_units(sscc))&order=created_at.desc&limit=500',
 counts:'wms_cycle_counts?select=*,wms_warehouses(code,name),created_by,counted_by&order=created_at.desc&limit=100',
 orders:'wms_orders?select=*,wms_warehouses(code,name),created_by,wms_order_lines(*,wms_products(sku,description),wms_order_picking_allocations(*,wms_inventory(lot,wms_locations(code),wms_logistic_units(sscc)))),wms_dispatch_guides(*)&order=created_at.desc&limit=100',
 dispatch_guides:'wms_dispatch_guides?select=*&order=created_at.desc&limit=200',
 dispatches:'wms_orders?select=*,wms_warehouses(code,name),wms_profiles!wms_orders_created_by_fkey(username,display_name),wms_order_lines(*,wms_products(sku,description)),wms_dispatch_guides(*)&order=created_at.desc&limit=200',
 logistic_units:'wms_logistic_units?select=*&order=created_at.desc&limit=200',
 users:'wms_profiles?select=id,username,display_name,role,active,permissions,created_at&order=username.asc',
 audit:'wms_audit_logs?select=id,action,entity,entity_id,before_data,after_data,created_at,actor_id&order=created_at.desc&limit=200'
};
const readPermissions:Record<string,string[]>={'inventory-export':['inventory.view'],inventory:['inventory.view','picking.view','picking.prepare','picking.confirm','movements.transfer'],products:['inventory.view','products.view','products.create','orders.create','receipts.create','picking.prepare'],warehouses:['locations.view','locations.create','orders.create','receipts.create','movements.transfer'],locations:['locations.view','locations.create','receipts.create','picking.prepare','picking.confirm','movements.transfer'],receipts:['receipts.view','receipts.create'],suppliers:['receipts.view','receipts.create'],movements:['movements.view','movements.transfer'],counts:['counts.view','counts.create'],orders:['orders.view','orders.create'],dispatches:['dispatches.view','dispatches.confirm'],dispatch_guides:['orders.view','orders.create','dispatches.view','dispatches.confirm'],logistic_units:['logistic_units.view','logistic_units.create'],audit:['audit.view']};
const writePermissions:Record<string,string>={products:'products.create',locations:'locations.create',receipts:'receipts.create',movements:'movements.transfer',counts:'counts.create',orders:'orders.create',dispatches:'dispatches.confirm',logistic_units:'logistic_units.create'};
const permissionKeys=new Set([
'inventory.view','products.view','products.create','products.edit','products.adjust','products.trace','products.export',
'receipts.view','receipts.create','receipts.confirm','receipts.edit','receipts.history',
'orders.view','orders.create','orders.edit','orders.approve','orders.cancel','orders.status',
'picking.view','picking.prepare','picking.confirm','dispatches.create','dispatches.confirm','dispatches.guide','dispatches.history',
'movements.view','movements.transfer','movements.confirm','movements.history',
'counts.view','counts.create','counts.record','counts.post','reports.view','reports.export','audit.view',
'locations.view','locations.create','locations.manage','settings.manage','logistic_units.view','logistic_units.create'
]);
const staffRoles=new Set(['recepcion','inventario','picking','supervisor','auditor','admin']);
function cleanPermissions(input:unknown){
 const result:Record<string,boolean>={};
 if(input&&typeof input==='object'&&!Array.isArray(input))for(const [key,value] of Object.entries(input))if(permissionKeys.has(key)&&value===true)result[key]=true;
 return result;
}
async function client(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=req.cookies.get('wms_access_token')?.value;
 if(!url||!key||!token)throw new Error('Sesión no válida');
 const headers={apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const authRes=await fetch(new URL('/auth/v1/user',url),{headers,cache:'no-store'});
 if(!authRes.ok)throw new Error('Sesión no válida');
 const authUser=await authRes.json() as {id?:string};
 if(!authUser.id)throw new Error('Sesión no válida');
 const profileRes=await fetch(new URL('/rest/v1/wms_profiles?select=username,display_name,role,active,permissions&id=eq.'+encodeURIComponent(authUser.id),url),{headers,cache:'no-store'});
 const rows=profileRes.ok?await profileRes.json():[];
 const profile=rows[0];
 if(!profile?.active)throw new Error('Cuenta WMS inactiva');
 return {url,headers,profile,userId:authUser.id};
}
function isMainAdmin(c:Awaited<ReturnType<typeof client>>){
 return c.profile.username==='NBETANCUR'&&c.profile.role==='admin_principal';
}
function adminHeaders(){
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key)throw new Error('Configuración administrativa pendiente: falta SUPABASE_SERVICE_ROLE_KEY.');
 return {apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'};
}
async function auditAdmin(url:string,headers:Record<string,string>,actor:string,action:string,entityId:string,before:unknown,after:unknown){
 const r=await fetch(new URL('/rest/v1/wms_audit_logs',url),{method:'POST',headers:{...headers,Prefer:'return=minimal'},body:JSON.stringify({actor_id:actor,action,entity:'user',entity_id:entityId,before_data:before,after_data:after}),cache:'no-store'});
 if(!r.ok)throw new Error('El cambio se guardó, pero no se pudo registrar su auditoría. Revisa el registro antes de repetir la operación.');
}
async function attachAuditEntities(url:string,headers:Record<string,string>,rows:Record<string,unknown>[]){
 const specs:Record<string,{table:string;select:string}> = {
  order:{table:'wms_orders',select:'id,order_no,customer,status,warehouse_id,wms_warehouses(code,name),wms_order_lines(quantity,lot,wms_products(sku,description))'},
  inventory:{table:'wms_inventory',select:'id,lot,total_units,reserved_units,warehouse_id,location_id,wms_products(sku,description),wms_warehouses(code,name),wms_locations(code),wms_logistic_units(sscc)'},
  product:{table:'wms_products',select:'id,sku,description'},
  receipt:{table:'wms_receipts',select:'id,receipt_no,warehouse_id,wms_warehouses(code,name),wms_receipt_items(expected_quantity,counted_quantity,wms_products(sku,description))'},
  location:{table:'wms_locations',select:'id,code,warehouse_id,wms_warehouses(code,name)'},
  dispatch_guide:{table:'wms_dispatch_guides',select:'id,guide_no,dispatch_no,order_id,wms_orders(order_no,customer,warehouse_id,wms_warehouses(code,name),wms_order_lines(quantity,lot,wms_products(sku,description)))'},
  logistic_unit:{table:'wms_logistic_units',select:'id,sscc,sscc_scheme'}
 };
 const groups=new Map<string,Set<string>>();
 for(const row of rows){
  const entity=typeof row.entity==='string'?row.entity:'';
  const id=typeof row.entity_id==='string'?row.entity_id:'';
  if(specs[entity]&&/^[0-9a-f-]{36}$/i.test(id)){
   if(!groups.has(entity))groups.set(entity,new Set());
   groups.get(entity)!.add(id);
  }
 }
 const resolved=new Map<string,Map<string,Record<string,unknown>>>();
 await Promise.all(Array.from(groups.entries()).map(async([entity,ids])=>{
  const spec=specs[entity];
  const query=Array.from(ids).map(id=>encodeURIComponent(id)).join(',');
  const response=await fetch(new URL('/rest/v1/'+spec.table+'?select='+spec.select+'&id=in.('+query+')',url),{headers,cache:'no-store'});
  if(!response.ok)return;
  const found=await response.json() as Record<string,unknown>[];
  const byId=new Map<string,Record<string,unknown>>();
  for(const item of found)byId.set(String(item.id),item);
  resolved.set(entity,byId);
 }));
 return rows.map(row=>{
  const entity=typeof row.entity==='string'?row.entity:'';
  const id=typeof row.entity_id==='string'?row.entity_id:'';
  const related=resolved.get(entity)?.get(id);
  return related?{...row,related_entity:related}:row;
 });
}

async function attachStaff(url:string,rows:Record<string,unknown>[],fields:string[]){
 const ids=Array.from(new Set(rows.flatMap(row=>fields.map(field=>row[field]).filter((value):value is string=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value)))));
 if(!ids.length)return rows;
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key)return rows;
 const privileged={apikey:key,Authorization:`Bearer ${key}`};
 const query=ids.map(id=>encodeURIComponent(id)).join(',');
 const response=await fetch(new URL('/rest/v1/wms_profiles?select=id,username,display_name&id=in.('+query+')',url),{headers:privileged,cache:'no-store'});
 if(!response.ok)return rows;
 const profiles=await response.json() as {id:string;username:string;display_name:string}[];
 const byId=new Map(profiles.map(profile=>[profile.id,profile]));
 return rows.map(row=>{const next={...row};for(const field of fields){const id=row[field];next[field+'_profile']=typeof id==='string'?byId.get(id)||null:null;}return next;});
}
export async function GET(req:NextRequest,ctx:{params:Promise<{resource:string}>}){
 try{
  const {resource}=await ctx.params;const c=await client(req);
  if(resource==='dashboard'){
   const names=['wms_inventory','wms_receipts','wms_orders','wms_logistic_units'];
   const counts=await Promise.all(names.map(async n=>{const r=await fetch(new URL('/rest/v1/'+n+'?select=id',c.url),{headers:{...c.headers,Prefer:'count=exact'},method:'HEAD',cache:'no-store'});return Number(r.headers.get('content-range')?.split('/')[1]||0)}));
   return NextResponse.json({profile:c.profile,kpis:{inventory:counts[0],receipts:counts[1],orders:counts[2],logisticUnits:counts[3]}});
  }
  const receiptId=resource==='receipts'?req.nextUrl.searchParams.get('id'):null;
  if(receiptId&&!/^[0-9a-f-]{36}$/i.test(receiptId))return NextResponse.json({error:'Identificador de recepción inválido.'},{status:400});
  const path=resource==='inventory-export'?'':resource==='receipts'&&receiptId?`wms_receipts?select=*,wms_warehouses(code,name),wms_suppliers(rut,name),wms_receipt_items(*,wms_products(sku,description),wms_receipt_pallets(*,wms_locations(code)))&id=eq.${encodeURIComponent(receiptId)}`:tables[resource];if(!path&&resource!=='inventory-export')return NextResponse.json({error:'Módulo no disponible'},{status:404});
  if(resource==='users'&&!isMainAdmin(c))return NextResponse.json({error:'Solo NBETANCUR puede administrar usuarios.'},{status:403});
  const required=readPermissions[resource]||[];
  if(!isMainAdmin(c)&&required.length&&!required.some(k=>c.profile.permissions?.[k]===true))return NextResponse.json({error:'No tienes permiso para consultar este módulo.'},{status:403});
  if(resource==='inventory-export'){
   const exportPath='wms_inventory?select=product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,reserved_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,info1,info2,package_count,package_code,wms_products(sku,description,net_kg_per_unit,gross_kg_per_unit,units_per_package,package_code,info1,info2),wms_warehouses(code,name),wms_locations(code),wms_logistic_units(sscc)&order=id.asc';
   const all:Record<string,unknown>[]=[];const pageSize=1000;let offset=0;
   while(true){
    const page=await fetch(new URL('/rest/v1/'+exportPath,c.url),{headers:{...c.headers,Range:`${offset}-${offset+pageSize-1}`,'Range-Unit':'items'},cache:'no-store'});
    if(!page.ok){const detail=await page.json().catch(()=>null);return NextResponse.json({error:detail?.message||'No se pudo leer el inventario para exportar.'},{status:page.status});}
    const batch=await page.json() as Record<string,unknown>[];
    all.push(...batch);
    if(batch.length<pageSize)break;
    offset+=pageSize;
   }
   return NextResponse.json(all,{headers:{'Cache-Control':'no-store'}});
  }
  let data:unknown;let responseStatus=200;
  if(['inventory','products','locations'].includes(resource)){
   const all:Record<string,unknown>[]=[];const pageSize=1000;
   for(let offset=0;;offset+=pageSize){
    const page=await fetch(new URL('/rest/v1/'+path+'&limit='+pageSize,c.url),{headers:{...c.headers,Range:`${offset}-${offset+pageSize-1}`,'Range-Unit':'items'},cache:'no-store'});
    if(!page.ok){const detail=await page.json().catch(()=>null);return NextResponse.json({error:detail?.message||'No se pudieron consultar todos los registros del WMS.'},{status:page.status});}
    const batch=await page.json() as Record<string,unknown>[];
    all.push(...batch);
    if(batch.length<pageSize)break;
   }
   data=all;
  }else{
   const response=await fetch(new URL('/rest/v1/'+path,c.url),{headers:c.headers,cache:'no-store'});
   responseStatus=response.status;data=await response.json();
  }
  if(responseStatus>=200&&responseStatus<300&&Array.isArray(data)){
   const staffFields:Record<string,string[]>={movements:['performed_by'],orders:['created_by'],dispatches:['created_by'],receipts:['created_by','received_by'],counts:['created_by','counted_by'],dispatch_guides:['created_by','dispatched_by'],audit:['actor_id'],logistic_units:['created_by']};
   const fields=staffFields[resource]||[];
   if(fields.length)data=await attachStaff(c.url,data as Record<string,unknown>[],fields);
   if(resource==='audit')data=await attachAuditEntities(c.url,c.headers,data as Record<string,unknown>[]);
  }
  return NextResponse.json(data,{status:responseStatus,headers:{'Cache-Control':'no-store'}});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401})}
}
export async function POST(req:NextRequest,ctx:{params:Promise<{resource:string}>}){
 try{
  const {resource}=await ctx.params;const c=await client(req);const body=await req.json();
  if(resource==='users'){
   if(!isMainAdmin(c))return NextResponse.json({error:'Solo NBETANCUR puede crear trabajadores.'},{status:403});
   const h=adminHeaders();
   const username=typeof body.username==='string'?body.username.trim().toUpperCase():'';
   const displayName=typeof body.display_name==='string'?body.display_name.trim().slice(0,80):'';
   const password=typeof body.password==='string'?body.password:'';
   const role=typeof body.role==='string'?body.role:'';
   if(!/^[A-Z0-9._-]{3,32}$/.test(username)||username==='NBETANCUR'||!displayName||!staffRoles.has(role)||password.length<12||password.length>128)
    return NextResponse.json({error:'Revisa usuario, nombre, cargo y contraseña (mínimo 12 caracteres).'}, {status:400});
   const permissions=cleanPermissions(body.permissions);
   const email=`${username.toLowerCase()}@wms.ranchillo.invalid`;
   const exists=await fetch(new URL('/rest/v1/wms_profiles?select=id&username=eq.'+encodeURIComponent(username),c.url),{headers:h,cache:'no-store'});
   if(!exists.ok)return NextResponse.json({error:'No se pudo verificar si el usuario ya existe.'},{status:503});
   if((await exists.json()).length)return NextResponse.json({error:'Ya existe un trabajador con ese usuario.'},{status:409});
   const created=await fetch(new URL('/auth/v1/admin/users',c.url),{method:'POST',headers:h,body:JSON.stringify({email,password,email_confirm:true,app_metadata:{wms_account:'ranchillo'},user_metadata:{display_name:displayName}}),cache:'no-store'});
   const authUser=await created.json().catch(()=>null) as {id?:string}|null;
   if(!created.ok||!authUser?.id)return NextResponse.json({error:'No se pudo crear la cuenta de acceso. Comprueba si el nombre ya está ocupado.'},{status:409});
   const inserted=await fetch(new URL('/rest/v1/wms_profiles',c.url),{method:'POST',headers:{...h,Prefer:'return=minimal'},body:JSON.stringify({id:authUser.id,username,display_name:displayName,role,active:true,permissions}),cache:'no-store'});
   if(!inserted.ok){
    await fetch(new URL('/auth/v1/admin/users/'+encodeURIComponent(authUser.id),c.url),{method:'DELETE',headers:h,cache:'no-store'}).catch(()=>undefined);
    return NextResponse.json({error:'No se pudo crear el perfil WMS; se revirtió la cuenta de autenticación.'},{status:500});
   }
   await auditAdmin(c.url,h,c.userId,'user.create',authUser.id,null,{username,display_name:displayName,role,active:true,permissions});
   return NextResponse.json({ok:true,id:authUser.id,username},{status:201});
  }
  if(resource==='orders'&&['start_picking','save_picking','confirm_dispatch'].includes(body.action)){
   const allowed=body.action==='start_picking'
    ?(c.profile.permissions?.['picking.prepare']===true||c.profile.permissions?.['dispatches.confirm']===true)
    :c.profile.permissions?.[body.action==='save_picking'?'picking.confirm':'dispatches.confirm']===true;
   if(!isMainAdmin(c)&&!allowed)return NextResponse.json({error:'No tienes permiso para esta etapa del picking o despacho.'},{status:403});
   const rpc=body.action==='start_picking'
    ?{fn:'wms_start_order_picking',args:{p_order_id:body.order_id}}
    :body.action==='save_picking'
     ?{fn:'wms_save_order_picking',args:{p_order_id:body.order_id,p_lines:body.lines}}
     :{fn:'wms_confirm_order_dispatch',args:{p_order_id:body.order_id,p_notes:body.notes??null}};
   const result=await fetch(new URL('/rest/v1/rpc/'+rpc.fn,c.url),{method:'POST',headers:c.headers,body:JSON.stringify(rpc.args),cache:'no-store'});
   const payload=await result.json().catch(()=>null);
   return NextResponse.json({ok:result.ok,data:payload,error:result.ok?undefined:(payload?.message||'No se pudo completar el picking o despacho')},{status:result.status});
  }
  if(resource==='orders'&&body.action==='cancel'){
   if(!c.profile.permissions?.['orders.cancel']&&!isMainAdmin(c))return NextResponse.json({error:'No tienes permiso para cancelar pedidos.'},{status:403});
   const result=await fetch(new URL('/rest/v1/rpc/wms_cancel_order',c.url),{method:'POST',headers:c.headers,body:JSON.stringify({oid:body.order_id}),cache:'no-store'});
   const payload=await result.json().catch(()=>null);
   return NextResponse.json({ok:result.ok,data:payload,error:result.ok?undefined:(payload?.message||'No se pudo cancelar el pedido')},{status:result.status});
  }
  const required=writePermissions[resource];
  if(!required||(!isMainAdmin(c)&&c.profile.permissions?.[required]!==true))return NextResponse.json({error:'No tienes permiso para realizar esta operación.'},{status:403});
  if(resource==='receipts'&&typeof body.action==='string'){
   const rpcMap:Record<string,{fn:string;args:Record<string,unknown>}>={
    create_order:{fn:'wms_create_receipt_order',args:{p_supplier_rut:body.supplier_rut,p_supplier_name:body.supplier_name,p_destination_company:body.destination_company,p_document_type:body.document_type,p_document_number:body.document_number,p_warehouse_id:body.warehouse_id,p_notes:body.notes??null}},
    save_plan:{fn:'wms_save_receipt_plan',args:{p_receipt_id:body.receipt_id,p_lines:body.lines}},
    confirm:{fn:'wms_confirm_receipt_order',args:{p_receipt_id:body.receipt_id,p_counts:body.counts}}
   };
   const operation=rpcMap[body.action];if(!operation)return NextResponse.json({error:'Acción de recepción no reconocida.'},{status:400});
   const result=await fetch(new URL('/rest/v1/rpc/'+operation.fn,c.url),{method:'POST',headers:c.headers,body:JSON.stringify(operation.args),cache:'no-store'});
   const payload=await result.json().catch(()=>null);
   return NextResponse.json({ok:result.ok,data:payload,error:result.ok?undefined:(payload?.message||'No se pudo completar la recepción')},{status:result.status});
  }
  const actions:Record<string,{fn:string,args:Record<string,unknown>}>={
   products:{fn:'wms_create_product',args:{s:body.sku,d:body.description,n:body.net_kg_per_unit??null,g:body.gross_kg_per_unit??null,u:body.units_per_package??null,c:body.package_code??null}},
   locations:{fn:'wms_create_location',args:{w:body.warehouse_id,c:body.code}},
   receipts:{fn:'wms_receive_goods',args:{r:body.receipt_no,w:body.warehouse_id,lines:body.lines,ref:body.reference??null}},
   movements:{fn:'wms_transfer_stock',args:{i:body.inventory_id,tw:body.to_warehouse_id,tl:body.to_location_id,q:body.quantity,idem:body.idempotency_key}},
   orders:{fn:'wms_create_order_with_reservations',args:{cust:body.customer,w:body.warehouse_id,notes:body.notes??null,lines:body.lines,idem:body.idempotency_key}},
   counts:{fn:'wms_create_cycle_count',args:{no:body.count_no,w:body.warehouse_id}},
   dispatches:{fn:'wms_dispatch_order',args:{oid:body.order_id,dno:body.dispatch_no,guide:body.guide_no}},
   logistic_units:{fn:'wms_create_logistic_unit',args:{code:body.sscc,scheme:'INTERNAL'}}
  };
  const action=actions[resource];if(!action)return NextResponse.json({error:'Acción no implementada'},{status:400});
  const r=await fetch(new URL('/rest/v1/rpc/'+action.fn,c.url),{method:'POST',headers:c.headers,body:JSON.stringify(action.args),cache:'no-store'});
  const data=await r.json().catch(()=>null);return NextResponse.json({ok:r.ok,data,error:r.ok?undefined:(data?.message||'No se pudo completar la operación')},{status:r.status});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401})}
}
export async function PATCH(req:NextRequest,ctx:{params:Promise<{resource:string}>}){
 try{
  const {resource}=await ctx.params;if(resource!=='users')return NextResponse.json({error:'Acción no disponible'},{status:404});
  const c=await client(req);if(!isMainAdmin(c))return NextResponse.json({error:'Solo NBETANCUR puede modificar trabajadores.'},{status:403});
  const body=await req.json();const id=typeof body.id==='string'?body.id:'';
  if(!id||id===c.userId)return NextResponse.json({error:'No puedes modificar tu propia cuenta administrativa.'},{status:400});
  const h=adminHeaders();
  const beforeRes=await fetch(new URL('/rest/v1/wms_profiles?select=id,username,display_name,role,active,permissions&id=eq.'+encodeURIComponent(id)+'&role=neq.admin_principal',c.url),{headers:h,cache:'no-store'});
  const beforeRows=beforeRes.ok?await beforeRes.json():[];
  const before=beforeRows[0];if(!before)return NextResponse.json({error:'Trabajador no encontrado o cuenta protegida.'},{status:404});
  const patch:Record<string,unknown>={};
  if(typeof body.active==='boolean')patch.active=body.active;
  if(body.permissions!==undefined)patch.permissions=cleanPermissions(body.permissions);
  if(!Object.keys(patch).length)return NextResponse.json({error:'No hay cambios para guardar.'},{status:400});
  const updated=await fetch(new URL('/rest/v1/wms_profiles?id=eq.'+encodeURIComponent(id)+'&role=neq.admin_principal',c.url),{method:'PATCH',headers:{...h,Prefer:'return=representation'},body:JSON.stringify(patch),cache:'no-store'});
  const rows=updated.ok?await updated.json():[];
  if(!updated.ok||!rows.length)return NextResponse.json({error:'No se pudieron guardar los cambios del trabajador.'},{status:updated.status||500});
  await auditAdmin(c.url,h,c.userId,body.active!==undefined?'user.status':'user.permissions',id,before,rows[0]);
  return NextResponse.json({ok:true,user:rows[0]});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:500})}
}
