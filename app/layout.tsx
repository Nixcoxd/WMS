import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'WMS Ranchillo | Operaciones', description: 'Sistema de gestión de almacenes, inventario y trazabilidad.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body>{children}</body></html>;
}
