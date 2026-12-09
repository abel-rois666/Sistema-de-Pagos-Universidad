import { useEffect, useState } from 'react';
import { consultarFirmantesEscolares, type FirmanteEscolar } from '../services/firmantesEscolaresService';

export function useFirmanteEscolar(habilitado = true) {
  const [opciones, setOpciones] = useState<FirmanteEscolar[]>([]);
  const [id, seleccionar] = useState('');
  const [cargando, setCargando] = useState(habilitado);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!habilitado) return;
    const controlador = new AbortController();
    setCargando(true);
    setError(false);
    consultarFirmantesEscolares(controlador.signal).then(firmantes => {
      if (controlador.signal.aborted) return;
      setOpciones(firmantes);
      seleccionar(anterior => firmantes.some(firmante => firmante.id === anterior)
        ? anterior : firmantes.length === 1 ? firmantes[0].id : '');
    }).catch(() => {
      if (!controlador.signal.aborted) setError(true);
    }).finally(() => {
      if (!controlador.signal.aborted) setCargando(false);
    });
    return () => controlador.abort();
  }, [habilitado, intento]);

  const firmante = habilitado && !cargando && !error ? opciones.find(opcion => opcion.id === id) : undefined;
  return { opciones, firmante, cargando, error, seleccionar, reintentar: () => setIntento(valor => valor + 1) };
}
