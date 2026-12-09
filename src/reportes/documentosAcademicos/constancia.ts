import type { CalendarioAcademico, EventoAcademico } from '../../calendario/service';
import { evaluacionesParaBoleta } from '../../calificaciones/lectura';
import {
  compararCiclosDocumento, esEgresado, esOrdinariaDocumento, estatusDocumento, fechaCortaDocumento,
  fechaLargaDocumento, gradoDocumento, normalizarDocumento, prepararHistorial, promedioDocumento,
  tipoPeriodoDocumento, vacacionesDocumento, type ExpedienteDocumento, type InscripcionDocumento,
} from './dominio';

export const CAMPOS_CONSTANCIA = {
  nombre: 'Nombre completo', matricula: 'Matrícula', estatus: 'Estatus',
  programa: 'Licenciatura o programa', rvoe: 'RVOE', fechaRvoe: 'Fecha del RVOE',
  grado: 'Semestre o cuatrimestre inscrito', ciclo: 'Ciclo escolar inscrito', turno: 'Turno',
  horario: 'Rango horario del turno', fechas: 'Inicio y término del ciclo escolar',
  anterior: 'Ciclo y grado cursados anteriormente', promedioAnterior: 'Promedio del ciclo anterior',
  totalPeriodos: 'Duración del plan de estudios', promedio: 'Promedio acumulado',
  creditos: 'Créditos cubiertos', intermedio: 'Vacaciones intermedias',
  intersemestral: 'Vacaciones intersemestrales', tramite: 'Proceso de titulación en curso',
} as const;

export type CampoConstancia = keyof typeof CAMPOS_CONSTANCIA;
export type FormatoConstancia = 'estandar' | 'especial' | 'egreso';
const IDENTIDAD: CampoConstancia[] = ['nombre', 'matricula', 'estatus', 'programa', 'rvoe', 'fechaRvoe'];
const ACTIVO: CampoConstancia[] = [...IDENTIDAD, 'grado', 'ciclo', 'turno'];
const PREDETERMINADOS: Record<FormatoConstancia, readonly CampoConstancia[]> = {
  estandar: ACTIVO,
  especial: [...ACTIVO, 'totalPeriodos', 'fechas', 'intermedio', 'intersemestral'],
  egreso: [...IDENTIDAD, 'totalPeriodos', 'promedio', 'creditos'],
};

export const camposPredeterminados = (formato: FormatoConstancia) => new Set(PREDETERMINADOS[formato]);
export const camposDisponibles = (formato: FormatoConstancia) => (Object.keys(CAMPOS_CONSTANCIA) as CampoConstancia[])
  .filter(campo => formato === 'egreso' ? [...PREDETERMINADOS.egreso, 'tramite'].includes(campo) : campo !== 'tramite');

export function nombreConstancia(formato: FormatoConstancia, campos: ReadonlySet<CampoConstancia>) {
  if (campos.size !== PREDETERMINADOS[formato].length || PREDETERMINADOS[formato].some(campo => !campos.has(campo))) {
    return 'Constancia personalizada';
  }
  return formato === 'especial' ? 'Constancia de estudios especial' : 'Constancia de estudios estándar';
}

export function ciclosParaConstancia(expediente: ExpedienteDocumento, hoy: string) {
  return expediente.inscripciones.filter(({ ciclo, origen }) =>
    (ciclo.fecha_termino ? ciclo.fecha_termino >= hoy : expediente.programa.es_vigente
      && expediente.alumno.ciclo_ultima_asignacion_grado === ciclo.id) &&
    (origen !== 'Historial ordinario' || Boolean(ciclo.fecha_inicio && ciclo.fecha_inicio <= hoy &&
      ciclo.fecha_termino && ciclo.fecha_termino >= hoy)));
}

const RANGOS_TURNO: Record<string, string> = {
  MATUTINO: 'lunes a viernes de 07:00 a 13:00',
  VESPERTINO: 'lunes a viernes de 16:00 a 21:00',
  MIXTO: 'sábados de 07:00 a 15:00 (horario presencial)',
};

export interface ContextoConstancia {
  calendario: CalendarioAcademico | null; eventos: EventoAcademico[]; ambiguo: boolean;
  tramiteEnCurso: boolean | null;
}

export function prepararConstancia(expediente: ExpedienteDocumento, formato: FormatoConstancia,
  campos: ReadonlySet<CampoConstancia>, inscripcion: InscripcionDocumento | undefined, contexto: ContextoConstancia) {
  const { alumno, programa, materias } = expediente;
  const plan = programa.plan;
  const estatus = estatusDocumento(programa);
  const tipoPeriodo = tipoPeriodoDocumento(plan.tipo_periodo);
  const { calendario, eventos, ambiguo, tramiteEnCurso } = contexto;
  const ciclo = inscripcion?.ciclo;
  const inicio = calendario?.fecha_inicio || (!ambiguo && ciclo?.fecha_inicio) || '';
  const fin = calendario?.fecha_fin || (!ambiguo && ciclo?.fecha_termino) || '';
  const fechasValidas = Boolean(fechaCortaDocumento(inicio) && fechaCortaDocumento(fin) && inicio <= fin);
  const vacaciones = calendario && fechasValidas ? vacacionesDocumento(eventos, inicio, fin) : null;
  const turno = normalizarDocumento(inscripcion?.turno);
  const previos = ciclo ? expediente.inscripciones.filter(i => compararCiclosDocumento(i.ciclo, ciclo) < 0) : [];
  const previo = previos[0] && !previos.slice(1).some(i => compararCiclosDocumento(i.ciclo, previos[0].ciclo) === 0) ? previos[0] : undefined;
  const promedioAnterior = previo ? promedioDocumento(evaluacionesParaBoleta(materias.filter(fila =>
    fila.ciclo_id === previo.ciclo.id && esOrdinariaDocumento(fila)))) : '';
  const resumen = prepararHistorial(expediente);
  const grado = gradoDocumento(inscripcion?.grado || '', plan.tipo_periodo);
  const gradoPrevio = gradoDocumento(previo?.grado || '', plan.tipo_periodo);
  const total = (plan.total_periodos ?? 0) > 0 ? `${plan.total_periodos} ${tipoPeriodo}s` : '';
  const creditos = resumen.filas.length && resumen.creditos !== null
    ? new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(resumen.creditos) : '';
  const totalCreditos = (plan.creditos_obligatorios ?? 0) > 0 ? ` de ${plan.creditos_obligatorios}` : '';
  const valores: Record<CampoConstancia, string> = {
    nombre: alumno.nombre_completo?.trim() || '', matricula: alumno.matricula?.trim() || '', estatus,
    programa: plan.carrera.nombre, rvoe: plan.rvoe?.trim() || '', fechaRvoe: fechaCortaDocumento(plan.fecha_rvoe),
    grado, ciclo: ciclo?.nombre || '', turno, horario: RANGOS_TURNO[turno] || '',
    fechas: fechasValidas ? `del ${fechaLargaDocumento(inicio)} al ${fechaLargaDocumento(fin)}` : '',
    anterior: previo && gradoPrevio ? `${gradoPrevio} del ciclo escolar ${previo.ciclo.nombre}` : '',
    promedioAnterior, totalPeriodos: total, promedio: resumen.promedio, creditos,
    intermedio: vacaciones?.intermedio || '', intersemestral: vacaciones?.intersemestral || '',
    tramite: tramiteEnCurso ? 'En curso' : '',
  };
  const incluir = (campo: CampoConstancia) => campos.has(campo) && Boolean(valores[campo]);
  const intermedioNoAplica = vacaciones && !vacaciones.intermedio && !vacaciones.sinClasificar;
  const pendientes: string[] = [...campos].filter(campo => !valores[campo] && !(campo === 'intermedio' && intermedioNoAplica))
    .map(campo => CAMPOS_CONSTANCIA[campo]);
  if (!campos.size) pendientes.push('Selecciona al menos un campo');
  const avisos: string[] = [];
  if (formato === 'egreso' ? !esEgresado(estatus) : estatus !== 'ACTIVO') avisos.push('El formato no corresponde al estatus del programa.');
  if (ambiguo && (campos.has('fechas') || campos.has('intermedio') || campos.has('intersemestral'))) {
    avisos.push('Hay varios calendarios para este plan y turno. Revisa su asociación.');
  }
  if (campos.has('intermedio') && intermedioNoAplica) avisos.push('El calendario no tiene vacaciones intermedias aplicables a este ciclo.');
  if (campos.has('tramite') && tramiteEnCurso === false) avisos.push('El expediente del programa no tiene un trámite de titulación en curso.');

  const parrafos: string[] = [];
  const reconocimiento = incluir('rvoe') || incluir('fechaRvoe') ? [
    'Reconocimiento de Validez Oficial de Estudios de la S.E.P.',
    incluir('rvoe') ? ` ${valores.rvoe}` : '',
    incluir('fechaRvoe') ? `${incluir('rvoe') ? ',' : ''} de fecha ${valores.fechaRvoe}` : '',
  ].join('') : '';
  const sujeto = incluir('nombre') ? `el(la) alumno(a) ${valores.nombre}` : 'la persona interesada';
  const matricula = incluir('matricula') ? `, con número de matrícula ${valores.matricula}` : '';
  const programaTexto = incluir('programa')
    ? `${denominacionPrograma(valores.programa, plan.carrera.nivel_educativo)}${reconocimiento ? ` (con ${reconocimiento})` : ''}` : '';
  const gradoInscrito = incluir('grado') ? `el ${grado}` : '';
  const cicloInscrito = incluir('ciclo') ? `el ciclo escolar ${valores.ciclo}` : '';
  const adscripcion = gradoInscrito ? `${gradoInscrito}${programaTexto ? ` de ${programaTexto}` : ''}` : programaTexto || cicloInscrito;
  const detalles = [
    cicloInscrito && adscripcion !== cicloInscrito && `correspondiente al ciclo escolar ${valores.ciclo}`,
    incluir('turno') && `en el turno ${turno}`,
    incluir('horario') && `en un horario de ${valores.horario}`,
  ].filter(Boolean);
  const estado = incluir('estatus') ? `cuenta con estatus ${estatus}` : '';
  const predicadoInscripcion = adscripcion
    ? [`se encuentra inscrito(a) en ${adscripcion}`, ...detalles].join(', ')
    : detalles.length ? `se encuentra inscrito(a) ${detalles.join(', ')}` : '';
  const predicado = formato === 'egreso'
    ? estado ? `${estado}${programaTexto ? ` en ${programaTexto}` : ''}`
      : programaTexto ? `realizó sus estudios en ${programaTexto}` : ''
    : [estado, predicadoInscripcion].filter(Boolean).join(' y ');
  if (predicado) parrafos.push(`Hago de su conocimiento que ${sujeto}${matricula ? `${matricula},` : ''} ${predicado}.`);
  else if (incluir('nombre') && incluir('matricula')) {
    parrafos.push(`Hago de su conocimiento que ${sujeto} se identifica con el número de matrícula ${valores.matricula}.`);
  } else if (incluir('nombre')) {
    parrafos.push(`Se extiende la presente constancia a petición de ${valores.nombre}.`);
  } else if (incluir('matricula')) {
    parrafos.push(`Hago de su conocimiento que la persona interesada se identifica con el número de matrícula ${valores.matricula}.`);
  }
  if (!programaTexto && reconocimiento) parrafos.push(`Asimismo, se hace constar que el plan de estudios cuenta con ${reconocimiento}.`);

  const vigencia = incluir('fechas') ? [
    gradoInscrito ? `Dicho ${tipoPeriodo}` : 'El ciclo escolar',
    `inicia el ${fechaLargaDocumento(inicio)} y concluye el ${fechaLargaDocumento(fin)}.`,
  ].join(' ') : '';
  const duracion = incluir('totalPeriodos') ? `${vigencia ? 'Cabe mencionar que el' : 'El'} plan de estudios consta de ${total}.` : '';
  if (vigencia || duracion) parrafos.push([vigencia, duracion].filter(Boolean).join(' '));

  const anterior = incluir('anterior')
    ? `Asimismo, se hace constar que cursó con anterioridad el ${gradoPrevio} en el ciclo escolar ${previo?.ciclo.nombre}${incluir('promedioAnterior') ? `, obteniendo un promedio de ${promedioAnterior}` : ''}.`
    : incluir('promedioAnterior') ? `Asimismo, se hace constar que obtuvo un promedio de ${promedioAnterior} en el ciclo escolar ${previo?.ciclo.nombre}.` : '';
  const avance = [incluir('promedio') && `registra un promedio general acumulado de ${resumen.promedio}`,
    incluir('creditos') && `cuenta con ${creditos} créditos cubiertos${totalCreditos ? ` (de un total${totalCreditos})` : ''}`].filter(Boolean);
  const avanceTexto = avance.length ? `A la fecha, ${avance.join(' y ')}.` : '';
  if (anterior || avanceTexto) parrafos.push([anterior, avanceTexto].filter(Boolean).join(' '));

  const motivo = vacaciones?.motivoIntermedio ? ` (${vacaciones.motivoIntermedio})` : '';
  const recesos = [incluir('intermedio') && `el periodo vacacional intermedio${motivo} comprende ${valores.intermedio}`,
    incluir('intersemestral') && `el periodo vacacional intersemestral comprende ${valores.intersemestral}`].filter(Boolean);
  if (recesos.length) parrafos.push(`De acuerdo con el calendario escolar vigente, ${recesos.join(', y ')}.`);
  if (incluir('tramite')) parrafos.push('Se hace constar, además, que el proceso de titulación correspondiente al programa de estudios se encuentra en curso.');
  return { parrafos, valores, pendientes, avisos };
}

function denominacionPrograma(nombre: string, nivel: string | null) {
  if (/^licenciatura\b|^especialidad\b|^maestr[ií]a\b/i.test(nombre.trim())) return `la ${nombre.trim()}`;
  const niveles: Record<string, string> = { LICENCIATURA: 'la Licenciatura', ESPECIALIDAD: 'la Especialidad', MAESTRIA: 'la Maestría' };
  const grado = niveles[normalizarDocumento(nivel)];
  return grado ? `${grado} en ${nombre}` : `el programa de ${nombre}`;
}
