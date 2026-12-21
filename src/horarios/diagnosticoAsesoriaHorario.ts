import { docentesElegibles, evaluarHoras } from './motor';
import type { EstadoAsesoriaHorario } from './asesoriaIA';
import { medioSesion } from './medios';
import { esVacante } from './vacantes';
import type { ConfiguracionHorario, EntradaHorario, IncidenciaHorario, SesionHorario } from './types';

export function diagnosticarElegibilidadHorario(entrada: EntradaHorario, estado: EstadoAsesoriaHorario,
  incidencias: IncidenciaHorario[]) {
  const grupos = new Map(entrada.grupos.map(grupo => [grupo.id, grupo]));
  const conflictosFijos = new Set(incidencias.filter(i => i.codigo === 'DOCENTE_FIJO_SIN_SOLUCION').map(i => i.cargaId));
  return entrada.cargas.flatMap(carga => {
    const grupo = grupos.get(carga.grupoId);
    if (!grupo) return [];
    const candidatos = docentesElegibles(carga, grupo, entrada.docentes, entrada.ocupacionesExternas);
    const elegibles = candidatos.filter(docente => !esVacante(docente.id));
    const alternativas = elegibles.filter(docente => docente.id !== carga.docenteId);
    const preferidas = alternativas.filter(docente => docente.asignaturasPreferidas.includes(carga.asignaturaId)).length;
    const fijo = estado.modo === 'automatico' && estado.cargasFijas.has(carga.id) && carga.docenteId && !esVacante(carga.docenteId);
    const fijoEnConflicto = Boolean(fijo && (!elegibles.some(docente => docente.id === carga.docenteId) || conflictosFijos.has(carga.id)));
    const requierePreferencia = estado.modo === 'automatico' && !fijo && !estado.permitirNoPreferidas
      && elegibles.length > 0 && !elegibles.some(docente => docente.asignaturasPreferidas.includes(carga.asignaturaId));
    if (elegibles.length && !fijoEnConflicto && !requierePreferencia && !esVacante(carga.docenteId)) return [];
    return [{
      id: carga.id, materia: carga.asignatura, grupo: grupo.codigo, fijoEnConflicto,
      alternativas: alternativas.length, preferidas, sinElegibles: elegibles.length === 0, requierePreferencia,
    }];
  });
}

export function horasDelEnsayo(sesiones: SesionHorario[]) {
  return sesiones.flatMap(sesion => Array.from({ length: sesion.fin - sesion.inicio }, (_, paso) => ({
    ...sesion, inicio: sesion.inicio + paso, fin: sesion.inicio + paso + 1,
  })));
}

export function medirConCriteriosHorario(entrada: EntradaHorario, sesiones: SesionHorario[],
  configuracion: ConfiguracionHorario) {
  const resultado = evaluarHoras({ ...entrada, configuracion }, horasDelEnsayo(sesiones));
  return {
    vacantes: entrada.cargas.filter(carga => esVacante(carga.docenteId)).length,
    jornadasCortasGrupo: resultado.incidencias.filter(i => i.codigo === 'JORNADA_CORTA_GRUPO').length,
    huecosGrupo: Object.values(resultado.huecosGrupo).reduce((total, horas) => total + horas, 0),
    jornadasCortasDocente: resultado.incidencias.filter(i => i.codigo === 'JORNADA_CORTA_DOCENTE').length,
    huecosDocente: Object.values(resultado.huecosDocente).reduce((total, horas) => total + horas, 0),
  };
}

export function mismasSesionesYAsignaciones(base: { entrada: EntradaHorario; sesiones: SesionHorario[] },
  alternativa: { entrada: EntradaHorario; sesiones: SesionHorario[] }) {
  const firma = ({ entrada, sesiones }: typeof base) => [
    entrada.cargas.map(carga => JSON.stringify([carga.id, carga.docenteId || null])).sort(),
    horasDelEnsayo(sesiones).map(hora => JSON.stringify([
      hora.cargaId, hora.docenteId, hora.dia, hora.inicio, medioSesion(hora.medio), hora.sede || '', hora.aula || '',
    ])).sort(),
  ];
  return JSON.stringify(firma(base)) === JSON.stringify(firma(alternativa));
}
