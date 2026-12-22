-- Complete two ERP SKUs omitted from the initial catalog seed.
-- 8032029 and 8132029 are distinct codes with distinct descriptions.
insert into public.wms_products (sku, description)
values
('8032029','ETI MANTECOSO ARTESANAL LAM. 400G HUILCO CHILE'),
('8132029','ETI MANTECOSO ARTESANAL LAM 400G HUILCO')
on conflict (sku) do nothing;

insert into public.wms_audit_logs (actor_id, action, entity, entity_id, before_data, after_data)
select p.id, 'product_catalog.erp_import_completion', 'product_catalog', 'ERP',
       null, jsonb_build_object('added_skus',jsonb_build_array('8032029','8132029'),'total_unique_skus',177)
from public.wms_profiles p
where p.username='NBETANCUR'
  and not exists (select 1 from public.wms_audit_logs a where a.action='product_catalog.erp_import_completion' and a.entity_id='ERP')
limit 1;
