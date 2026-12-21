'use client';
import { useEffect, useMemo, useState } from 'react';
import { AuthDialog } from '@/components/AuthDialog';
import { Activity, ArrowDownToLine, ArrowLeftRight, BarChart3, Boxes, ClipboardCheck, ClipboardList, Factory, LayoutDashboard, LogIn, Menu, PackageCheck, PackageSearch, ScanBarcode, Search, Settings, ShieldCheck, Truck, Users, Warehouse, X } from 'lucide-react';

const modules = [
  { id: 'dashboard', label: 'Panel general', icon: LayoutDashboard, group: 'OPERACIÓN' },
  { id: 'stock', label: 'Maestro de inventario', icon: Boxes, group: 'OPERACIÓN' },
  { id: 'receiving', label: 'Recepción', icon: ArrowDownToLine, group: 'OPERACIÓN' },
  { id: 'movements', label: 'Movimientos', icon: ArrowLeftRight, group: 'OPERACIÓN' },
  { id: 'count', label: 'Conteo cíclico', icon: ClipboardCheck, group: 'OPERACIÓN' },
  { id: 'picking', label: 'Picking y despacho', icon: Truck, group: 'OPERACIÓN' },
  { id: 'logistics', label: 'Unidades logísticas / SSCC', icon: ScanBarcode, group: 'TRAZABILIDAD' },
  { id: 'catalog', label: 'Maestros y ubicaciones', icon: Warehouse, group: 'CONFIGURACIÓN' },
  { id: 'users', label: 'Usuarios y permisos', icon: Users, group: 'CONFIGURACIÓN' },
  { id: 'reports', label: 'Informes y KPI', icon: BarChart3, group: 'ANÁLISIS' },
];
const kpis = [{ label: 'Unidades disponibles', value: '—', note: 'Pendiente de backend WMS' }, { label: 'Recepciones abiertas', value: '—', note: 'Datos no conectados' }, { label: 'Pedidos por preparar', value: '—', note: 'Datos no conectados' }, { label: 'Alertas de inventario', value: '—', note: 'Datos no conectados' }];
export default function Home() {
  const [active, setActive] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'ready' | 'missing' | 'error'>('checking');
  useEffect(() => { fetch('/api/health', { cache: 'no-store' }).then(r => r.json()).then(data => setBackendStatus(data.databaseReady ? 'ready' : data.configured ? 'error' : 'missing')).catch(() => setBackendStatus('error')); }, []);
  const current = modules.find(m => m.id === active) ?? modules[0];
  const filtered = useMemo(() => modules.filter(m => m.label.toLowerCase().includes(query.toLowerCase())), [query]);
  const Icon = current.icon;
  return <main className="shell">
    <aside className={mobileOpen ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><div className="brand-mark"><Factory size={22}/></div><div><strong>RANCHILLO</strong><span>WAREHOUSE MANAGEMENT</span></div><button className="close-menu" onClick={() => setMobileOpen(false)} aria-label="Cerrar menú"><X size={20}/></button></div>
      <div className="site-chip"><span className="pulse"/> ENTORNO DE RECONSTRUCCIÓN</div>
      <div className="nav-search"><Search size={16}/><input placeholder="Buscar módulo..." value={query} onChange={e => setQuery(e.target.value)}/></div>
      <nav>{filtered.map(m => <button key={m.id} className={active === m.id ? 'nav-item selected' : 'nav-item'} onClick={() => { setActive(m.id); setMobileOpen(false); }}><m.icon size={18}/><span>{m.label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="profile-mini"><div className="avatar">WR</div><div><b>WMS Ranchillo</b><small>Acceso pendiente de configurar</small></div></div><div className="version">WMS 2.0 · BUILD BASE</div></div>
    </aside>
    {mobileOpen && <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Cerrar menú"/>}
    <section className="main-area">
      <header className="topbar"><button className="menu-button" onClick={() => setMobileOpen(true)} aria-label="Abrir menú"><Menu/></button><div className="breadcrumb">RANCHILLO <span>/</span> {current.label.toUpperCase()}</div><div className="top-actions"><span className="env-tag"><i/> REBUILD</span><button className="icon-button" aria-label="Configuración"><Settings size={18}/></button><button className="login-button" onClick={() => setAuthOpen(true)}><LogIn size={16}/> Acceso</button></div></header>
      <div className="content">
        <div className="page-heading"><div><div className="eyebrow">SISTEMA DE OPERACIONES LOGÍSTICAS</div><h1>{active === 'dashboard' ? 'Centro de operaciones' : current.label}</h1><p>Control operacional, inventario y trazabilidad en un solo lugar.</p></div><div className="date-pill"><Activity size={15}/> Plataforma en reconstrucción</div></div>
        {active === 'dashboard' ? <>
          <div className="notice"><div className="notice-icon"><ShieldCheck size={20}/></div><div><b>{backendStatus === 'ready' ? 'Backend WMS detectado · conexión de base disponible' : backendStatus === 'error' ? 'Backend configurado · requiere revisar conexión o migraciones' : backendStatus === 'checking' ? 'Comprobando conexión del backend WMS…' : 'Base limpia preparada · backend aún no conectado'}</b><p>{backendStatus === 'ready' ? 'La base WMS responde. Las operaciones se habilitarán a medida que se completen los módulos y sus permisos.' : backendStatus === 'error' ? 'Verifica las variables del proyecto WMS y aplica las migraciones versionadas en orden.' : 'El proyecto Supabase independiente WMS Ranchillo ya existe. Falta completar su clave publicable y validar migraciones y permisos para habilitar usuarios, inventario y transacciones compartidas. No se utiliza Vicetagram.'}</p></div></div>
          <div className="kpi-grid">{kpis.map(k => <article className="kpi" key={k.label}><span>{k.label}</span><strong>{k.value}</strong><small>{k.note}</small></article>)}</div>
          <div className="section-title"><div><span className="eyebrow">VISIÓN GENERAL</span><h2>Flujo operativo</h2></div><span className="muted">Módulos preparados para implementación</span></div>
          <div className="workflow">{[{n:'01',title:'Recepción',desc:'Ingreso, control de calidad, lote y etiquetado',icon:ArrowDownToLine},{n:'02',title:'Almacenamiento',desc:'Put-away, ubicaciones y trazabilidad',icon:Warehouse},{n:'03',title:'Inventario',desc:'Stock, reservas, FEFO/FIFO y conteos',icon:PackageSearch},{n:'04',title:'Preparación',desc:'Olas, picking, consolidación y despacho',icon:PackageCheck}].map(step => <article className="workflow-card" key={step.n}><div className="workflow-top"><span>{step.n}</span><step.icon size={20}/></div><h3>{step.title}</h3><p>{step.desc}</p></article>)}</div>
          <div className="bottom-grid"><article className="panel"><div className="panel-head"><div><span className="eyebrow">CONTROL</span><h3>Servicios de plataforma</h3></div><ShieldCheck size={19}/></div><div className="service-row"><span>Interfaz Next.js</span><b className="status-ok">ACTIVA</b></div><div className="service-row"><span>Base de datos WMS</span><b className={backendStatus === 'ready' ? 'status-ok' : 'status-wait'}>{backendStatus === 'ready' ? 'CONECTADA' : backendStatus === 'checking' ? 'VERIFICANDO' : backendStatus === 'error' ? 'REVISAR MIGRACIONES' : 'SIN CONFIGURAR'}</b></div><div className="service-row"><span>Autenticación y roles</span><b className={backendStatus === 'ready' ? 'status-ok' : 'status-wait'}>{backendStatus === 'ready' ? 'ENDPOINT DISPONIBLE' : backendStatus === 'checking' ? 'VERIFICANDO' : 'PENDIENTE'}</b></div><div className="service-row"><span>Auditoría transaccional</span><b className="status-wait">PENDIENTE</b></div></article><article className="panel"><div className="panel-head"><div><span className="eyebrow">ARQUITECTURA</span><h3>Principios de control</h3></div><ClipboardList size={19}/></div><ul className="principles"><li>Una sola fuente de verdad en PostgreSQL.</li><li>Movimientos atómicos y con idempotencia.</li><li>Permisos por rol y almacén (RLS).</li><li>Auditoría inmutable de operaciones.</li><li>SKU conservado como texto, incluidos ceros iniciales.</li></ul></article></div>
        </> : <section className="module-placeholder"><div className="module-icon"><Icon size={30}/></div><span className="eyebrow">MÓDULO WMS 2.0</span><h2>{current.label}</h2><p>El módulo está incluido en la arquitectura de reconstrucción. Sus operaciones se habilitarán conectadas a PostgreSQL; no se habilitan escrituras locales temporales que puedan generar diferencias entre usuarios.</p><div className="module-check"><ShieldCheck size={18}/> Persistencia compartida y permisos obligatorios antes de operar.</div></section>}
        <footer>WMS RANCHILLO <span>·</span> SISTEMA DE GESTIÓN DE ALMACENES</footer>
      </div>
    </section>
    {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} />}
  </main>;
}
