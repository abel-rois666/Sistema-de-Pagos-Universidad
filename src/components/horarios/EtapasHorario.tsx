import { ClipboardList, Grid2X2, WandSparkles } from 'lucide-react';

export type EtapaHorario = 'preparar' | 'generar' | 'revisar';

const etapas = [
  { id: 'preparar', titulo: 'Preparar', icono: ClipboardList },
  { id: 'generar', titulo: 'Generar', icono: WandSparkles },
  { id: 'revisar', titulo: 'Revisar', icono: Grid2X2 },
] as const;

export default function EtapasHorario({ etapa, hayBorrador, bloqueado, onCambiar }: {
  etapa: EtapaHorario;
  hayBorrador: boolean;
  bloqueado: boolean;
  onCambiar: (etapa: EtapaHorario) => void;
}) {
  return <nav aria-label="Etapas del horario" className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-suave)] p-1 sm:gap-2">
    {etapas.map(({ id, titulo, icono: Icono }) => <button key={id} type="button"
      aria-current={etapa === id ? 'step' : undefined}
      disabled={etapa !== id && (bloqueado || (id === 'revisar' && !hayBorrador))}
      onClick={() => onCambiar(id)}
      className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border px-1.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-blue-500 sm:gap-2 sm:text-sm ${etapa === id
        ? 'border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-600 dark:bg-blue-950/60 dark:text-blue-200'
        : 'border-transparent ui-texto-secundario enabled:hover:bg-[var(--ui-superficie)] disabled:cursor-not-allowed'}`}>
      <Icono size={16} className="hidden shrink-0 sm:block" aria-hidden="true"/> {titulo}
    </button>)}
  </nav>;
}
