import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Save, X } from 'lucide-react';
import { useDialogoPersonal } from '../../hooks/useDialogoPersonal';

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

interface Props {
  titulo: string;
  subtitulo?: string;
  total: number;
  guardando: boolean;
  puedeGuardar?: boolean;
  textoGuardar: string;
  onCerrar: () => void;
  onGuardar: () => void;
  onEliminar?: () => void;
  children: ReactNode;
}

export default function DialogoFormularioPlanPago({ titulo, subtitulo, total, guardando,
  puedeGuardar = true, textoGuardar, onCerrar, onGuardar, onEliminar, children }: Props) {
  const tituloId = useId();
  const subtituloId = useId();
  const cerrar = () => { if (!guardando) onCerrar(); };
  const { dialogo, teclado } = useDialogoPersonal(true, cerrar);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-5">
      <div ref={dialogo} role="dialog" aria-modal="true" aria-labelledby={tituloId}
        aria-describedby={subtitulo ? subtituloId : undefined} aria-busy={guardando}
        onKeyDown={teclado} className="plan-pago-modal">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--ui-borde)] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 break-words">
            <h2 id={tituloId} className="ui-titulo">{titulo}</h2>
            {subtitulo && <p id={subtituloId} className="ui-texto-secundario mt-1 text-sm">{subtitulo}</p>}
          </div>
          <button type="button" className="ui-boton ui-boton-discreto shrink-0" aria-label="Cerrar formulario"
            disabled={guardando} onClick={cerrar}><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="plan-pago-cuerpo">
          <fieldset disabled={guardando} className="m-0 min-w-0 space-y-4 border-0 p-0">{children}</fieldset>
        </div>
        <footer className="plan-pago-pie">
          <div className="min-w-0">
            <p className="ui-texto-secundario text-sm">Total programado</p>
            <p className="break-words font-semibold tabular-nums">{moneda.format(total)}</p>
          </div>
          {onEliminar && <button type="button" className="ui-boton ui-boton-discreto plan-pago-eliminar"
            onClick={onEliminar} disabled={guardando}>Eliminar plan</button>}
          <div className="plan-pago-acciones">
            <button type="button" className="ui-boton ui-boton-secundario" disabled={guardando} onClick={cerrar}>Cancelar</button>
            <button type="button" className="ui-boton ui-boton-primario" disabled={guardando || !puedeGuardar} onClick={onGuardar}>
              {guardando ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <Save size={16} aria-hidden="true" />}
              {guardando ? 'Guardando…' : textoGuardar}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
