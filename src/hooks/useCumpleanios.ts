import { useCallback, useEffect, useRef, useState } from 'react';
import { obtenerFechaHoyCdmx } from '../cumpleanios/fechas';
import type { FiltrosCumpleanios, RespuestaConsultaCumpleanios } from '../cumpleanios/types';
import { cumpleaniosService } from '../services/cumpleaniosService';

const ENFRIAMIENTO_FOCO_MS = 60_000;

export function crearFiltrosInicialesCumpleanios(): FiltrosCumpleanios {
  const hoy = obtenerFechaHoyCdmx();
  return {
    anio: Number(hoy.slice(0, 4)),
    horizonte: 'MES',
    mes: Number(hoy.slice(5, 7)),
    origen: 'TODOS',
    busqueda: '',
    solo_sin_diseno: false,
    solo_pendiente_envio: false,
    ocultar_pasados: false,
  };
}

export function useCumpleanios(filtros: FiltrosCumpleanios) {
  const [datos, setDatos] = useState<RespuestaConsultaCumpleanios | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const solicitudRef = useRef(0);
  const ultimaCargaRef = useRef(0);

  const cargar = useCallback(async (silencioso = false) => {
    const id = ++solicitudRef.current;
    if (!silencioso) setCargando(true);
    setError(null);
    const res = await cumpleaniosService.consultar(filtros);
    if (id !== solicitudRef.current) return;
    if (res.error) {
      setError(res.error);
    } else {
      setDatos(res.data);
      ultimaCargaRef.current = Date.now();
    }
    setCargando(false);
  }, [filtros]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    const alVolverFoco = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultimaCargaRef.current > ENFRIAMIENTO_FOCO_MS) {
        void cargar(true);
      }
    };
    window.addEventListener('focus', alVolverFoco);
    document.addEventListener('visibilitychange', alVolverFoco);
    return () => {
      window.removeEventListener('focus', alVolverFoco);
      document.removeEventListener('visibilitychange', alVolverFoco);
    };
  }, [cargar]);

  return { datos, cargando, error, recargar: () => cargar(false) };
}
