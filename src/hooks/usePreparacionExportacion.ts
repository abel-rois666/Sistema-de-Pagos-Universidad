import { useRef, useState } from 'react';

export function usePreparacionExportacion() {
  const activos = useRef(new Set<string>());
  const [pendientes, setPendientes] = useState<ReadonlySet<string>>(new Set());

  function reservar(uid: string, cupo = Infinity) {
    if (activos.current.has(uid)) return 'en curso';
    if (activos.current.size >= cupo) return 'sin cupo';
    activos.current.add(uid);
    setPendientes(new Set(activos.current));
    return 'reservado';
  }

  function liberar(uid: string) {
    activos.current.delete(uid);
    setPendientes(new Set(activos.current));
  }

  return { pendientes, reservar, liberar };
}
