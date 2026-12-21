import { NextRequest, NextResponse } from 'next/server';
export const runtime='nodejs';
const tables:Record<string,string>={
 inventory:'wms_inventory?select=*,wms_products(sku,description),wms_warehouses(code,name),wms_locations(code)&order=created_at.desc&limit=200',
 products:'wms_products?select=*&order=created_at.desc&limit=200',
 warehouses:'wms_warehouses?select=*&order=code.asc',
 locations:'wms_locations?select=*,wms_warehouses(code,name)&order=code.asc&limit=500',
 receipts:'wms_receipts?select=*,wms_warehouses(code,name)&order=created_at.desc&limit=100',
 movements:'wms_movements?select=*,wms_products(sku,description)&order=created_at.desc&limit=200',
 counts:'wms_cycle_counts?select=*,wms_warehouses(code,name)&order=created_at.desc&limit=100',
 orders:'wms_orders?select=*,wms_order_lines(*)&order=created_at.desc&limit=100',
 dispatches:'wms_dispatches?select=*&order=dispatched_at.desc&limit=100',
 logistic_units:'wms_logistic_units?select=*&order=created_at.desc&limit=200',
 users:'wms_profiles?select=id,username,display_name,role,active,created_at&order=username.asc',
 audit:'wms_audit_logs?select=*&order=created_at.desc&limit=200'
};
const readPermissions:Record<string,string[]>={inventory:['inventory.view'],products:['products.view','products.create','orders.create','receipts.create','picking.prepare'],warehouses:['locations.view','locations.create','orders.create','receipts.create'],locations:['locations.view','locations.create'],receipts:['receipts.view','receipts.create'],movements:['movements.view','movements.transfer'],counts:['counts.view','counts.create'],orders:['orders.view','orders.create'],dispatches:['dispatches.view','dispatches.confirm'],logistic_units:['logistic_units.view','logistic_units.create'],audit:['audit.view']};
const writePermissions:Record<string,string>={products:'products.create',locations:'locations.create',receipts:'receipts.create',movements:'movements.transfer',counts:'counts.create',orders:'orders.create',dispatches:'dispatches.confirm',logistic_units:'logistic_units.create'};
async function client(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=req.cookies.get('wms_access_token')?.value;
 if(!url||!key||!token) throw new Error('Sesión no válida');
 const headers={apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const profileRes=await fetch(new URL('/rest/v1/wms_profiles?select=username,display_name,role,active,permissions&id=eq.'+encodeURIComponent((await (await fetch(new URL('/auth/v1/user',url),{headers,cache:'no-store'})).json()).id),url),{headers,cache:'no-store'});
 const p=(await profileRes.json())[0];
 if(!profileRes.ok||!p?.active) throw new Error('Cuenta WMS inactiva');
 return {url,headers,profile:p};
}
export async function GET(req:NextRequest,ctx:{params:Promise<{resource:string}>}){
 try{
  const {resource}=await ctx.params; const c=await client(req);
  if(resource==='dashboard'){
   const names=['wms_inventory','wms_receipts','wms_orders','wms_logistic_units'];
   const counts=await Promise.all(names.map(async n=>{const r=await fetch(new URL('/rest/v1/'+n+'?select=id',c.url),{headers:{...c.headers,Prefer:'count=exact'},method:'HEAD',cache:'no-store'});return Number(r.headers.get('content-range')?.split('/')[1]||0)}));
   return NextResponse.json({profile:c.profile,kpis:{inventory:counts[0],receipts:counts[1],orders:counts[2],logisticUnits:counts[3]}});
  }
  const path=tables[resource]; if(!path) return NextResponse.json({error:'Módulo no disponible'},{status:404});
  const required=readPermissions[resource]||[];
  if(c.profile.role!=='admin_principal' && required.length && !required.some(k=>c.profile.permissions?.[k]===true)) return NextResponse.json({error:'No tienes permiso para consultar este módulo.'},{status:403});
  if(resource==='users' && c.profile.role!=='admin_principal') return NextResponse.json({error:'Solo NBETANCUR puede administrar usuarios.'},{status:403});
  const r=await fetch(new URL('/rest/v1/'+path,c.url),{headers:c.headers,cache:'no-store'});
  const data=await r.json(); return NextResponse.json(data,{status:r.status});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401})}
}
export async function POST(req:NextRequest,ctx:{params:Promise<{resource:string}>}){
 try{
  const {resource}=await ctx.params; const c=await client(req); const body=await req.json();
  const required=writePermissions[resource]; if(!required || (c.profile.role!=='admin_principal' && c.profile.permissions?.[required]!==true)) return NextResponse.json({error:'No tienes permiso para realizar esta operación.'},{status:403});
  const actions:Record<string,{fn:string,args:Record<string,unknown>}>={
   products:{fn:'wms_create_product',args:{s:body.sku,d:body.description,n:body.net_kg_per_unit??null,g:body.gross_kg_per_unit??null,u:body.units_per_package??null,c:body.package_code??null}},
   locations:{fn:'wms_create_location',args:{w:body.warehouse_id,c:body.code}},
   receipts:{fn:'wms_receive_goods',args:{r:body.receipt_no,w:body.warehouse_id,lines:body.lines,ref:body.reference??null}},
   movements:{fn:'wms_transfer_stock',args:{i:body.inventory_id,tw:body.to_warehouse_id,tl:body.to_location_id,q:body.quantity,idem:body.idempotency_key}},
   orders:{fn:'wms_reserve_stock_for_warehouse',args:{no:body.order_no,cust:body.customer,w:body.warehouse_id,notes:body.notes??null,lines:body.lines,idem:body.idempotency_key}},
   counts:{fn:'wms_create_cycle_count',args:{no:body.count_no,w:body.warehouse_id}},
   dispatches:{fn:'wms_dispatch_order',args:{oid:body.order_id,dno:body.dispatch_no,guide:body.guide_no}},
   logistic_units:{fn:'wms_create_logistic_unit',args:{code:body.sscc,scheme:'INTERNAL'}}
  };
  const action=actions[resource]; if(!action)return NextResponse.json({error:'Acción no implementada'},{status:400});
  const r=await fetch(new URL('/rest/v1/rpc/'+action.fn,c.url),{method:'POST',headers:c.headers,body:JSON.stringify(action.args),cache:'no-store'});
  const data=await r.json().catch(()=>null); return NextResponse.json({ok:r.ok,data,error:r.ok?undefined:(data?.message||'No se pudo completar la operación')},{status:r.status});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401})}
}