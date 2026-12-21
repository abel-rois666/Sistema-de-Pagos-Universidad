import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export default function BloquePreparacionHorario({ id, titulo, resumen, abierto, onAlternar, children }: {
  id: string;
  titulo: string;
  resumen: string;
  abierto: boolean;
  onAlternar: () => void;
  children: ReactNode;
}) {
  return <section className="min-w-0 rounded-2xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)]">
    <h2>
      <button type="button" id={id} aria-expanded={abierto} aria-controls={`${id}-contenido`}
        onClick={onAlternar}
        className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-left hover:bg-[var(--ui-suave)] focus-visible:outline-2 focus-visible:outline-blue-500">
        <span className="flex flex-1 items-center gap-2 font-bold">
          <ChevronDown size={17} className={abierto ? 'rotate-180' : undefined} aria-hidden="true"/>
          {titulo}
        </span>
        <span className="text-sm ui-texto-secundario">{resumen}</span>
      </button>
    </h2>
    <div id={`${id}-contenido`} hidden={!abierto} className="space-y-4 border-t border-[var(--ui-borde)] p-4">
      {children}
    </div>
  </section>;
}
