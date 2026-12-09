import { listarCalendarios, listarEventos } from '../../calendario/service';
import { seleccionarCalendario } from '../../comunicados/preparacion';
import { fetchAllSupabase, supabase } from '../../lib/supabase';
import { numeroGradoInscripcion } from '../../inscripciones/historial';
import {
  compararCiclosDocumento, esOrdinariaDocumento, normalizarDocumento,
  type AlumnoDocumento, type CicloDocumento, type ExpedienteDocumento, type InscripcionDocumento,
  type MateriaDocumento, type ProgramaDocumento,
} from './dominio';

const COLUMNAS_CICLO = 'id,nombre,tipo_periodo,fecha_inicio,fecha_termino' as const;
const COLUMNAS_MATERIA = `id,asignatura_id,ciclo_id,ciclo_legado,calificacion_final,tipo_evaluacion,observaciones,ciclo:ciclos_escolares(${COLUMNAS_CICLO}),asignaturas!inner(plan_id,nombre,clave_legado,creditos,numero_periodo,clasificacion_clave,clasificacion_nombre)` as const;
const TABLA_AUN_NO_INSTALADA = ['PGRST205', '42P01'];

export async function consultarProgramasDocumentos(alumnoId: string, signal: AbortSignal): Promise<ProgramaDocumento[]> {
  const { data, error } = await supabase.from('alumno_programas')
    .select('id,plan_id,estatus,es_vigente,plan:planes_estudio!inner(nombre,clave_legado,tipo_periodo,modalidad,creditos_obligatorios,total_asignaturas,total_periodos,rvoe,fecha_rvoe,carrera:carreras!inner(nombre,clave,nivel_educativo,calificacion_minima_aprobatoria))')
    .eq('alumno_id', alumnoId).order('es_vigente', { ascending: false }).order('id').abortSignal(signal)
    .overrideTypes<ProgramaDocumento[], { merge: false }>();
  if (error) throw new Error('No se pudieron consultar los programas del alumno.');
  return data;
}

interface GrupoDocumento {
  grado: number | null; turno: string | null; es_multigrado: boolean | null; ciclo: CicloDocumento;
}
interface RegistroCicloDocumento { grado_personal: string; estado: string; ciclo: CicloDocumento }

export async function consultarExpedienteDocumento(alumnoId: string, programaId: string, signal: AbortSignal): Promise<ExpedienteDocumento> {
  const [alumnoRes, programas] = await Promise.all([
    supabase.from('alumnos').select('id,nombre_completo,matricula,curp,grado_actual,turno,ciclo_ultima_asignacion_grado')
      .eq('id', alumnoId).abortSignal(signal).single(),
    consultarProgramasDocumentos(alumnoId, signal),
  ]);
  const programa = programas.find(p => p.id === programaId);
  if (!programa || alumnoRes.error) throw new Error('El alumno o el programa ya no está disponible.');
  const alumno = alumnoRes.data as AlumnoDocumento;
  const [notas, registro, grupos] = await Promise.all([
    fetchAllSupabase(() => supabase.from('inscripciones_academicas').select(COLUMNAS_MATERIA)
      .eq('alumno_id', alumnoId).eq('asignaturas.plan_id', programa.plan_id).order('id').abortSignal(signal)),
    fetchAllSupabase(() => supabase.from('inscripciones_ciclo')
      .select(`grado_personal,estado,ciclo:ciclos_escolares!inscripciones_ciclo_ciclo_id_fkey!inner(${COLUMNAS_CICLO})`)
      .eq('alumno_programa_id', programa.id).order('id').abortSignal(signal)),
    fetchAllSupabase(() => supabase.from('alumnos_grupos')
      .select(`grupo:grupos!inner(grado,turno,es_multigrado,ciclo:ciclos_escolares!inner(${COLUMNAS_CICLO}))`)
      .eq('alumno_id', alumnoId).eq('grupo.plan_id', programa.plan_id).order('id').abortSignal(signal)),
  ]);
  if (notas.error || grupos.error || (registro.error && !TABLA_AUN_NO_INSTALADA.includes(registro.error.code))) {
    throw new Error('No se pudo comprobar la trayectoria académica de este programa.');
  }
  const materias = (notas.data || []) as MateriaDocumento[];
  const inscripciones = armarInscripcionesDocumento(alumno, programa, materias,
    (registro.data || []) as RegistroCicloDocumento[],
    (grupos.data || []).flatMap(fila => fila.grupo?.ciclo ? [fila.grupo as GrupoDocumento] : []));
  return { alumno, programa, materias, inscripciones };
}

export function armarInscripcionesDocumento(alumno: AlumnoDocumento, programa: ProgramaDocumento,
  materias: readonly MateriaDocumento[], confirmaciones: readonly RegistroCicloDocumento[], grupos: readonly GrupoDocumento[]) {
  const mismoTipo = (c: CicloDocumento) => normalizarDocumento(c.tipo_periodo) === normalizarDocumento(programa.plan.tipo_periodo);
  const ciclos = new Map<string, CicloDocumento>();
  for (const { ciclo } of [...confirmaciones, ...grupos, ...materias.filter(esOrdinariaDocumento)]) {
    if (ciclo && mismoTipo(ciclo)) ciclos.set(ciclo.id, ciclo);
  }
  const resultado: InscripcionDocumento[] = [];
  for (const ciclo of ciclos.values()) {
    const confirmacion = confirmaciones.find(fila => fila.ciclo.id === ciclo.id);
    if (confirmacion && confirmacion.estado !== 'CONFIRMADA') continue;
    const delCiclo = grupos.filter(g => g.ciclo.id === ciclo.id);
    const fichaCorresponde = programa.es_vigente && alumno.ciclo_ultima_asignacion_grado === ciclo.id;
    const turnos = new Set(delCiclo.map(g => normalizarDocumento(g.turno)).filter(Boolean));
    const grados = new Set(delCiclo.flatMap(g => !g.es_multigrado && g.grado ? [g.grado] : []));
    const gradoPersonal = confirmacion?.grado_personal || (fichaCorresponde ? alumno.grado_actual : '');
    resultado.push({
      ciclo,
      grado: gradoPersonal && numeroGradoInscripcion(gradoPersonal) ? gradoPersonal
        : grados.size === 1 ? String([...grados][0]) : '',
      turno: turnos.size === 1 ? [...turnos][0] : turnos.size === 0 && fichaCorresponde ? alumno.turno || '' : '',
      origen: confirmacion ? 'Inscripción confirmada' : delCiclo.length ? 'Grupo asignado' : 'Historial ordinario',
    });
  }
  return resultado.sort((a, b) => compararCiclosDocumento(b.ciclo, a.ciclo));
}

export async function consultarCalendarioDocumento(programa: ProgramaDocumento, inscripcion: InscripcionDocumento,
  incluirVacaciones: boolean) {
  const calendarios = await listarCalendarios(inscripcion.ciclo.id);
  const seleccion = seleccionarCalendario(calendarios, inscripcion.ciclo.id, {
    planId: programa.plan_id, tipoPeriodo: programa.plan.tipo_periodo,
    turno: inscripcion.turno, modalidad: programa.plan.modalidad || 'ESCOLARIZADA',
  });
  if (seleccion.estado !== 'LISTO') return { calendario: null, eventos: [], ambiguo: seleccion.estado === 'AMBIGUO' };
  const calendario = seleccion.valor;
  const eventos = incluirVacaciones ? await listarEventos(calendario.id) : [];
  return { calendario, eventos, ambiguo: false };
}

export async function consultarTramiteEnCurso(alumnoId: string, programaId: string, signal: AbortSignal) {
  const { data, error } = await supabase.from('ficha_titulacion')
    .select('modalidad,tramite_completado')
    .eq('alumno_id', alumnoId).eq('alumno_programa_id', programaId)
    .is('archivado_en', null).abortSignal(signal).maybeSingle();
  if (error) throw new Error('No se pudo consultar el trámite de titulación del programa.');
  return Boolean(data?.modalidad && !data.tramite_completado);
}
