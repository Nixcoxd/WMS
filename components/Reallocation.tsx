'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, CheckCircle2, ClipboardList, LoaderCircle, MapPin, Package, RefreshCw, Search, Warehouse } from 'lucide-react';

// La API WMS devuelve relaciones PostgREST dinámicas; el acceso se centraliza en relation().
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const fmt = (value: unknown) => Number(value || 0).toLocaleString('es-CL', { maximumFractionDigits: 3 });
const relation = (value: unknown): Row => Array.isArray(value) ? value[0] || {} : value && typeof value === 'object' ? value as Row : {};

export default function Reallocation() {
  const [inventory, setInventory] = useState<Row[]>([]);
  const [warehouses, setWarehouses] = useState<Row[]>([]);
  const [locations, setLocations] = useState<Row[]>([]);
  const [history, setHistory] = useState<Row[]>([]);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [destinationWarehouse, setDestinationWarehouse] = useState('');
  const [destinationLocation, setDestinationLocation] = useState('');
  const [quantity, setQuantity] = useState('');
  const [moveAll, setMoveAll] = useState(true);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [i, w, l, m] = await Promise.all(['inventory','warehouses','locations','movements'].map(async resource => {
        const response = await fetch('/api/wms/' + resource, { cache: 'no-store' });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'No se pudieron cargar los datos operacionales.');
        return payload;
      }));
      setInventory(Array.isArray(i) ? i : []);
      setWarehouses(Array.isArray(w) ? w : []);
      setLocations(Array.isArray(l) ? l : []);
      setHistory(Array.isArray(m) ? m.filter((row: Row) => row.movement_type === 'transfer') : []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const eligible = useMemo(() => inventory.filter(row => Number(row.total_units || 0) - Number(row.reserved_units || 0) > 0), [inventory]);
  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('es-CL');
    return eligible.filter(row => !q || [relation(row.wms_products).sku, relation(row.wms_products).description, row.lot, relation(row.wms_logistic_units).sscc, relation(row.wms_locations).code, relation(row.wms_warehouses).code].some(value => String(value ?? '').toLocaleLowerCase('es-CL').includes(q)));
  }, [eligible, query]);
  const selected = eligible.find(row => row.id === selectedId);
  const sourceWarehouse = relation(selected?.wms_warehouses);
  const sourceLocation = relation(selected?.wms_locations);
  const product = relation(selected?.wms_products);
  const logisticUnit = relation(selected?.wms_logistic_units);
  const reserved = Number(selected?.reserved_units || 0);
  const available = Math.max(0, Number(selected?.total_units || 0) - reserved);
  const requested = moveAll ? available : Number(quantity);
  const destinationOptions = locations.filter(loc => loc.active !== false && loc.warehouse_id === destinationWarehouse);
  const destination = destinationOptions.find(loc => loc.id === destinationLocation);
  const destinationOccupied = destinationLocation && inventory.some(row => row.location_id === destinationLocation);
  const samePosition = destinationWarehouse === selected?.warehouse_id && destinationLocation === selected?.location_id;
  const valid = !!selected && !!destination && !samePosition && requested > 0 && requested <= available && Number.isFinite(requested);

  // El efecto solo reinicia el formulario cuando cambia el identificador seleccionado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!selected) return;
    setDestinationWarehouse(String(selected.warehouse_id || ''));
    setDestinationLocation('');
    setQuantity('');
    setMoveAll(true);
  }, [selectedId]);

  const submit = async () => {
    if (!valid || !selected) return;
    const summary = `¿Confirmar reubicación de ${fmt(requested)} unidades de ${product.sku || 'artículo'} desde ${sourceWarehouse.code || 'origen'}/${sourceLocation.code || '—'} hacia ${relation(warehouses.find(w => w.id === destinationWarehouse)).code || 'destino'}/${destination?.code}?`;
    if (!window.confirm(summary)) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      const response = await fetch('/api/wms/movements', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inventory_id: selected.id, to_warehouse_id: destinationWarehouse, to_location_id: destinationLocation, quantity: requested, idempotency_key: crypto.randomUUID(), notes: notes.trim() || null })
      });
      const result = await response.json();
      if (!response.ok || result.ok === false) throw new Error(result.error || 'No se pudo completar la reubicación.');
      setSuccess('Reubicación registrada correctamente. El inventario y el historial se actualizaron.');
      setSelectedId(''); setQuery(''); setQuantity(''); setNotes('');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo completar el movimiento.'); }
    finally { setSaving(false); }
  };

  return <section className="reallocation-module">
    <div className="reallocation-intro"><div><span className="eyebrow">OPERACIÓN DE BODEGA</span><h2>Reubicación de productos</h2><p>Traslada stock entre posiciones conservando lote, SSCC y trazabilidad del movimiento.</p></div><button className="secondary-button" onClick={() => void load()} disabled={loading || saving}><RefreshCw size={16}/> Actualizar</button></div>
    {error && <div className="auth-error" role="alert">{error}</div>}
    {success && <div className="reallocation-success"><CheckCircle2 size={18}/>{success}</div>}
    <div className="reallocation-grid">
      <article className="panel reallocation-panel">
        <div className="panel-head"><div><span className="eyebrow">PASO 1</span><h3>Seleccionar producto o pallet</h3></div><Package size={20}/></div>
        <label className="reallocation-search"><Search size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar SKU, artículo, lote, SSCC o ubicación…"/></label>
        <div className="reallocation-results">{loading ? <div className="empty-state"><LoaderCircle size={20}/> Cargando inventario…</div> : matches.length === 0 ? <div className="empty-state">No hay stock disponible que coincida con la búsqueda.</div> : matches.slice(0,100).map(row => {
          const p = relation(row.wms_products), w = relation(row.wms_warehouses), l = relation(row.wms_locations), unit = relation(row.wms_logistic_units);
          const isSelected = selectedId === row.id;
          return <button type="button" key={row.id} className={isSelected ? 'reallocation-stock selected' : 'reallocation-stock'} onClick={() => setSelectedId(String(row.id))}>
            <span><b>{p.sku || 'SKU sin código'} · {p.description || 'Artículo'}</b><small>{w.code || '—'} / {l.code || '—'} · Lote {row.lot || '—'} · SSCC {unit.sscc || '—'}</small></span>
            <strong>{fmt(Math.max(0, Number(row.total_units || 0) - Number(row.reserved_units || 0)))} disp.</strong>
          </button>;
        })}</div>
        {selected && <div className="reallocation-detail"><b>Stock seleccionado</b><div className="reallocation-stats"><span>Físico<strong>{fmt(selected.total_units)}</strong></span><span>Reservado<strong>{fmt(reserved)}</strong></span><span>Disponible<strong>{fmt(available)}</strong></span></div><p><b>Origen:</b> {sourceWarehouse.code || '—'} / {sourceLocation.code || '—'}</p><p><b>Lote:</b> {selected.lot || '—'} · <b>SSCC:</b> {logisticUnit.sscc || '—'}</p><p><b>KG neto / bruto:</b> {fmt(selected.net_kg)} / {fmt(selected.gross_kg)}</p></div>}
      </article>
      <article className="panel reallocation-panel">
        <div className="panel-head"><div><span className="eyebrow">PASOS 2 Y 3</span><h3>Cantidad y ubicación destino</h3></div><MapPin size={20}/></div>
        {!selected ? <div className="empty-state">Selecciona un producto para habilitar la reubicación.</div> : <>
          <label className="reallocation-check"><input type="checkbox" checked={moveAll} onChange={event => setMoveAll(event.target.checked)}/> Mover todo el stock disponible ({fmt(available)} unidades)</label>
          {!moveAll && <label className="reallocation-field">Cantidad a mover<input type="number" min="0.001" max={available} step="0.001" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Ingresa la cantidad"/></label>}
          <div className="reallocation-route"><div><small>ORIGEN</small><b>{sourceWarehouse.code || '—'} · {sourceLocation.code || '—'}</b></div><ArrowDown size={20}/><div><small>DESTINO</small><b>Selecciona nueva posición</b></div></div>
          <label className="reallocation-field">Almacén destino<select value={destinationWarehouse} onChange={event => {setDestinationWarehouse(event.target.value);setDestinationLocation('');}}><option value="">Seleccionar almacén</option>{warehouses.map(w => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}</select></label>
          <label className="reallocation-field">Ubicación destino<select value={destinationLocation} onChange={event => setDestinationLocation(event.target.value)} disabled={!destinationWarehouse}><option value="">Seleccionar posición disponible</option>{destinationOptions.map(loc => <option key={loc.id} value={loc.id}>{loc.code} · {inventory.some(row => row.location_id === loc.id) ? 'Ocupada / parcial' : 'Libre'}</option>)}</select></label>
          {destination && <div className={destinationOccupied ? 'reallocation-destination occupied' : 'reallocation-destination'}><Warehouse size={17}/><span><b>{destination.code}</b><small>{destinationOccupied ? 'La ubicación ya contiene stock. La operación solo se confirma si la transacción del servidor puede conservar la integridad del destino.' : 'Ubicación registrada y sin stock actualmente.'}</small></span></div>}
          <label className="reallocation-field">Observaciones (opcional)<input value={notes} onChange={event => setNotes(event.target.value)} maxLength={240} placeholder="Motivo o referencia del traslado"/></label>
          <div className="reallocation-summary"><div><span>Producto</span><b>{product.sku || '—'} · {product.description || ''}</b></div><div><span>Lote / SSCC</span><b>{selected.lot || '—'} / {logisticUnit.sscc || '—'}</b></div><div><span>Cantidad</span><b>{fmt(requested)}</b></div><div><span>Responsable / fecha</span><b>Sesión activa · al confirmar</b></div></div>
          <button className="auth-submit reallocation-submit" disabled={!valid || saving} onClick={() => void submit()}>{saving ? 'Registrando movimiento…' : 'Confirmar reubicación'}</button>
          {!samePosition && requested > available && <p className="hint">La cantidad supera el stock disponible.</p>}
          {samePosition && <p className="hint">El destino debe ser distinto de la ubicación de origen.</p>}
        </>}
      </article>
    </div>
    <article className="panel reallocation-history"><div className="panel-head"><div><span className="eyebrow">TRAZABILIDAD</span><h3>Historial de reubicaciones</h3></div><ClipboardList size={20}/></div>
      {history.length === 0 ? <div className="empty-state">No hay reubicaciones registradas.</div> : <div className="table-scroll"><table><thead><tr><th>Fecha</th><th>SKU / artículo</th><th>Lote</th><th>SSCC</th><th>Cantidad</th><th>Origen</th><th>Destino</th><th>Responsable</th></tr></thead><tbody>{history.map(row => <tr key={row.movement_no || row.created_at}><td>{row.created_at ? new Date(row.created_at).toLocaleString('es-CL') : '—'}</td><td>{relation(row.wms_products).sku || '—'} · {relation(row.wms_products).description || ''}</td><td>{row.lot || '—'}</td><td>{relation(relation(row.wms_inventory).wms_logistic_units).sscc || '—'}</td><td>{fmt(row.quantity)}</td><td>{relation(row.from_warehouse).code || '—'} / {relation(row.from_location).code || '—'}</td><td>{relation(row.to_warehouse).code || '—'} / {relation(row.to_location).code || '—'}</td><td>{row.performed_by_profile?.display_name || row.performed_by_profile?.username || '—'}</td></tr>)}</tbody></table></div>}
    </article>
  </section>;
}
