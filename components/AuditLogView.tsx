'use client';

import { useMemo, useState } from 'react';
import {
  Activity, Boxes, ClipboardList, Clock3, Download, Eye, FileText,
  RefreshCw, Search, ShieldCheck, UserRound, X
} from 'lucide-react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AuditRow = Record<string, any>;
type AuditView = {
  row: AuditRow;
  title: string;
  category: string;
  categoryLabel: string;
  entityLabel: string;
  objectLabel: string;
  description: string;
  actor: string;
  warehouse: string;
  quantity: string;
  result: string;
  date: Date | null;
  dateLabel: string;
  technicalAction: string;
  technicalEntity: string;
  entityId: string;
};

const ACTIONS: Record<string, { title: string; category: string; description: string }> = {
  'dispatch.confirm': { title: 'Despacho confirmado', category: 'dispatch', description: 'Se confirmó el despacho del pedido.' },
  'dispatch.confirmed': { title: 'Despacho confirmado', category: 'dispatch', description: 'Se confirmó el despacho del pedido.' },
  'order.dispatch': { title: 'Pedido despachado', category: 'dispatch', description: 'El pedido quedó registrado como despachado.' },
  'wms_confirm_order_dispatch': { title: 'Despacho confirmado', category: 'dispatch', description: 'Se confirmó el despacho del pedido.' },
  'order.create': { title: 'Pedido creado', category: 'order', description: 'Se creó un nuevo pedido.' },
  'order.cancel': { title: 'Pedido cancelado', category: 'order', description: 'Se canceló el pedido y se registró la operación.' },
  'inventory.create': { title: 'Producto registrado', category: 'inventory', description: 'Se registró un producto en el inventario.' },
  'inventory.update': { title: 'Inventario actualizado', category: 'inventory', description: 'Se actualizaron datos del inventario.' },
  'stock.move': { title: 'Movimiento de inventario', category: 'movement', description: 'Se registró un movimiento de existencias.' },
  'movement.create': { title: 'Movimiento registrado', category: 'movement', description: 'Se registró un movimiento de inventario.' },
  'receiving.confirm': { title: 'Recepción confirmada', category: 'receipt', description: 'Se confirmó el ingreso de mercancía.' },
  'receipt.confirm': { title: 'Recepción confirmada', category: 'receipt', description: 'Se confirmó el ingreso de mercancía.' },
  'reservation.create': { title: 'Reserva creada', category: 'reservation', description: 'Se reservaron unidades para un pedido.' },
  'reservation.cancel': { title: 'Reserva cancelada', category: 'reservation', description: 'Se liberó una reserva de inventario.' },
  'cycle_count.complete': { title: 'Conteo finalizado', category: 'count', description: 'Se finalizó un conteo de inventario.' },
  'user.create': { title: 'Usuario creado', category: 'user', description: 'Se creó una cuenta de usuario.' },
  'user.status': { title: 'Estado de usuario actualizado', category: 'user', description: 'Se actualizó el estado de una cuenta.' },
  'user.permissions': { title: 'Permisos actualizados', category: 'user', description: 'Se modificaron los permisos de un usuario.' }
};

const CATEGORY_LABELS: Record<string, string> = {
  dispatch: 'Despacho', order: 'Pedido', inventory: 'Inventario',
  movement: 'Movimiento', receipt: 'Recepción', reservation: 'Reserva',
  count: 'Conteo', user: 'Usuarios', other: 'Otras operaciones'
};

const ENTITY_LABELS: Record<string, string> = {
  order: 'Pedido', orders: 'Pedido', inventory: 'Inventario',
  product: 'Producto', products: 'Producto', receipt: 'Recepción',
  movement: 'Movimiento', user: 'Usuario', pallet: 'Pallet',
  logistic_unit: 'Unidad logística', dispatch_guide: 'Guía de despacho', warehouse: 'Bodega',
  location: 'Ubicación', cycle_count: 'Conteo de inventario'
};

const DATE_FORMAT = new Intl.DateTimeFormat('es-CL', {
  day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false
});

function asObject(value: unknown): AuditRow {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as AuditRow : {};
}

function deepValue(source: unknown, keys: string[], depth = 0): unknown {
  if (!source || typeof source !== 'object' || depth > 3) return undefined;
  const record = source as AuditRow;
  for (const key of keys) {
    const found = Object.keys(record).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
    if (found && record[found] !== null && record[found] !== undefined && record[found] !== '') {
      const value = record[found];
      if (typeof value !== 'object') return value;
      if (Array.isArray(value) && value.length === 1 && typeof value[0] !== 'object') return value[0];
    }
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') {
      const nested = deepValue(value, keys, depth + 1);
      if (nested !== undefined && nested !== null && nested !== '') return nested;
    }
  }
  return undefined;
}

function textValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'object') {
    const item = value as AuditRow;
    return String(item.display_name || item.username || item.name || item.code || item.sku || '');
  }
  return String(value);
}

function buildView(row: AuditRow): AuditView {
  const action = String(row.action || '');
  const normalized = action.toLowerCase();
  const entity = String(row.entity || '').toLowerCase();
  let mapped = ACTIONS[normalized];
  if (!mapped && normalized === 'create' && entity === 'product') mapped = { title: 'Producto registrado', category: 'inventory', description: 'Se registró un artículo en el catálogo.' };
  if (!mapped && normalized === 'create' && entity === 'location') mapped = { title: 'Ubicación registrada', category: 'inventory', description: 'Se creó una ubicación de almacenamiento.' };
  if (!mapped && normalized === 'create' && entity === 'dispatch_guide') mapped = { title: 'Guía de despacho generada', category: 'dispatch', description: 'Se generó una guía para el despacho.' };
  if (!mapped && normalized === 'create' && entity === 'logistic_unit') mapped = { title: 'Unidad logística creada', category: 'inventory', description: 'Se registró una unidad logística o pallet.' };
  if (!mapped && normalized === 'receive' && entity === 'receipt') mapped = { title: 'Recepción registrada', category: 'receipt', description: 'Se registró el ingreso de mercancía.' };
  if (!mapped && normalized === 'transfer' && entity === 'inventory') mapped = { title: 'Traslado de inventario', category: 'movement', description: 'Se trasladaron existencias entre posiciones.' };
  if (!mapped && normalized === 'reserve' && entity === 'order') mapped = { title: 'Pedido creado y stock reservado', category: 'reservation', description: 'Se creó un pedido y se reservaron sus unidades.' };
  if (!mapped && normalized === 'post' && entity === 'cycle_count') mapped = { title: 'Conteo de inventario finalizado', category: 'count', description: 'Se cerró y registró el resultado del conteo.' };
  if (!mapped && normalized === 'dispatch' && entity === 'order') mapped = { title: 'Despacho registrado', category: 'dispatch', description: 'Se registró la salida del pedido.' };
  if (!mapped && normalized === 'picking.start') mapped = { title: 'Preparación de pedido iniciada', category: 'order', description: 'Un trabajador inició la preparación del pedido.' };
  if (!mapped && normalized === 'picking.save') mapped = { title: 'Preparación de pedido actualizada', category: 'order', description: 'Se guardó el avance de preparación y las cantidades recogidas.' };
  if (!mapped) {
    if (normalized.includes('dispatch')) mapped = { title: 'Operación de despacho', category: 'dispatch', description: 'Se registró una operación relacionada con un despacho.' };
    else if (normalized.includes('receipt') || normalized.includes('receiv')) mapped = { title: 'Operación de recepción', category: 'receipt', description: 'Se registró una operación de recepción.' };
    else if (normalized.includes('reserv')) mapped = { title: 'Operación de reserva', category: 'reservation', description: 'Se registró un cambio en una reserva.' };
    else if (normalized.includes('movement') || normalized.includes('transfer') || normalized.includes('stock')) mapped = { title: 'Movimiento de inventario', category: 'movement', description: 'Se registró un movimiento de existencias.' };
    else if (normalized.includes('count')) mapped = { title: 'Conteo de inventario', category: 'count', description: 'Se registró una operación de conteo.' };
    else if (normalized.includes('order')) mapped = { title: 'Operación de pedido', category: 'order', description: 'Se registró un cambio en un pedido.' };
    else if (normalized.includes('user')) mapped = { title: 'Administración de usuario', category: 'user', description: 'Se registró un cambio en una cuenta de usuario.' };
    else mapped = { title: 'Operación registrada', category: 'other', description: 'Se registró una actividad en el sistema.' };
  }

  const before = asObject(row.before_data);
  const after = asObject(row.after_data);
  const related = asObject(row.related_entity);
  const sources = [after, before, related, row];
  const get = (keys: string[]) => {
    for (const source of sources) {
      const found = deepValue(source, keys);
      if (found !== undefined && found !== null && found !== '') return found;
    }
    return undefined;
  };

  const orderNo = textValue(get(['order_no', 'order_number', 'pedido', 'numero_pedido']));
  const sku = textValue(get(['sku', 'product_sku', 'item_sku']));
  const product = textValue(get(['product_name', 'description', 'product_description', 'article']));
  const lot = textValue(get(['lot', 'lot_no', 'batch']));
  const guideNo = textValue(get(['guide_no', 'dispatch_no']));
  const receiptNo = textValue(get(['receipt_no']));
  const actorProfile = asObject(row.actor_id_profile || row.actor_profile || row.actor);
  const actor = textValue(actorProfile.display_name || actorProfile.username || get(['actor_name', 'username', 'performed_by_name'])) || 'Usuario no identificado';
  const relatedWarehouse = asObject(get(['wms_warehouses', 'warehouse']));
  const relatedLocation = asObject(get(['wms_locations', 'location']));
  const warehouseCode = textValue(relatedWarehouse.code || relatedWarehouse.name || get(['warehouse_code', 'warehouse_name', 'from_warehouse', 'to_warehouse']));
  const locationCode = textValue(relatedLocation.code || get(['location_code', 'location_name', 'from_location', 'to_location']));
  const warehouse = [warehouseCode, locationCode].filter(Boolean).join(' · ') || 'No disponible';
  const quantityValue = get(['quantity', 'total_units', 'units', 'counted_quantity', 'dispatched_quantity', 'delivered_quantity', 'picked_quantity']);
  const quantity = quantityValue === undefined ? 'No disponible' : Number.isFinite(Number(quantityValue)) ? Number(quantityValue).toLocaleString('es-CL') : textValue(quantityValue);
  const resultValue = textValue(get(['result', 'status', 'outcome']));
  const success = get(['success', 'ok']);
  const result = /fail|error|reject/i.test(resultValue) || success === false
    ? 'Con incidencia'
    : /complete|confirm|success|dispatch|done/i.test(resultValue) || success === true
      ? 'Completada' : 'Registrada';
  const rawDate = row.created_at ? new Date(row.created_at) : null;
  const date = rawDate && !Number.isNaN(rawDate.getTime()) ? rawDate : null;
  const dateLabel = date ? DATE_FORMAT.format(date).replace('.', '') : 'Fecha no disponible';
  const entityLabel = ENTITY_LABELS[entity] || (entity ? entity.replaceAll('_', ' ') : 'Registro');
  const objectLabel = orderNo ? 'Pedido ' + orderNo : (mapped.category === 'dispatch' && guideNo) ? 'Pedido · Guía ' + guideNo : receiptNo ? 'Recepción ' + receiptNo : sku ? sku + (product ? ' · ' + product : '') : entityLabel;
  let description = mapped.description;
  if (orderNo && mapped.category === 'dispatch') description = 'Se confirmó el despacho del pedido ' + orderNo + '.';
  else if (orderNo && mapped.category === 'order') description = mapped.description + ' N.º ' + orderNo + '.';
  else if (sku && product) description = mapped.description + ' Artículo: ' + product + ' (SKU ' + sku + ').';
  if (lot) description += ' Lote ' + lot + '.';

  return {
    row, title: mapped.title, category: mapped.category,
    categoryLabel: CATEGORY_LABELS[mapped.category] || CATEGORY_LABELS.other,
    entityLabel, objectLabel, description, actor, warehouse, quantity, result,
    date, dateLabel, technicalAction: action || 'No disponible',
    technicalEntity: entity || 'No disponible',
    entityId: textValue(row.entity_id) || 'No disponible'
  };
}

function csvCell(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"';
}

export default function AuditLogView({
  rows, loading, error, onRefresh
}: {
  rows: AuditRow[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [actor, setActor] = useState('all');
  const [warehouse, setWarehouse] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<AuditView | null>(null);

  const views = useMemo(() => rows.map(buildView), [rows]);
  const actors = useMemo(() => Array.from(new Set(views.map((item) => item.actor).filter((item) => item !== 'Usuario no identificado'))).sort(), [views]);
  const warehouses = useMemo(() => Array.from(new Set(views.map((item) => item.warehouse).filter((item) => item !== 'No disponible'))).sort(), [views]);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('es-CL');
    return views.filter((item) => {
      const searchable = [
        item.title, item.description, item.actor, item.warehouse,
        item.entityLabel, item.objectLabel, item.entityId, item.technicalAction, item.technicalEntity,
        JSON.stringify(item.row.before_data || {}), JSON.stringify(item.row.after_data || {}), JSON.stringify(item.row.related_entity || {})
      ].join(' ').toLocaleLowerCase('es-CL');
      const day = item.date ? item.date.toISOString().slice(0, 10) : '';
      return (!query || searchable.includes(query))
        && (category === 'all' || item.category === category)
        && (actor === 'all' || item.actor === actor)
        && (warehouse === 'all' || item.warehouse === warehouse)
        && (!from || (day && day >= from))
        && (!to || (day && day <= to));
    });
  }, [views, search, category, actor, warehouse, from, to]);

  const today = new Date().toLocaleDateString('en-CA');
  const metrics = useMemo(() => ({
    total: rows.length,
    receipts: views.filter((item) => item.category === 'receipt').length,
    movements: views.filter((item) => item.category === 'movement').length,
    dispatches: views.filter((item) => item.category === 'dispatch').length,
    today: views.filter((item) => item.date?.toLocaleDateString('en-CA') === today).length
  }), [rows, views, today]);

  const clearFilters = () => {
    setSearch(''); setCategory('all'); setActor('all'); setWarehouse('all'); setFrom(''); setTo('');
  };

  const exportCsv = () => {
    const header = ['Fecha y hora', 'Operación', 'Descripción', 'Producto o pedido', 'Responsable', 'Bodega / ubicación', 'Cantidad', 'Resultado'];
    const lines = filtered.map((item) => [
      item.dateLabel, item.title, item.description,
      item.objectLabel,
      item.actor, item.warehouse, item.quantity, item.result
    ]);
    const csv = '\uFEFF' + [header, ...lines].map((line) => line.map((value) => csvCell(String(value))).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'wms-ranchillo-auditoria-' + new Date().toLocaleDateString('en-CA') + '.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const categoryOptions = ['receipt', 'movement', 'dispatch', 'order', 'inventory', 'reservation', 'count', 'user', 'other'];

  return (
    <section className="audit-module" aria-label="Informes y auditoría">
      <div className="audit-intro">
        <div>
          <span className="audit-kicker"><ShieldCheck size={14} /> REGISTRO DE ACTIVIDAD</span>
          <h2>Historial de operaciones</h2>
          <p>Revisa qué ocurrió en la bodega, quién realizó cada acción y cuándo quedó registrada.</p>
        </div>
        <div className="audit-live"><span /> {rows.length.toLocaleString('es-CL')} registros cargados</div>
      </div>

      <div className="audit-metrics">
        <article><span>Total de operaciones</span><strong>{metrics.total.toLocaleString('es-CL')}</strong><small>Registros disponibles</small></article>
        <article><span>Recepciones</span><strong>{metrics.receipts.toLocaleString('es-CL')}</strong><small>Ingresos registrados</small></article>
        <article><span>Movimientos</span><strong>{metrics.movements.toLocaleString('es-CL')}</strong><small>Movimientos de stock</small></article>
        <article><span>Despachos</span><strong>{metrics.dispatches.toLocaleString('es-CL')}</strong><small>Salidas confirmadas</small></article>
        <article><span>Operaciones de hoy</span><strong>{metrics.today.toLocaleString('es-CL')}</strong><small>Según fecha local</small></article>
      </div>

      <div className="audit-toolbar">
        <div className="audit-toolbar-copy">
          <b>Actividad registrada</b>
          <span>{filtered.length.toLocaleString('es-CL')} de {rows.length.toLocaleString('es-CL')} operaciones visibles</span>
        </div>
        <div className="audit-toolbar-actions">
          <button type="button" className="secondary-button" onClick={onRefresh} disabled={loading}><RefreshCw size={15} /> Actualizar</button>
          <button type="button" className="secondary-button" onClick={exportCsv} disabled={!filtered.length}><Download size={15} /> Exportar CSV</button>
        </div>
      </div>

      <div className="audit-filters">
        <label className="audit-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar producto, SKU, pedido, usuario o código…" aria-label="Buscar operaciones" /></label>
        <label><span>Tipo de operación</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Todas las operaciones</option>{categoryOptions.map((item) => <option key={item} value={item}>{CATEGORY_LABELS[item] || 'Otras operaciones'}</option>)}</select></label>
        <label><span>Responsable</span><select value={actor} onChange={(event) => setActor(event.target.value)}><option value="all">Todos los usuarios</option>{actors.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label><span>Bodega / ubicación</span><select value={warehouse} onChange={(event) => setWarehouse(event.target.value)}><option value="all">Todas las ubicaciones</option>{warehouses.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label><span>Desde</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label><span>Hasta</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <button type="button" className="audit-clear" onClick={clearFilters}>Limpiar filtros</button>
      </div>

      {error && <div className="auth-error" role="alert">{error}</div>}
      <section className="audit-records" aria-label="Historial de operaciones">
        {loading ? <div className="empty-state">Cargando historial de operaciones…</div> : filtered.length === 0 ? (
          <div className="empty-state"><ClipboardList size={28} /><b>{rows.length ? 'No hay coincidencias' : 'Todavía no hay operaciones registradas'}</b><span>{rows.length ? 'Cambia la búsqueda o limpia los filtros.' : 'Las operaciones aparecerán aquí cuando se registren en el sistema.'}</span></div>
        ) : (
          <>
            <div className="audit-table-wrap">
              <table className="audit-table">
                <thead><tr><th>Fecha y hora</th><th>Operación</th><th>Descripción</th><th>Producto / pedido</th><th>Responsable</th><th>Bodega / ubicación</th><th>Cantidad</th><th>Resultado</th><th>Detalles</th></tr></thead>
                <tbody>{filtered.map((item, index) => (
                  <tr key={String(item.row.id || index)}>
                    <td><span className="audit-date">{item.dateLabel}</span></td>
                    <td><span className={'audit-operation audit-' + item.category}>{item.title}</span></td>
                    <td className="audit-description">{item.description}</td>
                    <td>{item.objectLabel}<small className="audit-secondary-value">{item.entityId !== 'No disponible' ? 'Referencia registrada' : 'Sin referencia adicional'}</small></td>
                    <td><span className="audit-person"><UserRound size={14} /> {item.actor}</span></td>
                    <td>{item.warehouse}</td>
                    <td>{item.quantity}</td>
                    <td><span className="audit-result">{item.result}</span></td>
                    <td><button type="button" className="audit-detail-button" onClick={() => setSelected(item)} aria-label={'Ver detalles de ' + item.title}><Eye size={16} /> Ver</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="audit-mobile-list">{filtered.map((item, index) => (
              <article className="audit-mobile-card" key={String(item.row.id || index)}>
                <div className="audit-mobile-top"><span className={'audit-operation audit-' + item.category}>{item.title}</span><span className="audit-result">{item.result}</span></div>
                <p>{item.description}</p>
                <div className="audit-mobile-meta"><span><Clock3 size={14} /> {item.dateLabel}</span><span><UserRound size={14} /> {item.actor}</span></div>
                <div className="audit-mobile-meta"><span><Boxes size={14} /> {item.entityLabel}</span><span><Activity size={14} /> Cantidad: {item.quantity}</span></div>
                <button type="button" className="audit-mobile-details" onClick={() => setSelected(item)}>Ver detalles de la operación <Eye size={15} /></button>
              </article>
            ))}</div>
          </>
        )}
      </section>

      {selected && (
        <div className="audit-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <section className="audit-dialog" role="dialog" aria-modal="true" aria-labelledby="audit-dialog-title">
            <header><div><span className="audit-kicker"><FileText size={14} /> DETALLE DE AUDITORÍA</span><h3 id="audit-dialog-title">{selected.title}</h3><p>{selected.description}</p></div><button type="button" onClick={() => setSelected(null)} aria-label="Cerrar detalles"><X size={20} /></button></header>
            <div className="audit-detail-grid">
              <div><span>Fecha y hora</span><b>{selected.dateLabel}</b></div>
              <div><span>Responsable</span><b>{selected.actor}</b></div>
              <div><span>Tipo de registro</span><b>{selected.entityLabel}</b></div>
              <div><span>Bodega / ubicación</span><b>{selected.warehouse}</b></div>
              <div><span>Producto o pedido</span><b>{selected.objectLabel}</b></div>
              <div><span>Cantidad</span><b>{selected.quantity}</b></div>
              <div><span>Resultado</span><b>{selected.result}</b></div>
              <div><span>Identificador del registro</span><b>{textValue(selected.row.id) || 'No disponible'}</b></div>
            </div>
            <details className="audit-technical"><summary>Información técnica (solo consulta)</summary><dl><dt>Evento original</dt><dd>{selected.technicalAction}</dd><dt>Entidad original</dt><dd>{selected.technicalEntity}</dd><dt>Identificador de entidad</dt><dd>{selected.entityId}</dd></dl></details>
            <div className="audit-json-grid"><details><summary>Datos anteriores</summary><pre>{JSON.stringify(selected.row.before_data ?? null, null, 2)}</pre></details><details><summary>Datos posteriores</summary><pre>{JSON.stringify(selected.row.after_data ?? null, null, 2)}</pre></details></div>
            <footer><button type="button" className="primary-button" onClick={() => setSelected(null)}>Cerrar</button></footer>
          </section>
        </div>
      )}
    </section>
  );
}
