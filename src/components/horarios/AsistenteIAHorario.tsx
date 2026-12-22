import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BrainCircuit, CheckCircle2, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useBusquedaHorario } from '../../hooks/useBusquedaHorario';
import type { ResultadoAsignacionAutomatica } from '../../horarios/asignacionAutomatica';
import { construirEnsayoLiberacionLocal, construirEnsayoMinimosCombinados, construirEscenarioAsesoriaHorario, crearContextoAsesoriaHorario, tituloAccionAsesoria,
  type EscenarioAsesoriaHorario, type EstadoAsesoriaHorario, type SugerenciaAsesoriaHorario } from '../../horarios/asesoriaIA';
import { solicitarAsesoriaHorario } from '../../horarios/asesoriaIAService';
import type { ResultadoOptimizacionHorario } from '../../horarios/optimizacionHorario';
import type { EntradaHorario, IncidenciaHorario, SesionHorario } from '../../horarios/types';
import { diagnosticarElegibilidadHorario } from '../../horarios/diagnosticoAsesoriaHorario';
import DiagnosticoDocenteAsesoria from './DiagnosticoDocenteAsesoria';
import ResultadoAsesoriaHorario from './ResultadoAsesoriaHorario';

type ResultadoEnsayo = ResultadoAsignacionAutomatica | ResultadoOptimizacionHorario;
type Fase = 'inactivo' | 'consultando' | 'probando' | 'listo';
interface Ensayo {
  titulo: string;
  sugerencia?: SugerenciaAsesoriaHorario;
  escenario: EscenarioAsesoriaHorario;
  resultado: ResultadoEnsayo;
}
interface Props {
  entrada: EntradaHorario;
  incidencias: IncidenciaHorario[];
  estado: EstadoAsesoriaHorario;
  base?: { entrada: EntradaHorario; sesiones: SesionHorario[] };
  deshabilitado: boolean;
  onAdoptar: (ensayo: { escenario: EscenarioAsesoriaHorario; resultado: ResultadoEnsayo }) => void;
}

export default function AsistenteIAHorario({ entrada, incidencias, estado, base, deshabilitado, onAdoptar }: Props) {
  const { buscar, cancelar: cancelarBusqueda, buscando, avance } = useBusquedaHorario();
  const [fase, setFase] = useState<Fase>('inactivo');
  const [ensayos, setEnsayos] = useState<Ensayo[]>([]);
  const [error, setError] = useState('');
  const [indice, setIndice] = useState(0);
  const controlador = useRef<AbortController | null>(null);
  const contexto = crearContextoAsesoriaHorario(entrada, incidencias, estado);
  const combinado = construirEnsayoMinimosCombinados(entrada, estado, contexto);
  const ampliado = construirEscenarioAsesoriaHorario(entrada, estado, contexto, 'ampliar_busqueda');
  const diagnostico = diagnosticarElegibilidadHorario(base?.entrada || entrada, estado, incidencias);

  useEffect(() => () => {
    controlador.current?.abort();
    cancelarBusqueda();
  }, []);

  const cancelar = () => {
    controlador.current?.abort();
    cancelarBusqueda();
    setFase(ensayos.length ? 'listo' : 'inactivo');
    toast('Asesoría cancelada; el horario anterior se conservó.');
  };

  const analizar = async (ensayoLocal?: { escenario: EscenarioAsesoriaHorario; titulo: string }) => {
    if (deshabilitado || buscando || fase === 'consultando' || fase === 'probando') return;
    if (!ensayoLocal && !contexto.solicitud.acciones.length) return;
    const consulta = new AbortController();
    controlador.current = consulta;
    setEnsayos([]); setError(''); setIndice(0); setFase(ensayoLocal ? 'probando' : 'consultando');
    try {
      const casos = ensayoLocal ? [{ ...ensayoLocal, sugerencia: undefined }]
        : (await solicitarAsesoriaHorario(contexto.solicitud, consulta.signal)).map(sugerencia => ({
          sugerencia, titulo: tituloAccionAsesoria(sugerencia.accionId, contexto.cargasPorRef, entrada),
          escenario: construirEscenarioAsesoriaHorario(entrada, estado, contexto, sugerencia.accionId),
        }));
      if (consulta.signal.aborted) return;
      setFase('probando');
      for (const [posicion, { escenario, sugerencia, titulo }] of casos.entries()) {
        if (!escenario) continue;
        setIndice(posicion + 1);
        const resultado = await buscar({ modo: estado.modo, politica: estado.politica,
          entrada: escenario.entrada, permitirVacantes: escenario.permitirVacantes,
          permitirNoPreferidas: escenario.permitirNoPreferidas,
          cargasFijas: escenario.cargasFijas, busquedaAmpliada: escenario.busquedaAmpliada });
        if (consulta.signal.aborted) return;
        setEnsayos(actual => [...actual, { sugerencia, titulo, escenario, resultado }]);
      }
      setFase('listo');
    } catch (fallo) {
      if (consulta.signal.aborted || (fallo instanceof Error && fallo.message === 'BUSQUEDA_CANCELADA')) return;
      const mensaje = fallo instanceof Error ? fallo.message : 'No se pudo completar la asesoría.';
      setError(mensaje); setFase('listo'); toast.error(mensaje);
    } finally { if (controlador.current === consulta) controlador.current = null; }
  };

  const enCurso = fase === 'consultando' || fase === 'probando';
  const ensayarLiberacion = (id: string) => {
    const escenario = construirEnsayoLiberacionLocal(entrada, estado, id);
    const item = diagnostico.find(fila => fila.id === id);
    if (escenario && item) void analizar({ escenario, titulo: `Liberar docente fijo · ${item.materia} (${item.grupo})` });
  };
  return <section aria-labelledby="asesoria-ia-titulo"
    className="overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-sm dark:border-teal-900 dark:bg-[#172430]">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-teal-100 bg-teal-50/70 p-5 dark:border-teal-900 dark:bg-teal-950/20">
      <div className="flex min-w-0 items-start gap-3">
        <span className="rounded-xl bg-teal-700 p-2.5 text-white dark:bg-teal-600"><BrainCircuit size={21} aria-hidden="true"/></span>
        <div><h3 id="asesoria-ia-titulo" className="text-lg font-bold">Explorar mejoras del horario</h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">Prueba ajustes desde el diagnóstico o pide sugerencias a Groq. El motor local verifica cada ensayo y solo aplica el resultado que elijas.</p>
        </div>
      </div>
      {enCurso ? <button type="button" onClick={cancelar}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-white dark:border-slate-600 dark:hover:bg-slate-800">
        <X size={16}/> Cancelar asesoría</button>
        : <button type="button" onClick={() => void analizar()}
          disabled={deshabilitado || !contexto.solicitud.acciones.length}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500">
          <Sparkles size={17}/>{fase === 'listo' ? 'Volver a analizar' : 'Analizar con IA'}</button>}
    </div>
    <div className="space-y-4 p-5">
      <DiagnosticoDocenteAsesoria diagnostico={diagnostico} bloqueado={deshabilitado || enCurso}
        onAmpliar={ampliado ? () => void analizar({ escenario: ampliado, titulo: 'Explorar más combinaciones' }) : undefined}
        puedeLiberar={item => item.fijoEnConflicto && (estado.permitirNoPreferidas ? item.alternativas : item.preferidas) > 0}
        onLiberar={ensayarLiberacion}/>
      {combinado && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-suave)] p-4">
        <div>
          <h4 className="font-bold">Prueba combinada de mínimos diarios</h4>
          <p className="text-sm ui-texto-secundario">Grupos {entrada.configuracion.minHorasGrupo ?? 2} → 1 h · Docentes {entrada.configuracion.minHorasDocente ?? 2} → 1 h.</p>
          <p className="mt-1 text-xs ui-texto-secundario">Se prueban juntos en el motor local, sin cambiar el borrador hasta que elijas el resultado.</p>
        </div>
        <button type="button" className="ui-boton ui-boton-secundario" disabled={deshabilitado || enCurso}
          onClick={() => void analizar({ escenario: combinado, titulo: 'Aceptar días de una hora para grupos y docentes' })}>Probar ambos mínimos</button>
      </div>}
      <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-teal-700 dark:text-teal-400"/>
        Los ensayos del diagnóstico se ejecutan en el navegador. Al pulsar «Analizar con IA», se envían a Groq códigos de incidencia, conteos y referencias temporales.</p>
      {!contexto.solicitud.acciones.length && <p className="text-sm text-slate-600 dark:text-slate-300">No hay ajustes compatibles con esta revisión que la IA pueda probar automáticamente.</p>}
      {fase === 'consultando' && <p role="status" className="flex items-center gap-2 text-sm font-medium text-teal-800 dark:text-teal-300"><Loader2 size={16} className="animate-spin"/> Consultando sugerencias…</p>}
      {fase === 'probando' && <p role="status" className="flex items-center gap-2 text-sm font-medium text-teal-800 dark:text-teal-300"><Loader2 size={16} className="animate-spin"/> Probando escenario {indice} · {avance.soluciones} horario(s) completos revisados.</p>}
      {error && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{error}</p>}
      {fase === 'listo' && !ensayos.length && !error && <p className="text-sm text-slate-600 dark:text-slate-300">No hubo sugerencias verificables para esta combinación. Puedes seguir usando el generador y sus controles manuales.</p>}
      {ensayos.length > 0 && <div className="grid gap-3 lg:grid-cols-3">{ensayos.map(({ sugerencia, titulo, escenario, resultado }, posicion) => {
        const mejor = resultado.propuestas[0];
        return <article key={`${titulo}-${posicion}`} className="flex flex-col rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <p className="text-xs font-bold uppercase tracking-wide text-teal-700 dark:text-teal-300">Escenario {posicion + 1} · {mejor ? 'con propuesta completa' : 'sin propuesta completa'}</p>
          <h4 className="mt-1 font-bold text-slate-900 dark:text-slate-100">{titulo}</h4>
          {sugerencia && <>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{sugerencia.motivo}</p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">La IA espera: {sugerencia.efectoEsperado}</p>
          </>}
          {mejor ? <>
            <p className="mt-3 flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={14}/> {resultado.busquedaExhaustiva ? 'Búsqueda exhaustiva' : 'Mejor resultado dentro del límite de búsqueda'}</p>
            <ResultadoAsesoriaHorario propuesta={mejor} criterios={entrada.configuracion} base={base} entradaOriginal={entrada}/>
          </> : <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            {resultado.busquedaExhaustiva ? 'Este ensayo no produjo un horario completo.' : 'Se agotó el límite del ensayo; esto no demuestra imposibilidad.'}</p>}
          <div className="mt-auto pt-4">{mejor && <button type="button" disabled={deshabilitado || enCurso}
            onClick={() => onAdoptar({ escenario, resultado })}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-teal-600 px-3 py-2 text-sm font-bold text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:text-teal-300 dark:hover:bg-teal-950/40">
            Usar este resultado <ArrowRight size={15}/></button>}</div>
        </article>;
      })}</div>}
    </div>
  </section>;
}
