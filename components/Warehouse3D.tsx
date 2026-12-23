'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- Three.js is loaded dynamically from its browser build. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, RefreshCw, Search, RotateCcw, Warehouse, X, Layers3, MapPin, AlertTriangle } from 'lucide-react';
import './Warehouse3D.css';

type Row = Record<string, any>;
type ThreeApi = any;
declare global { interface Window { THREE?: ThreeApi } }
const text = (value: unknown) => String(value ?? '');
const number = (value: unknown) => Number(value ?? 0) || 0;
const relation = (value: unknown): Row => Array.isArray(value) ? value[0] || {} : value && typeof value === 'object' ? value as Row : {};
const norm = (value: string) => value.trim().toLocaleLowerCase('es-CL');

let threePromise: Promise<ThreeApi> | null = null;

function loadThree(): Promise<ThreeApi> {
  if (window.THREE) return Promise.resolve(window.THREE);
  if (threePromise) return threePromise;

  threePromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-wms-three]');
    const script = existing || document.createElement('script');
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (window.THREE) resolve(window.THREE);
      else {
        threePromise = null;
        reject(error || new Error('Three.js se cargó, pero no publicó su motor en window.THREE.'));
      }
    };
    const onLoad = () => finish();
    const onError = () => finish(new Error('No se pudo cargar Three.js desde el CDN. Comprueba la conexión o el bloqueo de contenido del navegador.'));
    const timeout = window.setTimeout(() => finish(new Error('La carga de Three.js superó el tiempo de espera.')), 12000);

    if (window.THREE) { finish(); return; }
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    if (!existing) {
      script.dataset.wmsThree = 'true';
      script.async = true;
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.149.0/three.min.js';
      document.head.appendChild(script);
    } else if (script.dataset.wmsLoaded === 'true' || performance.getEntriesByName(script.src).length > 0) {
      finish();
    }
    script.addEventListener('load', () => { script.dataset.wmsLoaded = 'true'; }, { once: true });
  }).catch((error) => {
    threePromise = null;
    throw error;
  });
  return threePromise;
}

export default function Warehouse3D() {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<{ renderer: any; scene: any; camera: any; controls: any; raycaster: any; pointer: any; objects: Map<string, any>; frame: number } | null>(null);
  const [data, setData] = useState<{ warehouses: Row[]; locations: Row[]; inventory: Row[] }>({ warehouses: [], locations: [], inventory: [] });
  const [warehouse, setWarehouse] = useState('');
  const [busy, setBusy] = useState(true);
  const [engineBusy, setEngineBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState<Row | null>(null);
  const [cameraView, setCameraView] = useState('general');
  const [matchIndex, setMatchIndex] = useState(0);
  const [engineError, setEngineError] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/wms/warehouse-3d', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No se pudo leer el layout de bodega.');
      setData(result);
      setWarehouse((current) => current || result.warehouses?.find((item: Row) => item.code === 'INSUMOS')?.id || result.warehouses?.[0]?.id || '');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Error de conexión'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const activeWarehouse = data.warehouses.find((item) => text(item.id) === warehouse);
  const locations = useMemo(() => data.locations.filter((item) => text(item.warehouse_id) === warehouse), [data.locations, warehouse]);
  const inventory = useMemo(() => data.inventory.filter((item) => text(item.warehouse_id) === warehouse), [data.inventory, warehouse]);
  const byLocation = useMemo(() => {
    const map = new Map<string, Row[]>();
    inventory.forEach((item) => { const key = text(item.location_id); map.set(key, [...(map.get(key) || []), item]); });
    return map;
  }, [inventory]);
  const locByCode = useMemo(() => new Map(locations.map((item) => [text(item.code), item])), [locations]);
  const locById = useMemo(() => new Map(locations.map((item) => [text(item.id), item])), [locations]);
  const occupied = useMemo(() => new Set([...byLocation.keys()].filter((key) => key && (byLocation.get(key) || []).length)), [byLocation]);
  const totalUnits = inventory.reduce((sum, item) => sum + number(item.total_units), 0);
  const totalReserved = inventory.reduce((sum, item) => sum + number(item.reserved_units), 0);
  const floorLocation = locations.find((item) => text(item.code).toUpperCase() === '0-0-0');
  const legacyFloorLocation = locations.find((item) => text(item.code).toUpperCase() === 'A PISO');
  const floorSelection = useMemo(() => floorLocation || { id: '__physical_floor__', code: '0-0-0', unregistered: true }, [floorLocation]);
  const floorRows = floorLocation ? byLocation.get(text(floorLocation.id)) || [] : [];
  const legacyFloorRows = legacyFloorLocation ? byLocation.get(text(legacyFloorLocation.id)) || [] : [];
  const matches = useMemo(() => {
    const q = norm(query);
    if (!q) return [];
    return inventory.filter((row) => {
      const product = relation(row.wms_products), loc = relation(row.wms_locations), unit = relation(row.wms_logistic_units);
      return [product.sku, product.description, row.lot, loc.code, unit.sscc, row.info1, row.info2].some((value) => norm(text(value)).includes(q));
    });
  }, [inventory, query]);
  const filteredLocations = useMemo(() => locations.filter((loc) => {
    const rows = byLocation.get(text(loc.id)) || [];
    if (filter === 'occupied') return rows.length > 0;
    if (filter === 'free') return rows.length === 0;
    if (filter === 'review') return rows.some((row) => number(row.reserved_units) > 0 || (row.expires_on && new Date(row.expires_on).getTime() < Date.now()));
    return true;
  }), [locations, byLocation, filter]);

  const focusLocation = useCallback((location: Row | undefined) => {
    if (!location) return;
    const api = engine.current;
    const mesh = api?.objects.get(text(location.id));
    if (mesh && api) {
      const target = mesh.position.clone();
      api.controls.target.set(target.x, target.y, target.z);
      api.camera.position.set(target.x + 12, target.y + 9, target.z + 15);
      api.camera.lookAt(target);
      setSelected(location);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const setup = async () => {
      if (!host.current || busy) return;
      setEngineBusy(true); setEngineError('');
      try {
        const THREE = await loadThree();
        if (cancelled || !host.current) return;
        const root = host.current;
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf1f6f6);
        scene.fog = new THREE.Fog(0xf1f6f6, 90, 220);
        const camera = new THREE.PerspectiveCamera(48, root.clientWidth / Math.max(root.clientHeight, 1), 0.1, 500);
        camera.position.set(24, 30, 67.25);
        camera.lookAt(0, 0, 5.25);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
        renderer.setSize(root.clientWidth, root.clientHeight);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputEncoding = THREE.sRGBEncoding;
        // React owns the scene host; Three.js owns only the canvas it appends.
        // Avoid replaceChildren(), which can race React's DOM lifecycle on Safari/iOS.
        root.appendChild(renderer.domElement);
        const hemi = new THREE.HemisphereLight(0xffffff, 0x9aa9a6, 2.1); scene.add(hemi);
        const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(25, 55, 30); sun.castShadow = true; scene.add(sun);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 180), new THREE.MeshStandardMaterial({ color: 0xdde6e3, roughness: 0.94 }));
        floor.rotation.x = -Math.PI / 2; floor.position.y = -0.25; floor.receiveShadow = true; scene.add(floor);
        const grid = new THREE.GridHelper(180, 90, 0xb7c7c3, 0xd1dcda); grid.position.y = -0.2; scene.add(grid);
        const objects = new Map<string, any>();
        const materials = {
          frame: new THREE.MeshStandardMaterial({ color: 0x345d63, metalness: 0.42, roughness: 0.55 }),
          beam: new THREE.MeshStandardMaterial({ color: 0x168c87, metalness: 0.25, roughness: 0.6 }),
          free: new THREE.MeshStandardMaterial({ color: 0xc5d1cf, roughness: 0.8 }),
          occupied: new THREE.MeshStandardMaterial({ color: 0x35a77b, roughness: 0.65 }),
          review: new THREE.MeshStandardMaterial({ color: 0xe8b34e, roughness: 0.7 }),
          missing: new THREE.MeshStandardMaterial({ color: 0x899592, transparent: true, opacity: 0.2, wireframe: true }),
          selected: new THREE.MeshStandardMaterial({ color: 0x287be0, emissive: 0x153f80, roughness: 0.5 }),
        };
        const postGeo = new THREE.BoxGeometry(0.14, 5.8, 0.14);
        const addBeam = (x: number, y: number, z: number, width: number, material = materials.beam) => { const m = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, 0.12), material); m.position.set(x, y, z); m.castShadow = true; scene.add(m); };
        const addPost = (x: number, y: number, z: number) => { const m = new THREE.Mesh(postGeo, materials.frame); m.position.set(x, y, z); m.castShadow = true; scene.add(m); };
        const addRack = (rackNo: number, bandCount: number, centerX: number, centerZ: number, rackWidth: number) => {
          const bandWidth = rackWidth / bandCount;
          for (let x = -rackWidth / 2; x <= rackWidth / 2 + 0.001; x += rackWidth) addPost(centerX + x, 2.9, centerZ);
          for (let level = 0; level < 5; level++) addBeam(centerX, 0.48 + level * 1.12, centerZ, rackWidth);
          const slotGeometry = new THREE.BoxGeometry(bandWidth * 0.82, 0.72, 0.82);
          for (let band = 1; band <= bandCount; band++) for (let level = 1; level <= 5; level++) {
            const code = `${rackNo}-${band}-${level}`;
            const loc = locByCode.get(code);
            const x = centerX - rackWidth / 2 + (band - 0.5) * bandWidth;
            const y = 0.56 + (level - 1) * 1.12;
            const slotRows = loc ? byLocation.get(text(loc.id)) || [] : [];
            const needsReview = slotRows.some((row) => number(row.reserved_units) > 0 || (row.expires_on && new Date(row.expires_on).getTime() < Date.now()));
            const mesh = new THREE.Mesh(slotGeometry, !loc ? materials.missing : needsReview ? materials.review : slotRows.length ? materials.occupied : materials.free);
            mesh.position.set(x, y, centerZ); mesh.castShadow = true; mesh.receiveShadow = true;
            mesh.userData = { location: loc || null, code, rackNo, band, level };
            scene.add(mesh);
            if (loc) objects.set(text(loc.id), mesh);
          }
        };

        // Fila B: racks 1–16 contiguos, todos mirando hacia el pasillo.
        const rackPitch = 4.3;
        for (let rack = 1; rack <= 16; rack++) {
          const centerX = (rack - 8.5) * rackPitch;
          addRack(rack, 6, centerX, 0, rackPitch);
        }

        // Fila A: Rack 17 trasladado al lado opuesto de la fila 1–16, en el emplazamiento señalado.
        // Mantiene el eje X, queda paralelo y enfrentado; el pasillo continuo queda entre Z=0 y Z=10.5.
        const rack17CenterX = 0;
        const rack17CenterZ = 10.5;
        const rack17Length = 16 * rackPitch;
        const rack17BayWidth = rack17Length / 24;
        const rack17Slot = new THREE.BoxGeometry(rack17BayWidth * 0.82, 0.72, 0.82);
        for (let boundary = 0; boundary <= 24; boundary++) {
          const x = rack17CenterX - rack17Length / 2 + boundary * rack17BayWidth;
          addPost(x, 2.9, rack17CenterZ);
        }
        for (let level = 0; level < 5; level++) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(rack17Length, 0.12, 0.12), materials.beam);
          beam.position.set(rack17CenterX, 0.48 + level * 1.12, rack17CenterZ);
          beam.castShadow = true; scene.add(beam);
        }
        for (let band = 1; band <= 24; band++) for (let level = 1; level <= 5; level++) {
          const code = `17-${band}-${level}`;
          const loc = locByCode.get(code);
          const x = rack17CenterX - rack17Length / 2 + (band - 0.5) * rack17BayWidth;
          const y = 0.56 + (level - 1) * 1.12;
          const slotRows = loc ? byLocation.get(text(loc.id)) || [] : [];
          const needsReview = slotRows.some((row) => number(row.reserved_units) > 0 || (row.expires_on && new Date(row.expires_on).getTime() < Date.now()));
          const mesh = new THREE.Mesh(rack17Slot, !loc ? materials.missing : needsReview ? materials.review : slotRows.length ? materials.occupied : materials.free);
          mesh.position.set(x, y, rack17CenterZ); mesh.castShadow = true; mesh.receiveShadow = true;
          mesh.userData = { location: loc || null, code, rackNo: 17, band, level };
          scene.add(mesh);
          if (loc) objects.set(text(loc.id), mesh);
        }
        const floorZone = new THREE.Mesh(new THREE.BoxGeometry(13, 0.16, 9), new THREE.MeshStandardMaterial({ color: 0xd5b26d, roughness: 0.8 }));
        floorZone.position.set(0, 0.05, -34); floorZone.receiveShadow = true; floorZone.userData = { floor: true, location: floorSelection }; scene.add(floorZone);
        if (floorLocation) {
          const marker = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 2.2), floorRows.length ? materials.occupied : materials.free);
          marker.position.set(0, 0.6, -34); marker.userData = { location: floorLocation, code: text(floorLocation.code), floor: true }; scene.add(marker); objects.set(text(floorLocation.id), marker);
        }
        if (legacyFloorLocation) {
          const legacyZone = new THREE.Mesh(new THREE.BoxGeometry(9, 0.16, 7), new THREE.MeshStandardMaterial({ color: 0xb7c2c0, roughness: 0.85 }));
          legacyZone.position.set(18, 0.04, -34); scene.add(legacyZone);
          const marker = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 2.2), legacyFloorRows.length ? materials.occupied : materials.free);
          marker.position.set(18, 0.6, -34); marker.userData = { location: legacyFloorLocation, code: text(legacyFloorLocation.code), floor: true }; scene.add(marker); objects.set(text(legacyFloorLocation.id), marker);
        }
        const rendererApi = { renderer, scene, camera, controls: { target: new THREE.Vector3(0, 0, -5.25) }, raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), objects, frame: 0 };
        engine.current = rendererApi;
        let dragging = false, lastX = 0, lastY = 0, theta = Math.atan2(camera.position.x, camera.position.z), phi = Math.acos(camera.position.y / camera.position.length()), radius = camera.position.length();
        const syncOrbit = () => {
          const offset = camera.position.clone().sub(rendererApi.controls.target);
          radius = offset.length();
          theta = Math.atan2(offset.x, offset.z);
          phi = Math.acos(offset.y / Math.max(radius, 0.001));
        };
        const updateCamera = () => {
          const target = rendererApi.controls.target;
          phi = Math.max(0.18, Math.min(1.42, phi));
          camera.position.set(target.x + radius * Math.sin(phi) * Math.sin(theta), target.y + radius * Math.cos(phi), target.z + radius * Math.sin(phi) * Math.cos(theta));
          camera.lookAt(target);
        };
        let didDrag = false;
        const down = (event: PointerEvent) => { syncOrbit(); dragging = true; didDrag = false; lastX = event.clientX; lastY = event.clientY; renderer.domElement.setPointerCapture(event.pointerId); };
        const move = (event: PointerEvent) => { if (!dragging) return; const dx = event.clientX - lastX, dy = event.clientY - lastY; if (Math.abs(dx) + Math.abs(dy) > 3) didDrag = true; theta -= dx * 0.006; phi -= dy * 0.006; lastX = event.clientX; lastY = event.clientY; updateCamera(); };
        const up = () => { dragging = false; };
        const wheel = (event: WheelEvent) => { syncOrbit(); radius = Math.max(18, Math.min(150, radius + event.deltaY * 0.045)); updateCamera(); };
        const click = (event: PointerEvent) => {
          if (didDrag) { didDrag = false; return; }
          const rect = renderer.domElement.getBoundingClientRect();
          rendererApi.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
          rendererApi.raycaster.setFromCamera(rendererApi.pointer, camera);
          const hit = rendererApi.raycaster.intersectObjects(scene.children, false).find((item: any) => item.object.userData?.location || item.object.userData?.floor);
          if (hit?.object.userData?.location) setSelected(hit.object.userData.location);
        };
        renderer.domElement.addEventListener('pointerdown', down); renderer.domElement.addEventListener('pointermove', move); renderer.domElement.addEventListener('pointerup', up); renderer.domElement.addEventListener('pointercancel', up); renderer.domElement.addEventListener('click', click); renderer.domElement.addEventListener('wheel', wheel, { passive: true });
        const resize = () => {
          const width = root.clientWidth;
          const height = root.clientHeight;
          if (!width || !height) return;
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.setSize(width, height);
        };
        window.addEventListener('resize', resize);
        const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        resizeObserver?.observe(root);
        resize();
        const animate = () => { rendererApi.frame = requestAnimationFrame(animate); renderer.render(scene, camera); };
        animate(); setEngineBusy(false);
        cleanup = () => {
          cancelAnimationFrame(rendererApi.frame);
          resizeObserver?.disconnect();
          window.removeEventListener('resize', resize);
          renderer.domElement.removeEventListener('pointerdown', down);
          renderer.domElement.removeEventListener('pointermove', move);
          renderer.domElement.removeEventListener('pointerup', up);
          renderer.domElement.removeEventListener('pointercancel', up);
          renderer.domElement.removeEventListener('click', click);
          renderer.domElement.removeEventListener('wheel', wheel);
          scene.traverse((item: any) => {
            item.geometry?.dispose?.();
            if (Array.isArray(item.material)) item.material.forEach((material: any) => material.dispose?.());
            else item.material?.dispose?.();
          });
          renderer.dispose();
          if (renderer.domElement.parentElement === root) root.removeChild(renderer.domElement);
        };
      } catch (cause) { if (!cancelled) { setEngineError(cause instanceof Error ? cause.message : 'Error al iniciar la vista 3D.'); setEngineBusy(false); } }
    };
    void setup();
    return () => { cancelled = true; cleanup?.(); engine.current = null; };
  }, [busy, locations, locByCode, byLocation, floorLocation, floorSelection, floorRows.length, legacyFloorLocation, legacyFloorRows.length]);

  useEffect(() => {
    if (!selected || !engine.current) return;
    const selectedId = text(selected.id);
    engine.current.objects.forEach((mesh, id) => {
      const rows = byLocation.get(id) || [];
      const review = rows.some((row) => number(row.reserved_units) > 0 || (row.expires_on && new Date(row.expires_on).getTime() < Date.now()));
      mesh.material = id === selectedId ? new (window.THREE as any).MeshStandardMaterial({ color: 0x287be0, emissive: 0x153f80 }) : review ? new (window.THREE as any).MeshStandardMaterial({ color: 0xe8b34e }) : rows.length ? new (window.THREE as any).MeshStandardMaterial({ color: 0x35a77b }) : new (window.THREE as any).MeshStandardMaterial({ color: 0xc5d1cf });
    });
  }, [selected, byLocation]);

  useEffect(() => {
    const visible = new Set(filteredLocations.map((location) => text(location.id)));
    engine.current?.objects.forEach((mesh, id) => { mesh.visible = visible.has(id); });
  }, [filteredLocations]);

  const chooseView = (view: string) => {
    setCameraView(view);
    const api = engine.current;
    if (!api) return;
    const target = view === 'floor' ? new window.THREE!.Vector3(0, 0, -34) : view === 'rack17' ? new window.THREE!.Vector3(0, 2, 5.25) : new window.THREE!.Vector3(0, 0, 5.25);
    api.controls.target.copy(target);
    const positions: Record<string, [number, number, number]> = { general: [24, 30, 62], front: [0, 18, 82], top: [0, 105, 0], side: [92, 25, 0], rack17: [0, 22, 38], floor: [18, 15, -12] };
    api.camera.position.set(target.x + positions[view][0], target.y + positions[view][1], target.z + positions[view][2]);
    api.camera.lookAt(target);
  };

  const chooseMatch = (index: number) => {
    if (!matches.length) return;
    const next = (index + matches.length) % matches.length;
    setMatchIndex(next);
    const loc = locById.get(text(matches[next].location_id));
    if (loc) focusLocation(loc);
  };

  const selectedRows = selected ? byLocation.get(text(selected.id)) || [] : [];
  const rackStats = useMemo(() => {
    const match = text(selected?.code).match(/^(\d+)-/);
    if (!match) return null;
    const rack = Number(match[1]);
    const count = locations.filter((loc) => text(loc.code).startsWith(rack + '-')).length;
    const used = locations.filter((loc) => text(loc.code).startsWith(rack + '-') && occupied.has(text(loc.id))).length;
    return { rack, count, used, percent: count ? Math.round(used / count * 100) : 0 };
  }, [selected, locations, occupied]);

  return <section className="warehouse3d">
    <header className="warehouse3d-head"><div className="warehouse3d-icon"><Warehouse size={22}/></div><div className="warehouse3d-heading"><span className="eyebrow">LAYOUT OPERACIONAL · DATOS EN VIVO</span><h2>Bodega 3D interactiva</h2><p>Explora racks, posiciones registradas y el sector de piso independiente.</p></div><button className="secondary-button" onClick={() => void load()} disabled={busy}><RefreshCw size={14}/> Actualizar</button></header>
    <div className="warehouse3d-toolbar">
      <label>Almacén<select value={warehouse} onChange={(event) => { setWarehouse(event.target.value); setSelected(null); }}><option value="">Selecciona almacén</option>{data.warehouses.map((item) => <option key={text(item.id)} value={text(item.id)}>{text(item.code)} · {text(item.name)}</option>)}</select></label>
      <label className="warehouse3d-search"><Search size={16}/><input value={query} onChange={(event) => { setQuery(event.target.value); setMatchIndex(0); }} placeholder="Buscar SKU, artículo, lote, SSCC o ubicación…"/></label>
      <label>Estado<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Todas</option><option value="occupied">Ocupadas</option><option value="free">Libres (registradas)</option><option value="review">Revisión</option></select></label>
      {query && <div className="warehouse3d-match"><b>{matches.length}</b> coincidencias <button onClick={() => chooseMatch(matchIndex - 1)} disabled={!matches.length}>‹</button><button onClick={() => chooseMatch(matchIndex + 1)} disabled={!matches.length}>›</button></div>}
    </div>
    {error && <div className="auth-error">{error}</div>}
    <div className="warehouse3d-kpis"><div><b>{locations.length}</b><span>Ubicaciones registradas</span></div><div><b>{occupied.size}</b><span>Ocupadas</span></div><div><b>{totalUnits.toLocaleString('es-CL')}</b><span>Unidades físicas</span></div><div><b>{totalReserved.toLocaleString('es-CL')}</b><span>Unidades reservadas</span></div></div>
    <div className="warehouse3d-layout">
      <div className="warehouse3d-view">
        <div className="warehouse3d-viewbar"><span><i className="w3d-dot w3d-green"/> Ocupada <i className="w3d-dot w3d-gray"/> Libre registrada <i className="w3d-dot w3d-amber"/> Revisión <i className="w3d-dot w3d-outline"/> Sin registro físico</span><span>Arrastra para girar · rueda para zoom</span></div>
        <div className="warehouse3d-canvas"><div className="warehouse3d-scene" ref={host}/>{(busy || engineBusy) && <div className="warehouse3d-loading">Preparando escena 3D…</div>}{engineError && <div className="warehouse3d-engine-error"><AlertTriangle size={18}/>{engineError}</div>}</div>
        <div className="warehouse3d-camera">{[['general','General'],['front','Frontal'],['top','Superior'],['side','Lateral'],['rack17','Rack 17'],['floor','Piso']].map(([id,label]) => <button key={id} className={cameraView === id ? 'active' : ''} onClick={() => chooseView(id)}>{label}</button>)}<button onClick={() => chooseView('general')}><RotateCcw size={13}/> Reset</button></div>
        <div className="warehouse3d-sectors"><button onClick={() => chooseView('general')}><Layers3 size={15}/><span><b>Racks 1–16</b><small>16 racks · 6 bandas × 5 niveles</small></span></button><button onClick={() => chooseView('rack17')}><Layers3 size={15}/><span><b>Rack 17</b><small>24 bandas × 5 niveles · fila opuesta</small></span></button><button onClick={() => chooseView('floor')}><MapPin size={15}/><span><b>Sector a piso · 0-0-0</b><small>{floorLocation ? '0-0-0 · registro encontrado' : '0-0-0 · sin registro'}</small></span></button></div>
      </div>
      <aside className="warehouse3d-details">
        {selected ? <><div className="warehouse3d-detail-head"><div><span className="eyebrow">POSICIÓN SELECCIONADA</span><h3>{text(selected.code)}</h3></div><button onClick={() => setSelected(null)} aria-label="Cerrar detalle"><X size={17}/></button></div>{rackStats && <div className="warehouse3d-rackstat"><b>Rack {rackStats.rack}</b><span>{rackStats.used}/{rackStats.count} posiciones ocupadas · {rackStats.percent}%</span><div><i style={{ width: rackStats.percent + '%' }}/></div></div>}<div className="warehouse3d-records"><b>{selected.unregistered ? 'Área física sin ubicación registrada' : selectedRows.length ? selectedRows.length + ' registro(s) de inventario' : 'Ubicación libre'}</b>{selectedRows.length ? selectedRows.map((row) => { const product = relation(row.wms_products), unit = relation(row.wms_logistic_units); const available = Math.max(0, number(row.total_units) - number(row.reserved_units)); return <article key={text(row.id)}><b>{text(product.sku) || 'SKU sin código'}</b><p>{text(product.description) || 'Descripción no disponible'}</p><dl><dt>Lote</dt><dd>{text(row.lot) || '—'}</dd><dt>SSCC</dt><dd>{text(unit.sscc) || '—'}</dd><dt>Total / Reserva / Disponible</dt><dd>{number(row.total_units).toLocaleString('es-CL')} / {number(row.reserved_units).toLocaleString('es-CL')} / {available.toLocaleString('es-CL')}</dd><dt>KG neto / bruto</dt><dd>{number(row.net_kg).toLocaleString('es-CL')} / {number(row.gross_kg).toLocaleString('es-CL')}</dd><dt>Recepción</dt><dd>{text(row.received_on) || '—'}</dd><dt>Producción / vencimiento</dt><dd>{text(row.manufactured_on) || '—'} / {text(row.expires_on) || '—'}</dd><dt>Almacén</dt><dd>{text(activeWarehouse?.code)} · {text(activeWarehouse?.name)}</dd></dl></article>; })  : <p className="warehouse3d-emptyhint">{selected.unregistered ? 'El sector físico existe en la bodega, pero todavía no hay una ubicación 0-0-0 registrada en PostgreSQL. No se contabiliza como libre.' : 'La posición existe en el maestro de ubicaciones, pero no tiene inventario asociado.'}</p>}</div></> : <div className="warehouse3d-no-selection"><Boxes size={28}/><b>Selecciona una posición</b><p>Toca una caja del modelo 3D para consultar sus registros reales.</p></div>}
        <div className="warehouse3d-floor-card"><span className="eyebrow">SECTOR DE PISO · INDEPENDIENTE</span><b>0-0-0</b><p>{floorLocation ? (floorRows.length ? floorRows.length + ' registro(s) en 0-0-0' : 'Ubicación 0-0-0 registrada, actualmente libre') : 'El código 0-0-0 no está registrado. No se contará como ubicación libre.'}{legacyFloorLocation ? ' · A PISO existe como ubicación heredada separada (' + legacyFloorRows.length + ' registros).' : ''}</p><button onClick={() => chooseView('floor')}>Enfocar área</button></div>
      </aside>
    </div>
    <p className="warehouse3d-foot"><Boxes size={14}/> {filteredLocations.length} ubicaciones registradas coinciden con el filtro. Los espacios físicos no registrados se muestran aparte y nunca se contabilizan como libres. {legacyFloorLocation && 'La base contiene una ubicación heredada “A PISO”; se representa en un sector separado y no se equipara con 0-0-0.'}</p>
  </section>;
}
