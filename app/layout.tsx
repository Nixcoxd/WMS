import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'WMS RANCHILLO', description: 'Gestión integral de inventario y operaciones de bodega' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="es"><body>{children}</body></html>; }
