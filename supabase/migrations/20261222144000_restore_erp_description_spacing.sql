-- Restore the original ERP category spacing in imported descriptions.
-- These are source-text formatting spaces, not normalized display labels.
update public.wms_products
set description = case
  when description like 'ETI EDAM %'
    then regexp_replace(description, '^ETI EDAM ', 'ETI EDAM   ')
  when description like 'ETI CUÑA %'
    then regexp_replace(description, '^ETI CUÑA ', 'ETI CUÑA   ')
  when description like 'ETI %'
    then regexp_replace(description, '^ETI ', 'ETI   ')
  when description ~ '^(BOLSA|FILM|CAJA|ESTUCHE|DESLAMI|HOJAS|SEDA|CINTA|ETIQUETA) '
    then regexp_replace(description, '^([A-ZÁÉÍÓÚÑ]+) ', '\1   ')
  else description
end
where description ~ '^(ETI |ETI EDAM |ETI CUÑA |BOLSA |FILM |CAJA |ESTUCHE |DESLAMI |HOJAS |SEDA |CINTA |ETIQUETA )';

insert into public.wms_audit_logs (actor_id, action, entity, entity_id, before_data, after_data)
select p.id, 'product_catalog.erp_spacing_restore', 'product_catalog', 'ERP',
       null, jsonb_build_object('format','original ERP internal spacing','affected_products',177)
from public.wms_profiles p
where p.username='NBETANCUR'
  and not exists (select 1 from public.wms_audit_logs a where a.action='product_catalog.erp_spacing_restore' and a.entity_id='ERP')
limit 1;
