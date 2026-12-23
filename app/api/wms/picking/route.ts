import {NextRequest,NextResponse} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function session(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=req.cookies.get('wms_access_token')?.value;
 if(!url||!key||!token)throw new Error('Sesión no válida');
 const headers={apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const auth=await fetch(new URL('/auth/v1/user',url),{headers,cache:'no-store'});
 const user=auth.ok?await auth.json():null;if(!user?.id)throw new Error('Sesión no válida');
 const p=await fetch(new URL('/rest/v1/wms_profiles?select=id,username,role,active,permissions&id=eq.'+encodeURIComponent(user.id),url),{headers,cache:'no-store'});
 const rows=p.ok?await p.json():[];const profile=rows[0];if(!profile?.active)throw new Error('Cuenta WMS inactiva');
 return {url,headers,userId:user.id,profile,admin:profile.username==='NBETANCUR'&&profile.role==='admin_principal'};
}
async function rpc(c:Awaited<ReturnType<typeof session>>,fn:string,args:Record<string,unknown>){
 const r=await fetch(new URL('/rest/v1/rpc/'+fn,c.url),{method:'POST',headers:c.headers,body:JSON.stringify(args),cache:'no-store'});
 const data=await r.json().catch(()=>null);return NextResponse.json({ok:r.ok,data,error:r.ok?undefined:(data?.message||'Operación no completada')},{status:r.status});
}
export async function GET(req:NextRequest){
 try{
  const c=await session(req);
  if(!c.admin&&!['picking.assign','picking.prepare','picking.confirm','orders.view'].some(k=>c.profile.permissions?.[k]===true))return NextResponse.json({error:'Sin permiso para consultar el centro.'},{status:403});
  const staff=await fetch(new URL('/rest/v1/wms_profiles?select=id,username,display_name,role&active=eq.true&order=display_name.asc',c.url),{headers:c.headers,cache:'no-store'});
  const incidents=await fetch(new URL('/rest/v1/wms_picking_incidents?select=*,wms_orders(order_no,customer)&order=created_at.desc&limit=100',c.url),{headers:c.headers,cache:'no-store'});
  const [staffRows,incidentRows]=await Promise.all([staff.json().catch(()=>[]),incidents.json().catch(()=>[])]);
  return NextResponse.json({staff:staff.ok?staffRows:[],incidents:incidents.ok?incidentRows:[],canAssign:c.admin||c.profile.permissions?.['picking.assign']===true});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401});}
}
export async function POST(req:NextRequest){
 try{
  const c=await session(req);const body=await req.json();
  const admin=c.admin,permissions=c.profile.permissions||{};
  if(body.action==='assign'){
   if(!admin&&permissions['picking.assign']!==true)return NextResponse.json({error:'Sin permiso para asignar preparadores.'},{status:403});
   return await rpc(c,'wms_assign_order_picker',{p_order_id:body.order_id,p_picker_id:body.picker_id});
  }
  if(body.action==='report_incident'){
   if(!admin&&permissions['picking.prepare']!==true)return NextResponse.json({error:'Sin permiso para registrar incidencias.'},{status:403});
   return await rpc(c,'wms_report_picking_incident',{p_order_id:body.order_id,p_order_line_id:body.order_line_id||null,p_allocation_id:body.allocation_id||null,p_type:body.incident_type,p_description:body.description});
  }
  if(body.action==='resolve_incident'){
   if(!admin&&permissions['picking.assign']!==true)return NextResponse.json({error:'Solo supervisión puede resolver incidencias.'},{status:403});
   return await rpc(c,'wms_resolve_picking_incident',{p_incident_id:body.incident_id,p_resolution:body.resolution,p_status:body.status||'resolved'});
  }
  return NextResponse.json({error:'Acción no reconocida.'},{status:400});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401});}
}