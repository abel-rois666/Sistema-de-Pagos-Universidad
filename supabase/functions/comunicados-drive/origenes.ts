function normalizarOrigen(configurado: string): string | null {
  const origen = configurado.trim().replace(/\/$/, '');
  if (!origen) return null;
  try {
    const url = new URL(origen);
    if (url.origin === origen && (url.protocol === 'https:' || url.protocol === 'http:'))
      return origen;
  } catch {
    // Una configuración inválida no autoriza ningún origen.
  }
  return null;
}

const formatoEstado = /^([A-Za-z0-9_-]{43})(?:\|([^|]+))?$/;

export function configurarOrigenesDrive(principal: string, adicional: string) {
  const origenPrincipal = normalizarOrigen(principal);
  const origenAdicional = normalizarOrigen(adicional);
  const permite = (origen: string): boolean => origen === origenPrincipal || origen === origenAdicional;

  return {
    origenPrincipal,
    permite,
    cabeceras(origen: string | null): Headers {
      const cabeceras = new Headers({
        'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Vary': 'Origin',
        'Cache-Control': 'no-store',
      });
      if (origen !== null && permite(origen)) cabeceras.set('Access-Control-Allow-Origin', origen);
      return cabeceras;
    },
    crearEstado(nonce: string, origen: string | null): string {
      // El formato anterior sigue funcionando cuando el flujo empieza en el origen principal.
      return origen !== null && origen !== origenPrincipal && permite(origen) ? `${nonce}|${origen}` : nonce;
    },
    origenDeEstado(estado: string): string | null {
      const partes = formatoEstado.exec(estado);
      if (!partes) return null;
      const origen = partes[2] ?? origenPrincipal;
      return origen !== null && permite(origen) ? origen : null;
    },
  };
}
