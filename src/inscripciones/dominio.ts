import type { CandidatoInscripcion, CapturaInscripcion, FiltrosAdicionalesInscripciones, InscripcionCiclo, OrdenInscripciones, SituacionInscripcion } from './types';
import { formatGrado } from '../utils/formatUtils';
import { compararGrados } from '../utils/promocionAlumnos';

export const OPCIONES_RESPALDO_INSCRIPCION = [
  'Acta o lista oficial de inscripción',
  'Autorización de Control Escolar',
  'Ficha de inscripción',
  'Ficha de reinscripción',
  'Historial de calificaciones revisado',
  'Otro documento',
] as const;

export const OPCIONES_MOTIVO_INSCRIPCION = [
  'Anulación de inscripción',
  'Confirmación de nuevo ingreso',
  'Confirmación de reinscripción',
  'Corrección de captura de datos',
  'Corrección de fecha de inscripción',
  'Corrección del ciclo de origen',
  'Registro de baja de la inscripción',
  'Regularización del historial académico',
] as const;

export const OPCIONES_MOTIVO_INGRESO_PROGRAMA = [
  'Acreditación inicial de ingreso al programa',
  'Confirmación de nuevo ingreso',
  'Corrección de captura de datos',
  'Corrección de fecha o ciclo de ingreso',
  'Regularización del historial académico',
] as const;

export const SIN_GRADO_FILTRO = '__SIN_GRADO__';
export const SIN_GRUPO_FILTRO = '__SIN_GRUPO__';
export const SIN_TURNO_FILTRO = '__SIN_TURNO__';

const PESO_SITUACION: Record<SituacionInscripcion, number> = {
  CON_GRUPO: 0,
  SIN_GRUPO: 1,
  PENDIENTE: 2,
  FUERA_FECHA: 3,
  BAJA: 4,
  CANCELADA: 5,
};

export function fechaInstitucionalInscripciones(ahora=new Date()): string {
  const partes=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(ahora);
  return ['year','month','day'].map(k=>partes.find(p=>p.type===k)!.value).join('-');
}
export function esFechaInscripcion(v:string):boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
}
export function vigenteEnFecha(i:InscripcionCiclo,fecha:string):boolean {
  return i.estado!=='CANCELADA'&&i.desde<=fecha&&(!i.hasta||i.hasta>=fecha);
}
export function situacionInscripcion(c:CandidatoInscripcion,fecha:string):SituacionInscripcion {
  const i=c.inscripcion;
  if(!i)return 'PENDIENTE';
  if(i.estado==='CANCELADA')return 'CANCELADA';
  // Una baja posterior no borra la inscripción en fechas anteriores.
  if(vigenteEnFecha(i,fecha))return c.grupos.length?'CON_GRUPO':'SIN_GRUPO';
  if(i.estado==='BAJA'&&i.hasta&&i.hasta<fecha)return 'BAJA';
  return 'FUERA_FECHA';
}
export function capturaInicial(c:CandidatoInscripcion):CapturaInscripcion {
  const i=c.inscripcion;
  return {estado:i?.estado||'CONFIRMADA',desde:i?.desde||'',hasta:i?.hasta||'',
    grado_personal:i?.grado_personal||c.grado_sugerido||'',tipo_ingreso:i?.tipo_ingreso||'DESCONOCIDO',
    fecha_primer_ingreso:c.ingreso_programa?.fecha||i?.fecha_primer_ingreso||'',evidencia:i?.evidencia||'',motivo:'',admitir_historico:false,
    ciclo_origen_id:c.contexto_actual?.ciclo_origen_id||''};
}
/** El ciclo de ingreso actual es el destino; primer ingreso no requiere ciclo previo. */
export function normalizarOrigenInscripcion(v:CapturaInscripcion):CapturaInscripcion {
  return {...v,ciclo_origen_id:v.tipo_ingreso==='PRIMER_INGRESO'||v.ciclo_origen_id==='__NINGUNO__'?'':v.ciclo_origen_id};
}
export function sincronizarPrimerIngreso(captura:CapturaInscripcion,desbloqueado:boolean,tieneIngresoPrevio:boolean):CapturaInscripcion {
  if(captura.tipo_ingreso==='PRIMER_INGRESO'&&!desbloqueado&&!tieneIngresoPrevio){
    return {...captura,fecha_primer_ingreso:captura.desde};
  }
  return captura;
}

export function estadoBloqueoPrimerIngreso({
  lote,
  tipoIngreso,
  fechaPrevia,
  fechaPropuesta,
  desbloqueado,
}: {
  lote: boolean;
  tipoIngreso: CapturaInscripcion['tipo_ingreso'] | '';
  fechaPrevia: string;
  fechaPropuesta: string;
  desbloqueado: boolean;
}) {
  const fechaProtegida = lote ? '' : (fechaPrevia || fechaPropuesta || '');
  const tieneFechaProtegida = Boolean(fechaProtegida);
  const sincronizadoConCiclo = !lote && tipoIngreso === 'PRIMER_INGRESO' && !tieneFechaProtegida && !desbloqueado;
  const bloqueado = !lote && ((tieneFechaProtegida && !desbloqueado) || sincronizadoConCiclo);
  const mostrarBoton = !lote && (bloqueado || desbloqueado);
  return {
    fechaProtegida,
    tieneFechaProtegida,
    sincronizadoConCiclo,
    bloqueado,
    mostrarBoton,
  };
}

export function estadoBloqueoFechaIngresoPrograma({
  revision,
  fechaGuardada,
  fechaPropuesta,
  desbloqueado,
}: {
  revision: number;
  fechaGuardada: string;
  fechaPropuesta: string;
  desbloqueado: boolean;
}) {
  const tieneGuardada = revision > 0 && Boolean(fechaGuardada);
  const fechaProtegida = fechaPropuesta || (tieneGuardada ? fechaGuardada : '');
  const tieneFechaProtegida = Boolean(fechaProtegida);
  const bloqueado = tieneFechaProtegida && !desbloqueado;
  const mostrarBoton = tieneFechaProtegida;
  return {
    fechaProtegida,
    tieneGuardada,
    tieneFechaProtegida,
    bloqueado,
    mostrarBoton,
  };
}
export function validarCapturaInscripcion(c:CandidatoInscripcion,v:CapturaInscripcion,cicloId?:string):string[] {
  const errores:string[]=[];
  if(!c.compatible)errores.push('El programa y el ciclo tienen periodicidades distintas.');
  if(!esFechaInscripcion(v.desde))errores.push('Registra la fecha efectiva de inscripción.');
  if(v.hasta&&(!esFechaInscripcion(v.hasta)||v.hasta<v.desde))errores.push('El último día inscrito debe ser igual o posterior al inicio.');
  if(v.estado==='BAJA'&&!v.hasta)errores.push('La baja requiere el último día en que estuvo inscrito.');
  const grado=v.grado_personal.trim().toUpperCase().match(/^(\d+)(?:ER|RO|DO|TO|VO|MO|NO|º|°)?$/);
  if(!grado||Number(grado[1])<1||c.total_periodos!=null&&Number(grado[1])>c.total_periodos)errores.push('El grado personal debe pertenecer a la duración del plan.');
  const ingresoAcreditado=Boolean(
    c.ingreso_programa
    &&['DOCUMENTADA','APROXIMADA'].includes(c.ingreso_programa.calidad)
    &&(Boolean(c.ingreso_programa.fecha)||(cicloId&&c.ingreso_programa.ciclo_id===cicloId)),
  );
  if(v.tipo_ingreso==='PRIMER_INGRESO'&&!v.fecha_primer_ingreso&&!ingresoAcreditado)errores.push('Acredita el ciclo de ingreso desde la ficha o registra la fecha histórica de inicio en el programa.');
  if(v.fecha_primer_ingreso&&(!esFechaInscripcion(v.fecha_primer_ingreso)||(esFechaInscripcion(v.desde)&&v.fecha_primer_ingreso>v.desde)))errores.push('El primer ingreso no puede ser posterior a esta inscripción.');
  if(v.evidencia.trim().length<5)errores.push('Identifica el documento o acto administrativo que acredita la inscripción.');
  if(v.motivo.trim().length<10)errores.push('Explica el motivo de la confirmación o corrección (mínimo 10 caracteres).');
  if(c.historico&&(!v.admitir_historico||v.motivo.trim().length<20))errores.push('El programa no está vigente o cursable: confirma la revisión histórica y explica al menos 20 caracteres.');
  return errores;
}
export function gradoFiltroInscripcion(c: CandidatoInscripcion): string {
  const texto = (c.inscripcion?.grado_personal || c.grado_sugerido || '').trim().toUpperCase();
  if (!texto) return SIN_GRADO_FILTRO;
  const match = texto.match(/^0*(\d+)(?:ER|RO|DO|TO|VO|MO|NO|º|°)?$/);
  return match ? String(Number(match[1])) : texto;
}

export function etiquetaGradoInscripcion(valor: string): string {
  return valor === SIN_GRADO_FILTRO ? 'Sin grado' : formatGrado(valor);
}

export function turnoFiltroInscripcion(c: CandidatoInscripcion): string {
  const texto = (c.turno || '').trim().toUpperCase();
  return texto || SIN_TURNO_FILTRO;
}

export function etiquetaTurnoInscripcion(valor: string): string {
  if (valor === SIN_TURNO_FILTRO) return 'Sin turno';
  const limpio = valor.trim();
  if (!limpio) return 'Sin turno';
  return limpio.charAt(0).toUpperCase() + limpio.slice(1).toLowerCase();
}

export function etiquetaGrupoInscripcion(valor: string): string {
  return valor === SIN_GRUPO_FILTRO ? 'Sin grupo asignado' : valor;
}

export function normalizarSeleccionMulti(elegidos: readonly string[], opciones: readonly string[]): string[] {
  if (!elegidos.length || !opciones.length) return [];
  const validas = new Set(opciones);
  const unicas = [...new Set(elegidos)].filter(v => validas.has(v));
  return unicas.length === 0 || unicas.length >= opciones.length ? [] : unicas;
}

export function opcionesFiltrosInscripciones(filas: CandidatoInscripcion[]): {
  grados: string[];
  grupos: string[];
  turnos: string[];
} {
  const gradosUnicos = new Set<string>();
  const gruposUnicos = new Set<string>();
  const turnosUnicos = new Set<string>();
  let haySinGrupo = false;

  for (const c of filas) {
    gradosUnicos.add(gradoFiltroInscripcion(c));
    turnosUnicos.add(turnoFiltroInscripcion(c));
    const gruposLimpios = c.grupos.map(g => g.trim()).filter(Boolean);
    if (!gruposLimpios.length) haySinGrupo = true;
    else gruposLimpios.forEach(g => gruposUnicos.add(g));
  }

  const grados = [...gradosUnicos].sort((a, b) => {
    if (a === SIN_GRADO_FILTRO) return 1;
    if (b === SIN_GRADO_FILTRO) return -1;
    return compararGrados(a, b);
  });

  const grupos = [...gruposUnicos].sort((a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' }));
  if (haySinGrupo) grupos.push(SIN_GRUPO_FILTRO);

  const turnos = [...turnosUnicos].sort((a, b) => {
    if (a === SIN_TURNO_FILTRO) return 1;
    if (b === SIN_TURNO_FILTRO) return -1;
    return etiquetaTurnoInscripcion(a).localeCompare(etiquetaTurnoInscripcion(b), 'es', { numeric: true, sensitivity: 'base' });
  });

  return { grados, grupos, turnos };
}

function compararOpcionalAlFinal(aVacio: boolean, bVacio: boolean, comparar: () => number, factor: number): number {
  if (aVacio && bVacio) return 0;
  if (aVacio) return 1;
  if (bVacio) return -1;
  return comparar() * factor;
}

export function ordenarInscripciones(
  filas: CandidatoInscripcion[],
  orden: OrdenInscripciones,
  fecha: string,
): CandidatoInscripcion[] {
  const factor = orden.direccion === 'asc' ? 1 : -1;
  return [...filas].sort((a, b) => {
    let cmp = 0;
    if (orden.columna === 'alumno') {
      cmp = a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' }) * factor
        || a.matricula.localeCompare(b.matricula, 'es', { numeric: true, sensitivity: 'base' }) * factor;
    } else if (orden.columna === 'programa') {
      cmp = a.programa.localeCompare(b.programa, 'es', { numeric: true, sensitivity: 'base' }) * factor
        || a.tipo_periodo.localeCompare(b.tipo_periodo, 'es', { sensitivity: 'base' }) * factor;
    } else if (orden.columna === 'situacion') {
      const sa = situacionInscripcion(a, fecha);
      const sb = situacionInscripcion(b, fecha);
      cmp = (PESO_SITUACION[sa] - PESO_SITUACION[sb]) * factor
        || (a.inscripcion?.desde || '').localeCompare(b.inscripcion?.desde || '') * factor;
    } else if (orden.columna === 'grado') {
      const ga = gradoFiltroInscripcion(a);
      const gb = gradoFiltroInscripcion(b);
      cmp = compararOpcionalAlFinal(
        ga === SIN_GRADO_FILTRO,
        gb === SIN_GRADO_FILTRO,
        () => compararGrados(ga, gb),
        factor,
      ) || (a.inscripcion?.tipo_ingreso || '').localeCompare(b.inscripcion?.tipo_ingreso || '', 'es') * factor;
    } else if (orden.columna === 'turno') {
      const ta = turnoFiltroInscripcion(a);
      const tb = turnoFiltroInscripcion(b);
      cmp = compararOpcionalAlFinal(
        ta === SIN_TURNO_FILTRO,
        tb === SIN_TURNO_FILTRO,
        () => etiquetaTurnoInscripcion(ta).localeCompare(etiquetaTurnoInscripcion(tb), 'es', { numeric: true, sensitivity: 'base' }),
        factor,
      );
    } else if (orden.columna === 'grupo') {
      const ga = a.grupos.map(g => g.trim()).filter(Boolean);
      const gb = b.grupos.map(g => g.trim()).filter(Boolean);
      cmp = compararOpcionalAlFinal(
        ga.length === 0,
        gb.length === 0,
        () => (ga[0] || '').localeCompare(gb[0] || '', 'es', { numeric: true, sensitivity: 'base' })
          || ga.join(', ').localeCompare(gb.join(', '), 'es', { numeric: true, sensitivity: 'base' }),
        factor,
      );
    }
    return cmp
      || a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' })
      || a.programa.localeCompare(b.programa, 'es')
      || a.alumno_programa_id.localeCompare(b.alumno_programa_id);
  });
}

export function filtrarInscripciones(
  filas: CandidatoInscripcion[],
  busqueda: string,
  planId: string,
  situacion: string,
  fecha: string,
  extras?: FiltrosAdicionalesInscripciones,
): CandidatoInscripcion[] {
  const q = busqueda.trim().toLocaleLowerCase('es');
  const planesSet = extras?.planes?.length ? new Set(extras.planes) : null;
  const gradosSet = extras?.grados?.length ? new Set(extras.grados) : null;
  const gruposSet = extras?.grupos?.length ? new Set(extras.grupos) : null;
  const turnosSet = extras?.turnos?.length ? new Set(extras.turnos) : null;

  const filtradas = filas.filter(c => {
    if (q && !`${c.matricula} ${c.nombre} ${c.programa}`.toLocaleLowerCase('es').includes(q)) return false;
    if (planId && c.plan_id !== planId) return false;
    if (planesSet && !planesSet.has(c.plan_id)) return false;
    if (situacion && situacionInscripcion(c, fecha) !== situacion) return false;
    if (gradosSet && !gradosSet.has(gradoFiltroInscripcion(c))) return false;
    if (turnosSet && !turnosSet.has(turnoFiltroInscripcion(c))) return false;
    if (gruposSet) {
      const gruposLimpios = c.grupos.map(g => g.trim()).filter(Boolean);
      const coincideSinGrupo = gruposSet.has(SIN_GRUPO_FILTRO) && gruposLimpios.length === 0;
      const coincideAlgunGrupo = gruposLimpios.some(g => gruposSet.has(g));
      if (!coincideSinGrupo && !coincideAlgunGrupo) return false;
    }
    return true;
  });

  return ordenarInscripciones(filtradas, extras?.orden ?? { columna: 'alumno', direccion: 'asc' }, fecha);
}
export function seleccionarPaginaInscripciones(seleccion:string[],visibles:CandidatoInscripcion[],marcar:boolean):string[] {
  const ids=new Set(visibles.map(c=>c.alumno_programa_id));
  return marcar?[...new Set([...seleccion,...ids])]:seleccion.filter(id=>!ids.has(id));
}
