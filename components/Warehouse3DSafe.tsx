'use client';

import dynamic from 'next/dynamic';
import { Component, type ErrorInfo, type ReactNode, useState } from 'react';

const Warehouse3D = dynamic(() => import('./Warehouse3D'), {
  ssr: false,
  loading: () => <section className="warehouse3d" aria-live="polite"><p>Cargando motor 3D de bodega…</p></section>,
});

type BoundaryState = { error: Error | null };

class Warehouse3DErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[WMS][Warehouse3D] Excepción del módulo 3D:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <section className="warehouse3d" role="alert">
          <h2>No se pudo iniciar Bodega 3D</h2>
          <p>El resto del WMS permanece disponible. Detalle técnico:</p>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{this.state.error.message}</pre>
          <button type="button" className="secondary-button" onClick={() => this.setState({ error: null })}>
            Reintentar Bodega 3D
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}

export default function Warehouse3DSafe() {
  return <Warehouse3DErrorBoundary><Warehouse3D /></Warehouse3DErrorBoundary>;
}
