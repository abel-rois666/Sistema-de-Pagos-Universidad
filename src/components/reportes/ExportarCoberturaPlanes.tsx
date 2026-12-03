import { useId, useMemo, useState } from 'react';
import { saveAs } from 'file-saver';
import ModalConfirmacion from '../ui/ModalConfirmacion';
import { crearCoberturaCSV } from '../../utils/planCoverageExport';
import { createPlanCoveragePdf } from '../../utils/planCoveragePdf';
import { etiquetaCicloCobertura, ESTATUS_ALUMNO_COBERTURA, filtrarCoberturaParaExportar, type EstatusAlumnoCobertura,
  type PlanCoverageColumn, type PlanCoverageCycle, type PlanCoverageFilters } from '../../utils/planCoverageUtils';

interface Props {
  ciclosConPlanes: PlanCoverageCycle[];
  filtros: PlanCoverageFilters;
  columnas: readonly PlanCoverageColumn[];
  onCerrar: () => void;
}

export default function ExportarCoberturaPlanes({ ciclosConPlanes, filtros, columnas, onCerrar }: Props) {
  const id = useId();
  const [formato, setFormato] = useState<'pdf' | 'csv'>('pdf');
  const [todos, setTodos] = useState(filtros.cicloId === 'TODOS');
  const [seleccionados, setSeleccionados] = useState(() => ciclosConPlanes.some(ciclo => ciclo.cicloId === filtros.cicloId)
    ? [filtros.cicloId] : []);
  const exportables = useMemo(() => filtrarCoberturaParaExportar(ciclosConPlanes, filtros, todos ? null : seleccionados),
    [ciclosConPlanes, filtros, todos, seleccionados]);
  const filas = exportables.reduce((total, ciclo) => total + ciclo.entries.length, 0);

  function descargar() {
    if (!filas) return;
    const nombre = `cobertura_planes_pago_${new Date().toLocaleDateString('sv-SE')}`;
    if (formato === 'csv') {
      saveAs(new Blob([crearCoberturaCSV(exportables, columnas)], { type: 'text/csv;charset=utf-8;' }), `${nombre}.csv`, { autoBom: false });
    } else {
      createPlanCoveragePdf(exportables, {
        ciclo: todos ? 'Todos los ciclos con planes' : exportables.length === 1 ? etiquetaCicloCobertura(exportables[0])
          : `${exportables.length} ciclos seleccionados`,
        licenciatura: filtros.licenciaturas.join(', ') || 'Todas',
        estatusAlumnos: filtros.estatusAlumnos?.map(estatus => ESTATUS_ALUMNO_COBERTURA[estatus as EstatusAlumnoCobertura]).join(', '),
        tipo: filtros.tipos.join(', ') || 'Todos',
        observaciones: filtros.observaciones.join(', ') || 'Todas',
        integral: filtros.integral === 'TODOS' ? 'Todos' : filtros.integral === 'INTEGRAL' ? 'Solo integrales' : 'Sin integral',
        busqueda: filtros.busqueda.trim(),
        estado: filtros.estado === 'TODOS' ? 'Todos' : filtros.estado === 'SIN_PLAN' ? 'Sin plan'
          : filtros.estado === 'COMPLETO' ? 'Completos' : 'Incompletos',
      }, columnas).save(`${nombre}.pdf`);
    }
    onCerrar();
  }

  return (
    <ModalConfirmacion isOpen title="Exportar cobertura de planes de pago" wide
      onCancel={onCerrar} onConfirm={descargar} confirmDisabled={!filas} confirmText={`Descargar ${formato.toUpperCase()}`}
      message={<div className="space-y-4 text-left">
        <p>Se incluyen todas las filas que coincidan con los demás filtros y las columnas visibles.</p>
        <fieldset className="space-y-2">
          <legend className="font-semibold text-[var(--ui-texto)]">Formato</legend>
          <div className="flex flex-wrap gap-2">
            {(['pdf', 'csv'] as const).map(opcion => (
              <label key={opcion} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--ui-borde)] px-3">
                <input type="radio" name={`${id}-formato`} checked={formato === opcion} onChange={() => setFormato(opcion)} />
                {opcion.toUpperCase()}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-semibold text-[var(--ui-texto)]">Ciclos para exportar</legend>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--ui-borde)] px-3">
              <input type="radio" name={`${id}-ciclos`} checked={todos} onChange={() => setTodos(true)} />
              Todos los ciclos con planes
            </label>
            <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--ui-borde)] px-3">
              <input type="radio" name={`${id}-ciclos`} checked={!todos} onChange={() => setTodos(false)} />
              Elegir ciclos
            </label>
          </div>
          {!todos && <div className="grid max-h-52 gap-1 overflow-y-auto rounded-lg border border-[var(--ui-borde)] p-2 sm:grid-cols-2">
            {ciclosConPlanes.map(ciclo => <label key={ciclo.cicloId} className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-2 hover:bg-[var(--ui-suave)]">
              <input type="checkbox" checked={seleccionados.includes(ciclo.cicloId)}
                onChange={evento => {
                  const { checked } = evento.target;
                  setSeleccionados(previos => checked ? [...previos, ciclo.cicloId] : previos.filter(id => id !== ciclo.cicloId));
                }} />
              <span>{etiquetaCicloCobertura(ciclo)}</span>
            </label>)}
          </div>}
        </fieldset>
        <p role="status" className="font-medium text-[var(--ui-texto)]">
          {filas ? `${exportables.length} ${exportables.length === 1 ? 'ciclo' : 'ciclos'} · ${filas} ${filas === 1 ? 'fila' : 'filas'}`
            : exportables.length ? 'Los filtros actuales no devuelven filas para esos ciclos.' : 'Selecciona al menos un ciclo para exportar.'}
        </p>
      </div>}
    />
  );
}
