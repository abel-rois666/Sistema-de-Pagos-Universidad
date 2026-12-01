import { ChevronRight, X } from 'lucide-react';

export interface ProgramaMostrado {
  nombre?: string;
  clave_legado?: string;
  carrera?: { nombre?: string } | null;
}

export function etiquetaProgramaExportacion(plan?: ProgramaMostrado | null) {
  return [plan?.carrera?.nombre, plan?.clave_legado, plan?.nombre].filter(Boolean).join(' · ') || 'Programa sin nombre';
}

interface Props {
  seleccion: { id: string; nombre: string; matricula?: string | null; programa: string }[];
  pendientes: number;
  maximo?: number;
  accion: string;
  onQuitar: (id: string) => void;
  onContinuar: () => void;
}

export default function SeleccionProgramasExportacion({
  seleccion, pendientes, maximo, accion, onQuitar, onContinuar,
}: Props) {
  return (
    <aside aria-label="Programas seleccionados"
      className="min-w-0 space-y-3 rounded-2xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="ui-seccion [color:var(--ui-texto)]">Programas seleccionados</h2>
        <span role="status" className="ui-texto-secundario text-sm font-semibold tabular-nums">
          {seleccion.length}{maximo && ` / ${maximo}`}
        </span>
      </div>
      {pendientes > 0 && <p role="status" className="ui-texto-secundario text-sm">
        {pendientes === 1 ? 'Preparando un programa…' : `Preparando ${pendientes} programas…`}
      </p>}
      {seleccion.length > 0 ? (
        <ul className="max-h-[min(22rem,45vh)] space-y-2 overflow-y-auto p-1">
          {seleccion.map(({ id, nombre, matricula, programa }) => (
            <li key={id} className="flex items-start gap-2 rounded-lg border border-[var(--ui-borde)] p-3">
              <div className="min-w-0 flex-1 break-words text-sm">
                <p className="font-semibold [color:var(--ui-texto)]">{nombre}</p>
                <p className="ui-texto-secundario">{matricula && `${matricula} · `}{programa}</p>
              </div>
              <button type="button" aria-label={`Quitar a ${nombre} · ${programa}`}
                className="ui-boton ui-boton-discreto shrink-0 !min-h-8 !px-2 !py-1"
                onClick={() => onQuitar(id)}>
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ui-texto-secundario text-sm">Marca los programas que quieras incluir en el lote.</p>
      )}
      <div className="border-t border-[var(--ui-borde)] pt-3">
        <button type="button" disabled={!seleccion.length || pendientes > 0}
          className="ui-boton ui-boton-primario w-full" onClick={onContinuar}>
          {accion} <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
