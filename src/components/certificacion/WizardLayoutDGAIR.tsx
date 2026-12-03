import Buscador from '../ui/Buscador';
import { acreditacionesUnicas } from '../../calificaciones/lectura';
import SeleccionProgramasExportacion, { etiquetaProgramaExportacion } from '../ui/SeleccionProgramasExportacion';
import { usePreparacionExportacion } from '../../hooks/usePreparacionExportacion';
import ResultadosProgramasExportacion from '../ui/ResultadosProgramasExportacion';
import PasosAsistente from '../ui/PasosAsistente';
import React, { useState, useEffect, useRef } from 'react';
import { supabase, getAppConfig } from '../../lib/supabase';
import { FileSpreadsheet, AlertTriangle, ChevronLeft, Settings, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { analizarObservacionesDGAIR, AnalisisMateriaDGAIR } from '../../utils/kardexLogicUtils';
import { generarLayoutDGAIR, AlumnoExportData } from '../../utils/certificadosExportUtils';
import type { AppConfig, Empleado } from '../../types';

interface QueueItem {
  uid: string; // Unique ID para la cola (alumno_id + plan_id)
  alumno: any;
  inscripcionesAprobadas: any[];
  analisisDGAIR: AnalisisMateriaDGAIR[];
  totalAsignaturasManual: number;
  tipoCertificacionId: number;
  tipoCertificacionTexto: string;
  avancePorcentaje: number;
}

const MAXIMO_PROGRAMAS = 100;

const claveResultado = (alumno: { id: string }, programa: { plan_id: string }) =>
  alumno.id + "_" + programa.plan_id;

export default function WizardLayoutDGAIR() {
  const [paso, setPaso] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const { pendientes, reservar, liberar } = usePreparacionExportacion();
  const [error, setError] = useState('');

  // Paso 1: Búsqueda
  const consultaActual = useRef(0);
  const [busqueda, setBusqueda] = useState('');
  const [alumnosList, setAlumnosList] = useState<any[]>([]);

  // Config Global
  const [configApp, setConfigApp] = useState<AppConfig | null>(null);
  const [firmantes, setFirmantes] = useState<Empleado[]>([]);
  const [firmanteSelId, setFirmanteSelId] = useState<string>('');
  
  // Cola de Alumnos (Queue)
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueSelId, setQueueSelId] = useState<string>('');

  useEffect(() => {
    // Cargar config general y firmantes al montar
    const loadGlobals = async () => {
      try {
        const config = await getAppConfig();
        setConfigApp(config);

        const { data: fData } = await supabase.from('empleados').select('*').eq('firmante_certificados', true).eq('estatus', 'activo');
        if (fData) {
          setFirmantes(fData as Empleado[]);
          if (fData.length > 0) setFirmanteSelId(fData[0].id);
        }
      } catch (err) {
        console.error('Error cargando globales', err);
      }
    };
    loadGlobals();
  }, []);

  // Búsqueda Dinámica con Debounce
  useEffect(() => {
    const numeroConsulta = ++consultaActual.current;
    if (busqueda.trim().length < 3) { setAlumnosList([]); setBuscando(false); }
    const delayDebounceFn = setTimeout(() => {
      if (busqueda.trim().length >= 3) {
        void buscarAlumnoDinamico(busqueda.trim(), numeroConsulta);
      } else if (busqueda.trim().length === 0) {
        setAlumnosList([]);
      }
    }, 400);

    return () => { clearTimeout(delayDebounceFn); consultaActual.current++; };
  }, [busqueda]);

  const buscarAlumnoDinamico = async (q: string, numeroConsulta: number) => {
    setBuscando(true);
    setError('');
    try {
      // Reemplazar vocales con comodín '_' para simular búsqueda sin acentos en SQL
      const searchPattern = q.replace(/[aeiouáéíóúAEIOUÁÉÍÓÚ]/g, '_');

      const { data, error } = await supabase
        .from('alumnos')
        .select(`
          *,
          alumno_programas(
            plan_id,
            planes_estudio(*,
              carrera:carreras(*)
            )
          )
        `)
        .or(`matricula.ilike.%${searchPattern}%,nombre_completo.ilike.%${searchPattern}%`)
        .order('nombre_completo')
        .order('id')
        .limit(150);
      
      if (numeroConsulta !== consultaActual.current) return;
      if (error) throw error;
      setAlumnosList(data || []);
    } catch (err: any) {
      if (numeroConsulta !== consultaActual.current) return;
      setError('Error al buscar alumno: ' + err.message);
    } finally {
      if (numeroConsulta === consultaActual.current) setBuscando(false);
    }
  };

  const calcularAvanceTipo = (aprobadas: number, total: number) => {
    let pct = 0;
    if (total > 0) {
      pct = (aprobadas / total) * 100;
      if (pct > 100) pct = 100;
    }
    
    return {
      pct,
      tipoId: pct >= 100 ? 79 : 80,
      tipoTxt: pct >= 100 ? 'TOTAL' : 'PARCIAL'
    };
  };

  const alternarPrograma = async (al: any, prog: any) => {
    const uid = claveResultado(al, prog);
    if (pendientes.has(uid)) return;
    const existente = queue.some(q => q.uid === uid);
    if (existente) {
      removerDeCola(uid);
      return;
    }
    if (!prog?.plan_id || !prog.planes_estudio) {
      setError('El alumno no tiene un plan de estudios asignado válido.');
      return;
    }
    const reserva = reservar(uid, MAXIMO_PROGRAMAS - queue.length);
    if (reserva === 'en curso') return;
    if (reserva === 'sin cupo') {
      toast.error('El lote admite un máximo de '+MAXIMO_PROGRAMAS+' programas por archivo.');
      return;
    }
    try {
      setError('');
      const plan = prog.planes_estudio;
      const carrera = plan.carrera;

      const alumnoClonado = { ...al, plan, carrera };

      // Buscar TODAS las materias del alumno QUE PERTENEZCAN AL PLAN SELECCIONADO
      const { data: inscData, error: inscErr } = await supabase
        .from('inscripciones_academicas')
        .select(`*, asignatura:asignaturas!inner(*), ciclo:ciclos_escolares(*)`)
        .eq('alumno_id', al.id)
        .eq('asignatura.plan_id', plan.id);
      
      if (inscErr) throw inscErr;

      // Filtrar las complementarias
      const inscValidas = (inscData || []).filter((insc: any) => 
        !(insc.asignatura?.clasificacion_nombre || '').toUpperCase().includes('COMPLEMENTARI')
      );

      // Calcular total de asignaturas basándonos EXCLUSIVAMENTE en asignaturas ÚNICAS del kardex
      const uniqueAsignaturas = new Set(inscValidas.map((i: any) => i.asignatura_id));
      const totalAsignaturasKardex = uniqueAsignaturas.size;

      // Filtrar las aprobadas de las válidas
      const minAprobatoria = carrera.calificacion_minima_aprobatoria || 6;
      const inscAprobadas = acreditacionesUnicas(inscValidas, minAprobatoria);

      // Ordenar aprobadas por ciclo para pasarlas al analista
      inscAprobadas.sort((a, b) => {
        const cA = a.ciclo?.nombre || '';
        const cB = b.ciclo?.nombre || '';
        return cA.localeCompare(cB);
      });

      const analisis = analizarObservacionesDGAIR(inscAprobadas, { ...plan, carrera });
      const avance = calcularAvanceTipo(inscAprobadas.length, totalAsignaturasKardex);

      const newItem: QueueItem = {
        uid,
        alumno: alumnoClonado,
        inscripcionesAprobadas: inscAprobadas,
        analisisDGAIR: analisis,
        totalAsignaturasManual: totalAsignaturasKardex,
        avancePorcentaje: avance.pct,
        tipoCertificacionId: avance.tipoId,
        tipoCertificacionTexto: avance.tipoTxt
      };

      setQueue(prev => prev.some(q => q.uid === uid) || prev.length >= MAXIMO_PROGRAMAS ? prev : [...prev, newItem]);

    } catch (err: any) {
      toast.error(al.nombre_completo + ' · ' + err.message);
    } finally {
      liberar(uid);
    }
  };

  const removerDeCola = (uid: string) => {
    setQueue(prev => prev.filter(q => q.uid !== uid));
    if (queueSelId === uid) setQueueSelId('');
  };

  const updateQueueItem = (uid: string, updates: Partial<QueueItem>) => {
    setQueue(prev => prev.map(item => {
      if (item.uid === uid) {
        const updated = { ...item, ...updates };
        // Si actualizaron el total manual, recalcular avance
        if (updates.totalAsignaturasManual !== undefined) {
          const av = calcularAvanceTipo(updated.inscripcionesAprobadas.length, updated.totalAsignaturasManual);
          updated.avancePorcentaje = av.pct;
          updated.tipoCertificacionId = av.tipoId;
          updated.tipoCertificacionTexto = av.tipoTxt;
        }
        return updated;
      }
      return item;
    }));
  };

  const handleAnalisisChange = (uid: string, index: number, id_obs: number, txt_obs: string) => {
    setQueue(prev => prev.map(item => {
      if (item.uid === uid) {
        const nuevoAnalisis = [...item.analisisDGAIR];
        nuevoAnalisis[index].id_observacion = id_obs;
        nuevoAnalisis[index].observacion_texto = txt_obs;
        nuevoAnalisis[index].requiereRevision = false;
        return { ...item, analisisDGAIR: nuevoAnalisis };
      }
      return item;
    }));
  };

  const handleGenerarExcelMasivo = async () => {
    if (!configApp) {
      toast.error('Falta configuración de la app.');
      return;
    }
    const responsable = firmantes.find(f => f.id === firmanteSelId);
    if (!responsable) {
      toast.error('Debe seleccionar un firmante.');
      return;
    }
    if (queue.length === 0) {
      toast.error('La cola está vacía.');
      return;
    }

    try {
      setLoading(true);
      const alumnosData: AlumnoExportData[] = queue.map(q => ({
        alumno: q.alumno,
        inscripcionesAnalizadas: q.analisisDGAIR,
        tipoCertificacionId: q.tipoCertificacionId,
        tipoCertificacionTexto: q.tipoCertificacionTexto,
        totalAsignaturasLayout: q.totalAsignaturasManual
      }));

      await generarLayoutDGAIR(alumnosData, configApp, responsable);
      toast.success('Documento generado con éxito.');
    } catch (err: any) {
      toast.error('Error al generar Excel: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const activeItem = queue.find(q => q.uid === queueSelId);

  return (
    <div className="min-w-0 p-4 sm:p-6 max-w-[1400px] mx-auto space-y-6">
      
      <div className="border-b border-[var(--ui-borde)] pb-4">
        <div className="flex items-center gap-3">
          <FileSpreadsheet size={24} className="ui-enlace shrink-0" aria-hidden="true" />
          <div>
            <h1 className="ui-titulo text-[var(--ui-texto)]">Exportar certificados</h1>
            <p className="ui-texto-secundario text-sm">Genera archivos de certificados para DGAIR.</p>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 ui-estado-error rounded-lg flex items-center gap-3">
          <AlertTriangle size={20} />
          <span>{error}</span>
        </div>
      )}

      <PasosAsistente paso={paso} etapas={["Seleccionar alumnos", "Revisar y exportar"]} />

      {/* PASO 1 */}
      {paso === 1 && (
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <Buscador etiqueta="Buscar alumno" placeholder="Buscar alumno por matrícula o nombre completo..."
              valor={busqueda} consultando={buscando} onChange={valor => {
                consultaActual.current++;
                setAlumnosList([]);
                setBusqueda(valor);
              }} />
            {alumnosList.length > 0 && (
              <ResultadosProgramasExportacion
                alumnos={alumnosList}
                mostrarSinPlan
                estado={(alumno, programa) => {
                  const id = claveResultado(alumno, programa);
                  if (pendientes.has(id)) return 'preparando';
                  return queue.some(q => q.uid === id) ? 'seleccionado' : 'disponible';
                }}
                onCambiarSeleccion={alternarPrograma}
              />
            )}
          </div>
          <SeleccionProgramasExportacion
            seleccion={queue.map(q => ({
              id: q.uid,
              nombre: q.alumno.nombre_completo,
              matricula: q.alumno.matricula,
              programa: etiquetaProgramaExportacion(q.alumno.plan),
            }))}
            pendientes={pendientes.size}
            maximo={MAXIMO_PROGRAMAS}
            accion="Revisar selección"
            onQuitar={removerDeCola}
            onContinuar={() => { setQueueSelId(queueSelId || queue[0].uid); setPaso(2); }}
          />
        </div>
      )}

      {/* PASO 2 */}
      {paso === 2 && (
        <div className="space-y-6">
          
          <div className="bg-white dark:bg-[#1c2228] border border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <Settings className="text-gray-400" />
              <div className="min-w-0">
                <label htmlFor="certificados-firmante" className="text-sm font-semibold ui-texto-secundario block mb-1">Firmante autorizado para DGAIR</label>
                <select 
                  id="certificados-firmante"
                  value={firmanteSelId} 
                  onChange={e => setFirmanteSelId(e.target.value)}
                  className="ui-campo w-full"
                >
                  <option value="" disabled>Seleccionar...</option>
                  {firmantes.map(f => (
                    <option key={f.id} value={f.id}>{f.nombres} {f.apellido_paterno} ({f.puesto})</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => setPaso(1)} className="ui-boton ui-boton-secundario">
                <ChevronLeft size={16}/> Volver a la selección
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Lista Lateral de Revisión */}
            <div className="lg:col-span-1 bg-white dark:bg-[#181e25] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden flex flex-col h-[700px]">
              <div className="bg-gray-50 dark:bg-gray-900/50 p-4 border-b border-gray-200 dark:border-gray-800">
                <h3 className="font-bold text-gray-900 dark:text-white">Revisión Individual</h3>
              </div>
              <div className="flex-1 overflow-y-auto">
                {queue.map((q) => {
                  const reqRevision = q.analisisDGAIR.some(a => a.requiereRevision);
                  return (
                    <div 
                      key={q.uid} 
                      onClick={() => setQueueSelId(q.uid)}
                      className={`p-4 border-b border-gray-100 dark:border-gray-800 cursor-pointer transition-colors ${queueSelId === q.uid ? 'bg-blue-50 dark:bg-[#1456f0]/20 border-l-4 border-l-[#1456f0]' : 'hover:bg-gray-50 dark:hover:bg-gray-800 border-l-4 border-l-transparent'}`}
                    >
                      <p className="font-bold text-sm text-gray-900 dark:text-white line-clamp-1">{q.alumno.nombre_completo}</p>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-xs font-medium ui-texto-secundario">{q.tipoCertificacionTexto}</span>
                        {reqRevision && <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse"></span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Panel Principal de Revisión */}
            <div className="lg:col-span-3">
              {activeItem ? (
                <div className="space-y-6">
                  
                  {/* Ficha Resumen */}
                  <div className="bg-white dark:bg-[#1c2228] border border-gray-200 dark:border-gray-700 p-6 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-6 shadow-sm">
                    <div className="col-span-2">
                      <h2 className="text-xl font-bold text-gray-900 dark:text-white">{activeItem.alumno.nombre_completo}</h2>
                      <p className="ui-texto-secundario mt-1">{activeItem.alumno.matricula} • {activeItem.alumno.carrera?.nivel_educativo} en {activeItem.alumno.carrera?.nombre}</p>
                      
                      <div className="mt-6 flex flex-wrap gap-6">
                        <div>
                          <label className="text-xs ui-texto-secundario font-bold block mb-1">Total Asignaturas del Plan</label>
                          <input 
                            type="number" 
                            min="1"
                            className="w-24 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-[#181e25] font-bold text-[#1456f0] focus:ring-2 focus:ring-[#1456f0] outline-none"
                            value={activeItem.totalAsignaturasManual}
                            onChange={(e) => updateQueueItem(activeItem.uid, { totalAsignaturasManual: parseInt(e.target.value) || 0 })}
                          />
                        </div>
                        <div>
                          <label className="text-xs ui-texto-secundario font-bold block mb-1">Tipo de Certificación</label>
                          <select 
                            value={activeItem.tipoCertificacionTexto}
                            onChange={e => {
                              const txt = e.target.value;
                              updateQueueItem(activeItem.uid, { 
                                tipoCertificacionTexto: txt,
                                tipoCertificacionId: txt === 'TOTAL' ? 79 : 80
                              });
                            }}
                            className="w-32 px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-[#181e25] font-bold text-gray-900 dark:text-white focus:ring-[#1456f0]"
                          >
                            <option value="TOTAL">TOTAL</option>
                            <option value="PARCIAL">PARCIAL</option>
                          </select>
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex flex-col justify-center bg-gray-50 dark:bg-[#181e25] rounded-xl p-4 border border-gray-100 dark:border-gray-800">
                      <div className="flex items-center justify-between text-sm mb-2">
                        <span className="font-bold text-gray-600 dark:text-gray-400">Avance Kardex</span>
                        <span className="font-black text-xl text-[#1456f0]">{activeItem.avancePorcentaje.toFixed(1)}%</span>
                      </div>
                      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3">
                        <div className={`h-3 rounded-full ${activeItem.avancePorcentaje >= 100 ? 'bg-emerald-500' : 'bg-[#1456f0]'}`} style={{ width: `${activeItem.avancePorcentaje}%` }}></div>
                      </div>
                      <p className="text-xs text-right mt-2 ui-texto-secundario font-medium">{activeItem.inscripcionesAprobadas.length} de {activeItem.totalAsignaturasManual} asignaturas</p>
                    </div>
                  </div>

                  {/* Tabla Predictiva */}
                  <div className="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-[#181e25] shadow-sm max-h-[500px] overflow-y-auto">
                    {activeItem.analisisDGAIR.some(a => a.requiereRevision) && (
                       <div className="bg-orange-50 dark:bg-orange-900/20 px-4 py-3 border-b border-orange-200 dark:border-orange-700/50 flex items-center gap-2">
                         <AlertTriangle className="text-orange-500 w-5 h-5" />
                         <span className="text-sm font-bold text-orange-700 dark:text-orange-400">Hay inconsistencias de ciclo en este Kardex que requieren revisión manual.</span>
                       </div>
                    )}
                    <table className="w-full text-sm text-left text-gray-500 dark:text-gray-400 relative">
                      <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-[#1c2228] dark:text-gray-300 sticky top-0 z-10 shadow-sm">
                        <tr>
                          <th className="px-4 py-3">Bloque</th>
                          <th className="px-4 py-3">Clave Legado</th>
                          <th className="px-4 py-3">Asignatura</th>
                          <th className="px-4 py-3">Ciclo Lógico</th>
                          <th className="px-4 py-3">Ciclo Real</th>
                          <th className="px-4 py-3">Cal.</th>
                          <th className="px-4 py-3">ID Obs</th>
                          <th className="px-4 py-3">Observación</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeItem.analisisDGAIR.map((fila, index) => {
                          const reqRev = fila.requiereRevision;
                          return (
                            <tr key={fila.materia.id} className={`border-b dark:border-gray-700 ${reqRev ? 'bg-orange-50 dark:bg-orange-900/20' : ''}`}>
                              <td className="px-4 py-2 font-bold">{fila.materia.asignatura?.numero_periodo}</td>
                              <td className="px-4 py-2 text-xs font-mono">{fila.materia.asignatura?.clave_legado}</td>
                              <td className="px-4 py-2">{fila.materia.asignatura?.clave_certificacion} - {fila.materia.asignatura?.nombre}</td>
                              <td className="px-4 py-2 font-medium">{fila.cicloLogico}</td>
                              <td className="px-4 py-2">
                                {fila.materia.ciclo?.nombre}
                                {reqRev && <span className="block text-[10px] font-bold text-orange-600">Revisar</span>}
                              </td>
                              <td className="px-4 py-2 font-medium">{fila.materia.calificacion_final}</td>
                              <td className="px-4 py-2">
                                <select 
                                  className={`w-20 px-2 py-1 border rounded text-xs font-bold ${reqRev ? 'border-orange-300 bg-orange-100 text-orange-800 dark:bg-orange-800 dark:text-white' : 'border-gray-200 dark:bg-[#1c2228] dark:text-white'}`}
                                  value={fila.id_observacion}
                                  onChange={e => handleAnalisisChange(activeItem.uid, index, parseInt(e.target.value), fila.observacion_texto)}
                                >
                                  <option value={100}>100</option>
                                  <option value={75}>75</option>
                                  <option value={71}>71</option>
                                  <option value={74}>74</option>
                                </select>
                              </td>
                              <td className="px-4 py-2">
                                <select 
                                  className={`w-full px-2 py-1 border rounded text-xs font-bold ${reqRev ? 'border-orange-300 bg-orange-100 text-orange-800 dark:bg-orange-800 dark:text-white' : 'border-gray-200 dark:bg-[#1c2228] dark:text-white'}`}
                                  value={fila.observacion_texto}
                                  onChange={e => handleAnalisisChange(activeItem.uid, index, fila.id_observacion, e.target.value)}
                                >
                                  <option value="ORDINARIO">ORDINARIO</option>
                                  <option value="REINGRESO">REINGRESO</option>
                                  <option value="EXAMEN EXTRAORDINARIO">EXAMEN EXTRAORDINARIO</option>
                                  <option value="RECURSAMIENTO">RECURSAMIENTO</option>
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                </div>
              ) : (
                <div className="h-[700px] bg-white dark:bg-[#1c2228] border border-gray-200 dark:border-gray-700 rounded-xl flex items-center justify-center text-gray-400">
                  <p>Selecciona un alumno de la lista lateral para revisar su Kardex.</p>
                </div>
              )}
            </div>
          </div>

          <section aria-label="Exportación del lote" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4">
            <p className="text-sm ui-texto-secundario">Revisa los datos y el firmante antes de exportar.</p>
            <button onClick={handleGenerarExcelMasivo} disabled={loading} className="ui-boton ui-boton-primario"> <Save size={18}/> Exportar Excel ({queue.length}) </button>
          </section>
        </div>
      )}

    </div>
  );
}
