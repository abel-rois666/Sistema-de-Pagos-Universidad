import { Check, Loader2 } from 'lucide-react';

interface Props {
  key?: string;
  nombre: string;
  matricula?: string | null;
  programa: string;
  seleccionado: boolean;
  preparando: boolean;
  onCambiarSeleccion: () => void;
}

export default function OpcionProgramaExportacion({
  nombre, matricula, programa, seleccionado, preparando, onCambiarSeleccion,
}: Props) {
  return (
    <button
      type="button"
      aria-pressed={seleccionado}
      aria-disabled={preparando}
      onClick={() => { if (!preparando) onCambiarSeleccion(); }}
      className="ui-opcion-programa grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3"
    >
      <span aria-hidden="true" className={`mt-0.5 grid size-5 place-items-center rounded border ${
        seleccionado ? 'ui-estado-info border-current' : 'ui-texto-secundario border-[var(--ui-borde-control)]'
      }`}>
        {preparando && <Loader2 size={14} className="animate-spin" />}
        {seleccionado && <Check size={14} strokeWidth={3} />}
      </span>
      <span className="grid gap-1">
        <span className="font-semibold">{nombre}</span>
        <span className="ui-texto-secundario text-sm">Matrícula {matricula || 'sin registrar'}</span>
        <span className="ui-enlace text-sm">{programa}</span>
        {preparando && <span className="ui-texto-secundario text-xs">Preparando…</span>}
      </span>
    </button>
  );
}
