begin;
alter table public.wms_receipt_pallets
  add column if not exists sscc_verified boolean not null default false;

create or replace function public.wms_confirm_receipt_order(p_receipt_id uuid,p_counts jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,private,auth as $function$
declare
 v_user uuid:=auth.uid();
 v_receipt public.wms_receipts%rowtype;
 v_pallet public.wms_receipt_pallets%rowtype;
 v_item public.wms_receipt_items%rowtype;
 v_product public.wms_products%rowtype;
 v_count numeric(18,3);
 v_sscc_verified boolean;
 v_lu_id uuid;
 v_inventory_id uuid;
 v_total_counted numeric(18,3):=0;
 v_pallet_count integer:=0;
 v_has_discrepancy boolean:=false;
 v_expected_item numeric(18,3);
 v_counted_item numeric(18,3);
begin
 if v_user is null then raise exception 'AUTH_REQUIRED';end if;
 if not(public.wms_has_permission('receipts.create') or public.wms_has_permission('receipts.confirm')) then
  raise exception 'PERMISO_CONFIRMACION_RECEPCION_INSUFICIENTE';
 end if;
 select * into v_receipt from public.wms_receipts where id=p_receipt_id for update;
 if not found or v_receipt.status<>'draft' then raise exception 'RECEPCION_NO_CONFIRMABLE';end if;
 if not exists(select 1 from public.wms_receipt_items where receipt_id=p_receipt_id) then raise exception 'RECEPCION_SIN_ARTICULOS';end if;
 if jsonb_typeof(p_counts)<>'array' then raise exception 'CONTEOS_INVALIDOS';end if;
 if jsonb_array_length(p_counts)<>(select count(*) from public.wms_receipt_pallets rp join public.wms_receipt_items ri on ri.id=rp.receipt_item_id where ri.receipt_id=p_receipt_id) then
  raise exception 'FALTAN_CONTEOS_DE_PALLETS';
 end if;

 for v_pallet in
  select rp.* from public.wms_receipt_pallets rp
  join public.wms_receipt_items ri on ri.id=rp.receipt_item_id
  where ri.receipt_id=p_receipt_id for update of rp
 loop
  select coalesce((x->>'sscc_verified')::boolean,false),nullif(x->>'counted_quantity','')::numeric
   into v_sscc_verified,v_count
  from jsonb_array_elements(p_counts) x where x->>'pallet_id'=v_pallet.id::text;
  if not found then raise exception 'CONTEO_PALLET_FALTANTE_O_INVALIDO';end if;
  if not v_sscc_verified then raise exception 'SSCC_NO_VERIFICADO';end if;
  if v_count is null or v_count<0 then raise exception 'CONTEO_PALLET_FALTANTE_O_INVALIDO';end if;
  if v_count>v_pallet.expected_quantity then raise exception 'PALLET_SUPERA_CANTIDAD_PLANIFICADA';end if;
  update public.wms_receipt_pallets
   set counted_quantity=v_count,sscc_verified=true,
       status=case when v_count=expected_quantity then 'verified' when v_count=0 then 'missing' else 'shortage' end
   where id=v_pallet.id;
 end loop;

 for v_item in select * from public.wms_receipt_items where receipt_id=p_receipt_id loop
  select coalesce(sum(expected_quantity),0),coalesce(sum(counted_quantity),0)
   into v_expected_item,v_counted_item
   from public.wms_receipt_pallets where receipt_item_id=v_item.id;
  if abs(v_expected_item-v_item.expected_quantity)>0.001 then raise exception 'PLAN_PALLETS_NO_CUADRA_CON_FACTURA';end if;
  if v_counted_item>v_item.expected_quantity then raise exception 'TOTAL_ARTICULO_SUPERA_FACTURA';end if;
  if v_counted_item<v_item.expected_quantity then v_has_discrepancy:=true;end if;
 end loop;

 for v_pallet in
  select rp.* from public.wms_receipt_pallets rp
  join public.wms_receipt_items ri on ri.id=rp.receipt_item_id
  where ri.receipt_id=p_receipt_id order by rp.created_at for update of rp
 loop
  v_pallet_count:=v_pallet_count+1;
  v_total_counted:=v_total_counted+v_pallet.counted_quantity;
  if v_pallet.counted_quantity>0 then
   select * into v_item from public.wms_receipt_items where id=v_pallet.receipt_item_id;
   select * into v_product from public.wms_products where id=v_item.product_id;
   insert into public.wms_logistic_units(sscc,sscc_scheme,status,created_by)
    values(v_pallet.sscc,'INTERNAL','open',v_user) returning id into v_lu_id;
   insert into public.wms_receipt_lines(
    receipt_id,product_id,location_id,logistic_unit_id,lot,quantity,net_kg,gross_kg,manufactured_on,expires_on
   ) values(
    p_receipt_id,v_item.product_id,v_pallet.location_id,v_lu_id,v_receipt.lot_code,
    v_pallet.counted_quantity,v_pallet.net_kg,v_pallet.gross_kg,v_item.manufactured_on,v_item.expires_on
   );
   insert into public.wms_inventory(
    product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,
    received_on,manufactured_on,expires_on,package_code
   ) values(
    v_item.product_id,v_receipt.warehouse_id,v_pallet.location_id,v_lu_id,v_receipt.lot_code,
    v_pallet.counted_quantity,v_pallet.net_kg,v_pallet.gross_kg,current_date,
    v_item.manufactured_on,v_item.expires_on,v_product.package_code
   ) returning id into v_inventory_id;
   insert into public.wms_movements(
    movement_type,inventory_id,product_id,lot,to_warehouse_id,to_location_id,
    quantity,reference_type,reference_id,performed_by
   ) values(
    'receipt',v_inventory_id,v_item.product_id,v_receipt.lot_code,
    v_receipt.warehouse_id,v_pallet.location_id,v_pallet.counted_quantity,
    'receipt',p_receipt_id,v_user
   );
   update public.wms_receipt_pallets set logistic_unit_id=v_lu_id where id=v_pallet.id;
  end if;
 end loop;

 update public.wms_receipts
  set status='received',received_by=v_user,received_at=now(),
      counted_quantity=v_total_counted,has_discrepancy=v_has_discrepancy
  where id=p_receipt_id;
 insert into public.wms_audit_logs(actor_id,action,entity,entity_id,before_data,after_data)
 values(v_user,'receipt.confirmed','receipt',p_receipt_id::text,jsonb_build_object('status','draft'),
  jsonb_build_object('receipt_no',v_receipt.receipt_no,'lot_code',v_receipt.lot_code,
   'expected_quantity',v_receipt.expected_quantity,'counted_quantity',v_total_counted,
   'has_discrepancy',v_has_discrepancy,'pallet_count',v_pallet_count,'all_sscc_verified',true));
 return jsonb_build_object('receipt_id',p_receipt_id,'receipt_no',v_receipt.receipt_no,
  'lot_code',v_receipt.lot_code,'expected_quantity',v_receipt.expected_quantity,
  'counted_quantity',v_total_counted,'shortage_quantity',greatest(0,v_receipt.expected_quantity-v_total_counted),
  'has_discrepancy',v_has_discrepancy,'pallet_count',v_pallet_count,'status','received');
end;$function$;

revoke all on function public.wms_confirm_receipt_order(uuid,jsonb) from public,anon;
grant execute on function public.wms_confirm_receipt_order(uuid,jsonb) to authenticated;
commit;