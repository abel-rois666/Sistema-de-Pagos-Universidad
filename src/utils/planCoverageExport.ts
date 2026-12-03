import { serializarTablaCSV } from '../reportes/detallesListadoCSV';
import { ESTATUS_ALUMNO_COBERTURA, formatParcialidades, PLAN_COVERAGE_COLUMNS,
  type PlanCoverageColumn, type PlanCoverageCycle, type PlanCoverageEntry } from './planCoverageUtils';

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export function valorColumnaCobertura(entry: PlanCoverageEntry, columna: PlanCoverageColumn): string {
  switch (columna) {
    case 'alumnoNombre': return entry.alumnoNombre;
    case 'estatusAlumno': return ESTATUS_ALUMNO_COBERTURA[entry.estatusAlumno];
    case 'licenciatura': return entry.licenciatura;
    case 'tipo': return entry.estado === 'SIN_PLAN' ? '—' : `${entry.tipo} / ${entry.folio}`;
    case 'integral': return entry.estado === 'SIN_PLAN' ? '—' : entry.integral ? 'Sí' : 'No';
    case 'observaciones': return entry.observaciones.join('; ') || '—';
    case 'estado': return entry.estado === 'SIN_PLAN' ? 'Sin plan' : entry.estado === 'COMPLETO' ? 'Completo' : 'Incompleto';
    case 'conceptos': return String(entry.conceptos);
    case 'monto': return entry.estado === 'SIN_PLAN' ? '—' : moneda.format(entry.monto);
    case 'parcialidades': return formatParcialidades(entry.parcialidades);
    case 'faltantes': return entry.faltantes.join('; ') || '—';
  }
}

export function crearCoberturaCSV(ciclos: readonly PlanCoverageCycle[], columnas: readonly PlanCoverageColumn[]) {
  return serializarTablaCSV({
    cabeceras: ['Ciclo escolar', 'Periodicidad', 'Matrícula', ...columnas.flatMap(columna => columna === 'tipo'
      ? ['Tipo de plan', 'Folio'] : [PLAN_COVERAGE_COLUMNS.find(definicion => definicion.key === columna)!.label])],
    filas: ciclos.flatMap(ciclo => ciclo.entries.map(entry => [
      ciclo.cicloNombre, ciclo.cicloTipo, entry.matricula,
      ...columnas.flatMap(columna => {
        if (columna === 'tipo') return entry.estado === 'SIN_PLAN' ? ['', ''] : [entry.tipo, entry.folio];
        if (columna === 'monto') return [entry.estado === 'SIN_PLAN' ? '' : entry.monto.toFixed(2)];
        if (columna === 'parcialidades') return [entry.parcialidades.map(monto => monto.toFixed(2)).join(' | ')];
        const valor = valorColumnaCobertura(entry, columna);
        return [valor === '—' ? '' : valor];
      }),
    ])),
  });
}
