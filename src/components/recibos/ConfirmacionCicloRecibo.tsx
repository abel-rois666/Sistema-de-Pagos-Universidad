import { useId, type Ref } from 'react';
import type { CicloEscolar } from '../../types';
import { formatCicloEscolar } from '../../utils/formatUtils';

interface Props {
  ciclo: CicloEscolar;
  confirmado: boolean;
  onConfirmar: (confirmado: boolean) => void;
  onCambiar: () => void;
  disabled: boolean;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

export default function ConfirmacionCicloRecibo({ ciclo, confirmado, onConfirmar, onCambiar, disabled, error, ref }: Props) {
  const errorId = useId();

  return <div className="min-w-0 flex-1">
    <div className="flex flex-wrap items-center gap-x-3">
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
        <input ref={ref} type="checkbox" checked={confirmado} disabled={disabled} aria-required="true"
          aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
          onChange={event => onConfirmar(event.target.checked)} className="size-4 shrink-0 accent-blue-600" />
        <span>Confirmo emitir este recibo en {formatCicloEscolar(ciclo)}.</span>
      </label>
      <button type="button" onClick={onCambiar} disabled={disabled} className="ui-boton ui-boton-discreto text-sm">
        Cambiar ciclo
      </button>
    </div>
    {error && <p id={errorId} role="alert" className="text-sm font-semibold text-[var(--ui-error-texto)]">{error}</p>}
  </div>;
}
