import Buscador from '../ui/Buscador';
import SeleccionProgramasExportacion, { etiquetaProgramaExportacion } from '../ui/SeleccionProgramasExportacion';
import { usePreparacionExportacion } from '../../hooks/usePreparacionExportacion';
import ResultadosProgramasExportacion from '../ui/ResultadosProgramasExportacion';
import PasosAsistente from '../ui/PasosAsistente';
import React, { useState, useEffect, useRef } from 'react';
import { supabase, getAppConfig, fetchAllSupabase } from '../../lib/supabase';
import { ChevronRight, FileSpreadsheet, AlertTriangle, ChevronLeft, Settings, Save, ChevronDown, ChevronUp, ShieldCheck, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import { generarLayoutTitulacionDGAIR, TitulacionAlumnoData, TIPOS_ANTECEDENTE_CATALOGO, generateFolioControl, prepararDatosLayoutTitulacion } from '../../utils/titulacionExportUtils';
import type { AppConfig, Empleado } from '../../types';
import { getEntidadInfo, OPCIONES_ENTIDAD_ANTECEDENTE } from '../../titulacion/layoutTitulacion';
import { proponerFechaTerminoAntecedente } from '../../titulacion/layoutTitulosContrato';
import RevisionLayoutTitulacion, {AvisoDatosPropuestosTitulacion, IncidenciasLayoutTitulacion} from './RevisionLayoutTitulacion';
import './layoutTitulacion.css';

const claveResultado = (alumno: { id: string }, programa: { id?: string }) =>
  alumno.id + "_" + programa.id;

export default function WizardLayoutTitulacion() {
  const [paso, setPaso] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const { pendientes, reservar, liberar } = usePreparacionExportacion();
  
  // Búsqueda
  const consultaActual = useRef(0);
  const [busqueda, setBusqueda] = useState('');
  const [alumnosList, setAlumnosList] = useState<any[]>([]);

  // Config Global
  const [configApp, setConfigApp] = useState<AppConfig | null>(null);
  const [firmantes, setFirmantes] = useState<Empleado[]>([]);
  const [firmante1Id, setFirmante1Id] = useState<string>('');
  const [incluirFirmante2, setIncluirFirmante2] = useState(false);
  const [firmante2Id, setFirmante2Id] = useState<string>('');

  // Queue
  const [queue, setQueue] = useState<TitulacionAlumnoData[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [erroresExportacion, setErroresExportacion] = useState<string[]>([]);
  const [datosRevisados, setDatosRevisados] = useState(false);
  const [revisionPendiente, setRevisionPendiente] = useState(false);
  useEffect(()=>{setDatosRevisados(false);setRevisionPendiente(false);},[queue,firmante1Id,firmante2Id,incluirFirmante2]);

  useEffect(() => {
    const loadGlobals = async () => {
      try {
        const config = await getAppConfig();
        setConfigApp(config);

        const { data: fData } = await supabase.from('empleados').select('*').eq('firmante_titulos', true).eq('estatus', 'activo');
        if (fData) {
          setFirmantes(fData as Empleado[]);
          if (fData.length > 0) setFirmante1Id(fData[0].id);
        }
      } catch (err) {
        console.error('Error cargando globales', err);
      }
    };
    loadGlobals();
  }, []);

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
    try {
      // Reemplazar vocales con comodín '_' para simular búsqueda sin acentos en SQL
      const searchPattern = q.replace(/[aeiouáéíóúAEIOUÁÉÍÓÚ]/g, '_');

      const { data, error } = await supabase
        .from('alumnos')
        .select(`
          *,
          alumno_programas(
            id,
            plan_id,
            planes_estudio(*, carrera:carreras(*))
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
      toast.error('Error al buscar alumno: ' + err.message);
    } finally {
      if (numeroConsulta === consultaActual.current) setBuscando(false);
    }
  };

  const alternarPrograma = async (al: any, prog: any) => {
    const uid = claveResultado(al, prog);
    if (pendientes.has(uid)) return;
    const existente = queue.some(q => q.alumno.uid === uid);
    if (existente) {
      removerDeCola(uid);
      return;
    }
    if (!prog?.id || !prog.planes_estudio) {
      toast.error('No se pudo identificar el programa del alumno. Vuelve a consultar.');
      return;
    }
    if (reservar(uid) !== 'reservado') return;
    try {
      const plan = prog.planes_estudio;
      const carrera = plan.carrera;

      // Obtener historial e inscripciones para las fechas
      const { data: inscDataRaw, error: errorHistorial } = await fetchAllSupabase(() => supabase
        .from('inscripciones_academicas')
        .select(`*, ciclo:ciclos_escolares(*), asignatura:asignaturas!inner(*)`)
        .eq('alumno_id', al.id).eq('asignatura.plan_id', plan.id).order('id'));
      if(errorHistorial)throw new Error('No se pudo consultar el historial para proponer las fechas. Reintenta la consulta.');
        
      const inscData = (inscDataRaw || []).filter((i: any) => i.asignatura?.plan_id === plan.id);

      // Obtener ficha de titulación
      const { data: fichaTitulacionData,error:errorFichaTitulacion } = await supabase
        .from('ficha_titulacion')
        .select('*')
        .eq('alumno_id', al.id)
        .eq('alumno_programa_id', prog.id)
        .is('archivado_en', null)
        .order('created_at', { ascending: false })
        .limit(1);

      // Obtener servicio social
      const { data: ssData, error: errorServicioSocial } = await supabase
        .from('servicio_social')
        .select('*')
        .eq('alumno_id', al.id)
        .order('created_at', { ascending: false })
        .limit(1);

      if(errorFichaTitulacion)throw errorFichaTitulacion;
      if(errorServicioSocial)throw new Error('No se pudo comprobar el servicio social. Reintenta la consulta.');
      const fTit = fichaTitulacionData?.[0];
      if(!fTit)throw new Error('No hay ficha de titulación activa asociada al programa seleccionado. Revisa su asociación antes de exportar.');
      const alumnoObj = { ...al, plan, carrera, uid, inscripciones: inscData || [], servicio_social: ssData?.[0], doc_curp: fTit?.doc_curp };

      // Construcción del folio: si existe en ficha_titulacion se respeta, si no, se genera con Libro y Foja si existen
      const defaultFolio = fTit?.folio_control || generateFolioControl(
        carrera?.nivel_educativo,
        carrera?.nombre,
        fTit?.libro,
        fTit?.foja
      );
      
      let defaultIdSS = '';
      const nivel = carrera?.nivel_educativo?.toUpperCase() || '';
      if (['ESPECIALIDAD', 'MAESTRÍA', 'MAESTRIA', 'DOCTORADO'].includes(nivel)) {
        defaultIdSS = '5';
      } else {
        if (ssData?.[0]?.variante_legal === 'ART_52') defaultIdSS = '1';
        else if (ssData?.[0]?.variante_legal === 'ART_55') defaultIdSS = '2';
        else if (ssData?.[0]?.variante_legal === 'ART_91') defaultIdSS = '3';
      }

      const defaultIdAut = plan?.id_autorizacion_reconocimiento?.toString() || '';

      const modalidadTexto = fTit?.modalidad?.toUpperCase() || '';
      let defaultModalidadId = '';
      // Modalidad 1: Tesis o Tesina (ambas requieren examen/réplica ante sínodo)
      if (modalidadTexto.includes('TESIS') || modalidadTexto.includes('TESINA')) {
        defaultModalidadId = '1';
      } else if (modalidadTexto.includes('RENDIMIENTO') || modalidadTexto.includes('PROMEDIO')) {
        defaultModalidadId = '2';
      } else if (modalidadTexto.includes('POSGRADO')) {
        defaultModalidadId = '3';
      } else if (modalidadTexto.includes('EXPERIENCIA LABORAL')) {
        defaultModalidadId = '4';
      } else if (modalidadTexto.includes('CENEVAL')) {
        defaultModalidadId = '5';
      } else if (modalidadTexto.includes('INFORME') || modalidadTexto) {
        defaultModalidadId = '6'; // OTRO
      }

      let defaultIdTipoAnt = '';
      if (nivel === 'DOCTORADO') defaultIdTipoAnt = '1';
      else if (['ESPECIALIDAD', 'MAESTRIA', 'MAESTRÍA'].includes(nivel)) defaultIdTipoAnt = '2';
      else if (nivel === 'LICENCIATURA') defaultIdTipoAnt = '4';

      const defaultIdEntidadAnt = getEntidadInfo(al.estado_escolaridad).id;

      let defFInicioCarrera = '';
      let defFFinCarrera = '';
      if (inscData && inscData.length > 0) {
        const fechasInicio: Date[] = [];
        const fechasFin: Date[] = [];
        inscData.forEach((i: any) => {
          if (i.ciclo) {
            if (i.ciclo.fecha_inicio) fechasInicio.push(new Date(i.ciclo.fecha_inicio + 'T00:00:00'));
            if (i.ciclo.fecha_termino) fechasFin.push(new Date(i.ciclo.fecha_termino + 'T00:00:00'));
          }
        });
        if (fechasInicio.length > 0) defFInicioCarrera = new Date(Math.min(...fechasInicio.map(d => d.getTime()))).toISOString().split('T')[0];
        if (fechasFin.length > 0) defFFinCarrera = new Date(Math.max(...fechasFin.map(d => d.getTime()))).toISOString().split('T')[0];
      }
      const d = new Date();
      const pad = (n: number) => n.toString().padStart(2, '0');
      const defFechaExpedicion = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

      // Precarga de fecha examen vs fecha exencion desde ficha_titulacion según modalidad
      const defFechaExamen = defaultModalidadId === '1' ? (fTit?.fecha_examen || '') : '';
      const defFechaExencion = defaultModalidadId !== '1' && defaultModalidadId !== '' ? (fTit?.fecha_exencion || '') : '';

      const newItem: TitulacionAlumnoData = {
        alumno: alumnoObj,
        configuracion: {
          correo: al.email || '',
          modalidad_id: defaultModalidadId,
          fecha_examen: defFechaExamen,
          fecha_exencion: defFechaExencion,
          antecedente_inicio: '',
          antecedente_fin: proponerFechaTerminoAntecedente(al.fecha_terminacion_procedencia),
          cedula_especialidad: '',
          folio_control: defaultFolio,
          id_autorizacion: defaultIdAut,
          fundamento_legal_ss: defaultIdSS,
          escuela_procedencia: al.escuela_procedencia || '',
          id_tipo_antecedente: defaultIdTipoAnt,
          entidad_federativa_antecedente: defaultIdEntidadAnt,
          fecha_inicio_carrera: defFInicioCarrera,
          fecha_termino_carrera: defFFinCarrera,
          fecha_expedicion: defFechaExpedicion
        }
      };

      setQueue(prev => prev.some(q => q.alumno.uid === uid) ? prev : [...prev, newItem]);
    } catch (err: any) {
      toast.error(al.nombre_completo + ' · ' + err.message);
    } finally {
      liberar(uid);
    }
  };

  const removerDeCola = (uid: string) => {
    setQueue(prev => prev.filter(q => q.alumno.uid !== uid));
    if (expandedId === uid) setExpandedId(null);
  };

  const updateConfig = (uid: string, field: string, value: string) => {
    setErroresExportacion([]);
    setQueue(prev => prev.map(q => {
      if (q.alumno.uid === uid) {
        const nextCfg = { ...q.configuracion, [field]: value };
        // Exclusión mutua según modalidad: 1 (Tesis/Tesina) usa fecha_examen, otras usan fecha_exencion
        if (field === 'modalidad_id') {
          if (value === '1') {
            nextCfg.fecha_exencion = '';
          } else if (value !== '') {
            nextCfg.fecha_examen = '';
          }
        }
        return { ...q, configuracion: nextCfg };
      }
      return q;
    }));
  };

  const handleValidarCurp = async (uid: string) => {
    const item = queue.find(q => q.alumno.uid === uid);
    if (!item) return;

    const curpInput = (item.alumno.curp || '').toUpperCase().trim();
    if (curpInput.length !== 18) {
      toast.error('La CURP debe tener exactamente 18 caracteres antes de validar.');
      return;
    }

    const apiKey = import.meta.env.VITE_RAPIDAPI_CURP_KEY as string | undefined;
    if (!apiKey || apiKey === 'TU_API_KEY_AQUI') {
      toast.error('Configura VITE_RAPIDAPI_CURP_KEY en el archivo .env para usar esta función.');
      return;
    }

    const normStr = (s: string) =>
      (s ?? '').toUpperCase().replace(/Ñ/g, 'X').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');

    await toast.promise(
      (async () => {
        const HOST = 'curp-mexico1.p.rapidapi.com';
        const res = await fetch(`https://${HOST}/porCurp/${encodeURIComponent(curpInput)}`, {
          method: 'GET',
          headers: { 'x-rapidapi-host': HOST, 'x-rapidapi-key': apiKey, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) throw new Error('HTTP Error');
        const data = await res.json();
        const esErrorRENAPO = data?.error === true || (typeof data?.message === 'string' && data.message.toLowerCase().includes('no encontr'));
        if (esErrorRENAPO) throw new Error('no_encontrada');

        const curpOficial = (data?.curp ?? data?.data?.curp ?? data?.result?.curp ?? data?.CURP)?.toString().toUpperCase();

        if (curpOficial && curpOficial.length === 18) {
          setQueue(prev => prev.map(q => q.alumno.uid === uid ? { ...q, alumno: { ...q.alumno, curp: curpOficial, doc_curp: 'APROBADO' } } : q));
          return;
        }

        const ap1API = data?.primerApellido ?? data?.apellidoPaterno ?? data?.data?.primerApellido ?? '';
        const nombreAPI = data?.nombres ?? data?.nombre ?? data?.data?.nombres ?? '';

        const ap1Local = normStr(item.alumno.apellido_paterno ?? '').slice(0, 5);
        const ap1Remote = normStr(ap1API).slice(0, 5);
        const nomLocal = normStr(item.alumno.nombres ?? '').slice(0, 3);
        const nomRemote = normStr(nombreAPI).slice(0, 3);

        const coincideBase = !curpOficial || normStr(curpInput.slice(0, 16)) === normStr(curpOficial.slice(0, 16));
        if (curpOficial && !coincideBase) throw new Error('no_coincide');
        if ((ap1API || nombreAPI) && ap1Local !== ap1Remote && nomLocal !== nomRemote) throw new Error('no_coincide');

        setQueue(prev => prev.map(q => q.alumno.uid === uid ? { ...q, alumno: { ...q.alumno, doc_curp: 'APROBADO' } } : q));
      })(),
      {
        loading: 'Consultando RENAPO...',
        success: 'CURP verificada correctamente',
        error: (err: any) => err.message === 'no_encontrada' ? 'CURP no existe en RENAPO' : 'Los datos no coinciden'
      }
    );
  };

  const handleExportar = async () => {
    if (!configApp) return toast.error('Falta configuración de la app.');
    if (!firmante1Id) return toast.error('Debe seleccionar el Firmante 1.');
    
    const f1 = firmantes.find(f => f.id === firmante1Id);
    let f2 = null;
    if (incluirFirmante2) {
      if (!firmante2Id) return toast.error('Debe seleccionar el Firmante 2.');
      f2 = firmantes.find(f => f.id === firmante2Id);
    }

    try {
      if(!f1 || (incluirFirmante2 && !f2)) throw new Error('Vuelve a seleccionar los firmantes disponibles.');
      prepararDatosLayoutTitulacion(queue,configApp,f1,f2);
      setErroresExportacion([]);
    } catch(error) {
      setRevisionPendiente(false);
      setErroresExportacion((error instanceof Error ? error.message : 'Revisa los datos del lote.').split('\n'));
      toast.error('Revisa los datos indicados antes de exportar. La captura se conserva.');
      return;
    }
    if(!datosRevisados){setRevisionPendiente(true);return;}
    try {
      setLoading(true);
      await generarLayoutTitulacionDGAIR(queue, configApp, f1!, f2);
      toast.success('Layout generado con éxito.');
    } catch (err: any) {
      toast.error('Error al generar Excel: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="layout-titulos p-4 sm:p-6 max-w-[1400px] mx-auto space-y-6">
      
      <div className="border-b border-[var(--ui-borde)] pb-4">
        <div className="flex items-center gap-3">
          <FileSpreadsheet size={24} className="ui-enlace shrink-0" aria-hidden="true" />
          <div>
            <h1 className="ui-titulo text-[var(--ui-texto)]">Exportar títulos</h1>
            <p className="ui-texto-secundario text-sm">Genera el archivo oficial de títulos.</p>
          </div>
        </div>
      </div>

      <PasosAsistente paso={paso} etapas={["Seleccionar alumnos", "Elegir firmantes", "Revisar y exportar"]} />

      {/* PASO 1 */}
      {paso === 1 && (
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <Buscador etiqueta="Buscar alumno" placeholder="Buscar alumno para titular..."
              valor={busqueda} consultando={buscando} onChange={valor => {
                consultaActual.current++;
                setAlumnosList([]);
                setBusqueda(valor);
              }} />
            {alumnosList.length > 0 && (
              <ResultadosProgramasExportacion
                alumnos={alumnosList}
                estado={(alumno, programa) => {
                  const id = claveResultado(alumno, programa);
                  if (pendientes.has(id)) return 'preparando';
                  return queue.some(q => q.alumno.uid === id) ? 'seleccionado' : 'disponible';
                }}
                onCambiarSeleccion={alternarPrograma}
              />
            )}
          </div>
          <SeleccionProgramasExportacion
            seleccion={queue.map(q => ({
              id: q.alumno.uid,
              nombre: q.alumno.nombre_completo,
              matricula: q.alumno.matricula,
              programa: etiquetaProgramaExportacion(q.alumno.plan),
            }))}
            pendientes={pendientes.size}
            accion="Elegir firmantes"
            onQuitar={removerDeCola}
            onContinuar={() => setPaso(2)}
          />
        </div>
      )}

      {/* PASO 2 */}
      {paso === 2 && (
        <div className="max-w-2xl mx-auto bg-white dark:bg-[#1c2228] p-4 sm:p-8 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-6">Selección de Firmantes</h2>
          
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2" htmlFor="firmante-layout-1">Firmante 1 (Obligatorio)</label>
              <select id="firmante-layout-1" value={firmante1Id} onChange={e => setFirmante1Id(e.target.value)} className="w-full p-3 border border-gray-300 dark:border-gray-700 rounded-xl bg-gray-50 dark:bg-[#181e25] focus:ring-2 focus:ring-[#1456f0]">
                <option value="" disabled>Seleccionar...</option>
                {firmantes.map(f => <option key={f.id} value={f.id}>{f.nombres} {f.apellido_paterno} - {f.puesto}</option>)}
              </select>
            </div>

            <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
              <label className="flex items-center gap-3 cursor-pointer mb-4">
                <input type="checkbox" checked={incluirFirmante2} onChange={e => { setIncluirFirmante2(e.target.checked); if (!e.target.checked) setFirmante2Id(''); }} className="w-5 h-5 text-[#1456f0] rounded focus:ring-[#1456f0]" />
                <span className="font-bold text-gray-900 dark:text-white">¿Incluir un segundo firmante?</span>
              </label>

              {incluirFirmante2 && (
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2" htmlFor="firmante-layout-2">Firmante 2</label>
                  <select id="firmante-layout-2" value={firmante2Id} onChange={e => setFirmante2Id(e.target.value)} className="w-full p-3 border border-gray-300 dark:border-gray-700 rounded-xl bg-gray-50 dark:bg-[#181e25] focus:ring-2 focus:ring-[#1456f0]">
                    <option value="" disabled>Seleccionar...</option>
                    {firmantes.map(f => <option key={f.id} value={f.id}>{f.nombres} {f.apellido_paterno} - {f.puesto}</option>)}
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <button onClick={() => setPaso(1)} className="ui-boton ui-boton-secundario">Atrás</button>
            <button onClick={() => { if(!firmante1Id) return toast.error('Selecciona el Firmante 1'); if(incluirFirmante2 && !firmante2Id) return toast.error('Selecciona el Firmante 2'); if(!expandedId) setExpandedId(queue[0]?.alumno.uid || null); setPaso(3); }} className="ui-boton ui-boton-primario">Revisar datos <ChevronRight size={18}/></button>
          </div>
        </div>
      )}

      {/* PASO 3 */}
      {paso === 3 && (
        <div className="space-y-6">
          <AvisoDatosPropuestosTitulacion/>
          <IncidenciasLayoutTitulacion errores={erroresExportacion}/>
          <div className="flex flex-wrap gap-3 items-center justify-between bg-white dark:bg-[#1c2228] p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
            <button onClick={() => setPaso(2)} className="ui-boton ui-boton-secundario">
              <ChevronLeft size={16}/> Volver a Firmantes
            </button>
            <p className="text-sm text-gray-600 dark:text-gray-300">Revisa {queue.length===1?'el registro':`los ${queue.length} registros`} del lote antes de exportar.</p>
          </div>

          <div className="space-y-4">
            {queue.map((item) => {
              const isExpanded = expandedId === item.alumno.uid;
              const hasErrors = !item.configuracion.modalidad_id || !item.configuracion.entidad_federativa_antecedente;
              const fechaAntecedenteId = `layout-${item.alumno.uid}-antecedente_fin`;
              const entidadAntecedenteId = `layout-${item.alumno.uid}-entidad_federativa_antecedente`;
              const fechaTomadaDeFicha = item.configuracion.antecedente_fin &&
                item.configuracion.antecedente_fin === item.alumno.fecha_terminacion_procedencia;
              
              return (
                <div key={item.alumno.uid} className={`bg-white dark:bg-[#1c2228] rounded-xl border transition-all overflow-hidden ${hasErrors ? 'border-orange-300 dark:border-orange-800/50' : 'border-gray-200 dark:border-gray-700'}`}>
                  <button type="button" aria-expanded={isExpanded} aria-controls={`layout-${item.alumno.uid}-datos`} className={`w-full text-left p-4 flex flex-wrap gap-4 items-center justify-between cursor-pointer ${hasErrors ? 'bg-orange-50/50 dark:bg-orange-900/10' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}`} onClick={() => setExpandedId(isExpanded ? null : item.alumno.uid)}>
                    <span className="flex min-w-0 items-center gap-3">
                      {hasErrors && <AlertTriangle className="text-orange-500 w-5 h-5" />}
                      <span className="min-w-0">
                        <span className="block font-bold text-gray-900 dark:text-white">{item.alumno.nombre_completo}</span>
                        <span className="block text-sm text-gray-500">{item.alumno.matricula} • {item.alumno.carrera?.nivel_educativo} en {item.alumno.carrera?.nombre}</span>
                      </span>
                    </span>
                    {isExpanded ? <ChevronUp className="text-gray-400"/> : <ChevronDown className="text-gray-400"/>}
                  </button>

                  {isExpanded && (
                    <div id={`layout-${item.alumno.uid}-datos`} className="p-4 sm:p-6 border-t border-gray-100 dark:border-gray-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 bg-gray-50/50 dark:bg-[#181e25]">
                      
                      {/* Fila 1 */}
                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-folio_control`} className="block text-xs font-bold text-gray-500 mb-1">Folio de Control</label>
                        <input type="text" id={`layout-${item.alumno.uid}-folio_control`} value={item.configuracion.folio_control} onChange={e => updateConfig(item.alumno.uid, 'folio_control', e.target.value)} className="w-full p-2 text-sm font-mono border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228] uppercase" />
                      </div>

                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-correo`} className="block text-xs font-bold text-gray-500 mb-1">Correo Electrónico</label>
                        <input type="email" id={`layout-${item.alumno.uid}-correo`} value={item.configuracion.correo} onChange={e => updateConfig(item.alumno.uid, 'correo', e.target.value.toLowerCase())} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228] lowercase" />
                      </div>

                      <div className="md:col-span-2 lg:col-span-1">
                        <label className="block text-xs font-bold text-gray-500 mb-1" htmlFor={`layout-${item.alumno.uid}-curp`}>CURP Oficial</label>
                        <div className="flex items-center gap-2">
                          <input id={`layout-${item.alumno.uid}-curp`} type="text" readOnly value={item.alumno.curp || ''} className="w-full p-2 text-sm font-mono border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-100 dark:bg-[#151a1f] uppercase text-gray-500" />
                          {item.alumno.doc_curp === 'APROBADO' ? (
                            <div title="CURP Validada en RENAPO" className="flex items-center justify-center text-emerald-600 bg-emerald-100 dark:bg-emerald-900/30 w-10 h-10 rounded-lg shrink-0 cursor-default">
                              <ShieldCheck size={20} />
                            </div>
                          ) : (
                            <button title="Verificar en RENAPO" onClick={() => handleValidarCurp(item.alumno.uid)} className="flex items-center justify-center text-white bg-[#1456f0] hover:bg-blue-600 w-10 h-10 rounded-lg shrink-0 transition-colors">
                              <ShieldAlert size={20} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-modalidad_id`} className="block text-xs font-bold text-gray-500 mb-1">Modalidad de Titulación <span className="text-red-500">*</span></label>
                        <select id={`layout-${item.alumno.uid}-modalidad_id`} value={item.configuracion.modalidad_id} onChange={e => updateConfig(item.alumno.uid, 'modalidad_id', e.target.value)} className={`w-full p-2 text-sm border rounded-lg bg-white dark:bg-[#1c2228] ${!item.configuracion.modalidad_id ? 'border-orange-400' : 'border-gray-300 dark:border-gray-700'}`}>
                          <option value="">(SIN SELECCIONAR)</option>
                          <option value="1">1 - POR TESIS</option>
                          <option value="2">2 - POR PROMEDIO</option>
                          <option value="3">3 - POR ESTUDIOS DE POSGRADOS</option>
                          <option value="4">4 - POR EXPERIENCIA LABORAL</option>
                          <option value="5">5 - POR CENEVAL</option>
                          <option value="6">6 - OTRO</option>
                        </select>
                      </div>

                      {/* Fechas Cronológicas */}
                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-antecedente_inicio`} className="block text-xs font-bold text-gray-500 mb-1">Fecha Inicio Antecedente (Opcional)</label>
                        <input type="date" id={`layout-${item.alumno.uid}-antecedente_inicio`} value={item.configuracion.antecedente_inicio} onChange={e => updateConfig(item.alumno.uid, 'antecedente_inicio', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228]" />
                      </div>

                      <div>
                        <label htmlFor={fechaAntecedenteId} className="block text-xs font-bold text-gray-500 mb-1">Fecha de término del antecedente <span aria-hidden="true" className="text-red-500">*</span></label>
                        <input
                          type="date"
                          id={fechaAntecedenteId}
                          value={item.configuracion.antecedente_fin}
                          onChange={e => updateConfig(item.alumno.uid, 'antecedente_fin', e.target.value)}
                          className="ui-campo w-full"
                          required
                          aria-describedby={`${fechaAntecedenteId}-ayuda`}
                        />
                        <p id={`${fechaAntecedenteId}-ayuda`} className="mt-1 text-xs leading-relaxed ui-texto-secundario">
                          {fechaTomadaDeFicha
                            ? 'Tomada de Escolaridad de procedencia. Puedes corregirla para este archivo.'
                            : item.configuracion.antecedente_fin
                              ? 'Esta fecha se usará en el archivo.'
                              : 'Captura la fecha del documento del antecedente.'}
                        </p>
                      </div>

                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-fecha_inicio_carrera`} className="block text-xs font-bold text-gray-500 mb-1">Fecha Inicio de Carrera <span className="text-red-500">*</span></label>
                        <input type="date" id={`layout-${item.alumno.uid}-fecha_inicio_carrera`} value={item.configuracion.fecha_inicio_carrera} onChange={e => updateConfig(item.alumno.uid, 'fecha_inicio_carrera', e.target.value)} className={`w-full p-2 text-sm border rounded-lg bg-white dark:bg-[#1c2228] ${!item.configuracion.fecha_inicio_carrera ? 'border-orange-400' : 'border-gray-300 dark:border-gray-700'}`} />
                      </div>

                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-fecha_termino_carrera`} className="block text-xs font-bold text-gray-500 mb-1">Fecha Término de Carrera <span className="text-red-500">*</span></label>
                        <input type="date" id={`layout-${item.alumno.uid}-fecha_termino_carrera`} value={item.configuracion.fecha_termino_carrera} onChange={e => updateConfig(item.alumno.uid, 'fecha_termino_carrera', e.target.value)} className={`w-full p-2 text-sm border rounded-lg bg-white dark:bg-[#1c2228] ${!item.configuracion.fecha_termino_carrera ? 'border-orange-400' : 'border-gray-300 dark:border-gray-700'}`} />
                      </div>

                      {item.configuracion.modalidad_id === '1' ? (
                        <div>
                          <label htmlFor={`layout-${item.alumno.uid}-fecha_examen`} className="block text-xs font-bold text-gray-500 mb-1">
                            Fecha Examen Profesional <span className="text-red-500">*</span>
                            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-normal ml-1">(Tesis / Tesina con sínodo)</span>
                          </label>
                          <input type="date" id={`layout-${item.alumno.uid}-fecha_examen`} value={item.configuracion.fecha_examen} onChange={e => updateConfig(item.alumno.uid, 'fecha_examen', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228]" />
                        </div>
                      ) : item.configuracion.modalidad_id !== '' ? (
                        <div>
                          <label htmlFor={`layout-${item.alumno.uid}-fecha_exencion`} className="block text-xs font-bold text-gray-500 mb-1">
                            Fecha Exención de Examen <span className="text-red-500">*</span>
                            <span className="text-[10px] text-purple-600 dark:text-purple-400 font-normal ml-1">(Protocolo sin réplica)</span>
                          </label>
                          <input type="date" id={`layout-${item.alumno.uid}-fecha_exencion`} value={item.configuracion.fecha_exencion} onChange={e => updateConfig(item.alumno.uid, 'fecha_exencion', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228]" />
                        </div>
                      ) : <div />}

                      <div>
                        <label htmlFor={`layout-${item.alumno.uid}-fecha_expedicion`} className="block text-xs font-bold text-gray-500 mb-1">Fecha de Expedición <span className="text-red-500">*</span></label>
                        <input type="date" id={`layout-${item.alumno.uid}-fecha_expedicion`} value={item.configuracion.fecha_expedicion} onChange={e => updateConfig(item.alumno.uid, 'fecha_expedicion', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228]" />
                      </div>

                      {(
                        <>
                          <div className="md:col-span-2">
                            <label htmlFor={`layout-${item.alumno.uid}-escuela_procedencia`} className="block text-xs font-bold text-gray-500 mb-1">Institución de Procedencia</label>
                            <input type="text" id={`layout-${item.alumno.uid}-escuela_procedencia`} value={item.configuracion.escuela_procedencia} onChange={e => updateConfig(item.alumno.uid, 'escuela_procedencia', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228] uppercase" placeholder="Ej. UNIVERSIDAD NACIONAL AUTONOMA DE MÉXICO" />
                          </div>
                          {['ESPECIALIDAD','MAESTRÍA','MAESTRIA','DOCTORADO'].includes((item.alumno.carrera?.nivel_educativo||'').toUpperCase()) && <div>
                            <label htmlFor={`layout-${item.alumno.uid}-cedula_especialidad`} className="block text-xs font-bold text-gray-500 mb-1">Cédula Profesional Antecedente (Obligatorio)</label>
                            <input type="text" id={`layout-${item.alumno.uid}-cedula_especialidad`} value={item.configuracion.cedula_especialidad} onChange={e => updateConfig(item.alumno.uid, 'cedula_especialidad', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228]" placeholder="Núm. de Cédula" />
                          </div>}
                          <div>
                            <label htmlFor={`layout-${item.alumno.uid}-id_tipo_antecedente`} className="block text-xs font-bold text-gray-500 mb-1">Tipo de Antecedente</label>
                            <select id={`layout-${item.alumno.uid}-id_tipo_antecedente`} value={item.configuracion.id_tipo_antecedente} onChange={e => updateConfig(item.alumno.uid, 'id_tipo_antecedente', e.target.value)} className="w-full p-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#1c2228]">
                              <option value="">(SIN SELECCIONAR)</option>
                              {Object.entries(TIPOS_ANTECEDENTE_CATALOGO).map(([id, nombre]) => (
                                <option key={id} value={id}>{id} - {nombre}</option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-2">
                            <label htmlFor={entidadAntecedenteId} className="block text-xs font-bold text-gray-500 mb-1">Entidad federativa del antecedente <span aria-hidden="true" className="text-red-500">*</span></label>
                            <select id={entidadAntecedenteId} value={item.configuracion.entidad_federativa_antecedente} onChange={e => updateConfig(item.alumno.uid, 'entidad_federativa_antecedente', e.target.value)} className="ui-campo w-full" required aria-describedby={!item.configuracion.entidad_federativa_antecedente ? `${entidadAntecedenteId}-ayuda` : undefined}>
                              <option value="" disabled>Selecciona una entidad</option>
                              {OPCIONES_ENTIDAD_ANTECEDENTE.map(e => (
                                <option key={e.id} value={e.id}>{e.id} - {e.nombre}</option>
                              ))}
                            </select>
                            {!item.configuracion.entidad_federativa_antecedente && (
                              <p id={`${entidadAntecedenteId}-ayuda`} className="mt-1 text-xs leading-relaxed ui-texto-secundario">
                                {item.alumno.estado_escolaridad
                                  ? 'El estado de escolaridad registrado requiere revisión. Selecciona la entidad que figura en el antecedente.'
                                  : 'Selecciona la entidad que figura en el antecedente.'}
                              </p>
                            )}
                          </div>
                        </>
                      )}

                      {/* Fila 3: Autorización y SS */}
                      <div className="md:col-span-2">
                        <label htmlFor={`layout-${item.alumno.uid}-fundamento_legal_ss`} className="block text-xs font-bold text-gray-500 mb-1">Fundamento Legal Servicio Social</label>
                        <select id={`layout-${item.alumno.uid}-fundamento_legal_ss`} value={item.configuracion.fundamento_legal_ss} onChange={e => updateConfig(item.alumno.uid, 'fundamento_legal_ss', e.target.value)} className={`w-full p-2 text-sm border rounded-lg bg-white dark:bg-[#1c2228] truncate ${!item.configuracion.fundamento_legal_ss ? 'border-orange-400' : 'border-gray-300 dark:border-gray-700'}`}>
                          <option value="">(SIN SELECCIONAR)</option>
                          <option value="1">1 - ART. 52 LRART. 5 CONST</option>
                          <option value="2">2 - ART. 55 LRART. 5 CONST</option>
                          <option value="3">3 - ART. 91 RLRART. 5 CONST</option>
                          <option value="4">4 - ART. 10 REGLAMENTO PARA LA PRESTACIÓN DEL SERVICIO SOCIAL...</option>
                          <option value="5">5 - NO APLICA</option>
                        </select>
                      </div>

                      {/* Warnings de Datos Base */}
                      <div className="col-span-1 md:col-span-2 lg:col-span-3 space-y-2 mt-2">
                        {item.alumno.carrera?.nivel_educativo === 'LICENCIATURA' && item.alumno.servicio_social?.estatus === 'LIBERADO' && !item.alumno.servicio_social?.variante_legal && (
                          <div className="text-xs text-orange-600 dark:text-orange-400 font-bold flex items-center gap-1">
                            <AlertTriangle size={14}/> Falta variante legal de Servicio Social en la base de datos. Quedará vacío.
                          </div>
                        )}
                      </div>

                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <RevisionLayoutTitulacion revisado={datosRevisados} onRevisar={valor=>{setDatosRevisados(valor);setRevisionPendiente(false);}} cantidad={queue.length} busy={loading} pendiente={revisionPendiente}>
            <button onClick={handleExportar} disabled={loading} className="ui-boton ui-boton-primario shrink-0">
              <Save size={18}/> Exportar Excel
            </button>
          </RevisionLayoutTitulacion>
        </div>
      )}

    </div>
  );
}
