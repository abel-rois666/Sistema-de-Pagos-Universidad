import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';

const dialogosActivos = new Set<HTMLElement>();
const fondosAnteriores = new Map<HTMLElement, boolean>();
function actualizarFondosDialogo() {
  const superior = [...dialogosActivos].at(-1);
  for (const hijo of Array.from(document.body.children)) {
    if (!(hijo instanceof HTMLElement)) continue;
    if (!fondosAnteriores.has(hijo)) fondosAnteriores.set(hijo, hijo.inert);
    hijo.inert = Boolean(superior && !hijo.contains(superior)) || fondosAnteriores.get(hijo)!;
  }
  if (!dialogosActivos.size) {
    for (const [elemento, inert] of fondosAnteriores) elemento.inert = inert;
    fondosAnteriores.clear();
  }
}
import { AlertTriangle, Info, X } from 'lucide-react';

export interface ModalConfirmacionProps {
  isOpen: boolean;
  title: string;
  message: React.ReactNode;
  onConfirm?: () => void | Promise<unknown>;
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
  isAlert?: boolean;
  type?: 'danger' | 'warning' | 'info';
  busy?: boolean;
  confirmDisabled?: boolean;
  wide?: boolean;
}

export default function ModalConfirmacion({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  isAlert = false,
  type = 'warning',
  busy = false,
  confirmDisabled = false,
  wide = false
}: ModalConfirmacionProps) {
  const titleId = useId();
  const messageId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [errorOperacion, setErrorOperacion] = useState('');
  const bloqueo = useRef(false);
  const ocupado = busy || confirmando;
  const estado = useRef({ ocupado, onCancel, isAlert, onConfirm });
  estado.current = { ocupado, onCancel, isAlert, onConfirm };
  useEffect(() => {
    if (!isOpen) return;
    setErrorOperacion('');
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nodo: HTMLDivElement | null = dialog.current;
    if (nodo) { dialogosActivos.add(nodo); actualizarFondosDialogo(); }
    const focusables = () => Array.from(nodo?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]') || []).filter(el => el.getClientRects().length > 0);
    (focusables().find(el => el.dataset.cancelar === 'true') || focusables()[0] || nodo)?.focus();
    const teclado = (event: KeyboardEvent) => {
      // Solo el diálogo superior recibe Escape y Tab cuando hay diálogos anidados.
      const modales = document.querySelectorAll('[data-confirmacion="true"]');
      if (modales[modales.length - 1] !== nodo) return;
      // La lista de un selector administra su Escape/Tab antes de devolver el foco al campo.
      if (event.target instanceof Element && event.target.closest('[data-selector-busqueda-panel]')) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (!estado.current.ocupado) estado.current.onCancel();
      }
      if (event.key === 'Tab') {
        const elementos = focusables();
        const primero = elementos[0]; const ultimo = elementos[elementos.length - 1];
        if (!primero) { event.preventDefault(); nodo?.focus(); }
        else if (event.shiftKey && (document.activeElement === primero || !nodo?.contains(document.activeElement))) { event.preventDefault(); ultimo.focus(); }
        else if (!event.shiftKey && (document.activeElement === ultimo || !nodo?.contains(document.activeElement))) { event.preventDefault(); primero.focus(); }
      }
    };
    document.addEventListener('keydown', teclado, true);
    return () => {
      document.removeEventListener('keydown', teclado, true);
      if (nodo) { dialogosActivos.delete(nodo); actualizarFondosDialogo(); }
      if (anterior?.isConnected) anterior.focus({ preventScroll: true });
    };
  }, [isOpen]);
  const confirmar = async () => {
    if (bloqueo.current || ocupado || confirmDisabled || !onConfirm) return;
    bloqueo.current = true; setConfirmando(true); setErrorOperacion('');
    try { await onConfirm(); }
    catch (error) {
      const mensaje = error instanceof Error ? error.message : 'No se pudo completar la operación.';
      setErrorOperacion(mensaje); toast.error(mensaje);
    }
    finally { bloqueo.current = false; setConfirmando(false); }
  };
  if (!isOpen) return null;

  const Icon = type === 'info' ? Info : AlertTriangle;
  
  const estiloIcono = { danger: 'ui-estado-error', info: 'ui-estado-info', warning: 'ui-estado-aviso' }[type];
  const estiloConfirmar = type === 'danger' && !isAlert ? 'ui-boton-destructivo' : 'ui-boton-primario';

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div 
        ref={dialog}
        tabIndex={-1}
        data-confirmacion="true"
        className={`bg-[var(--ui-elevado)] text-[var(--ui-texto)] w-full ${wide ? 'max-w-3xl flex flex-col overflow-hidden' : 'max-w-md overflow-y-auto'} max-h-[calc(100dvh-2rem)] rounded-2xl border border-[var(--ui-borde)] shadow-xl`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        aria-busy={ocupado}
      >
        <div className={`px-4 pt-5 pb-4 sm:p-6 sm:pb-4 ${wide ? 'min-h-0 overflow-y-auto' : ''}`}>
          <div className="sm:flex sm:items-start">
            <div className={`mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full sm:mx-0 sm:h-10 sm:w-10 ${estiloIcono}`}>
              <Icon size={24} aria-hidden="true" />
            </div>
            <div className="mt-3 min-w-0 flex-1 text-center sm:mt-0 sm:ml-4 sm:text-left">
              <h3 className="ui-seccion" id={titleId}>
                {title}
              </h3>
              <div className="mt-2">
                <div id={messageId} className="text-sm ui-texto-secundario">
                  {message}
                </div>
                {errorOperacion && <p role="alert" className="mt-3 text-sm font-medium text-[var(--ui-error-texto)]">{errorOperacion}</p>}
              </div>
            </div>
          </div>
        </div>
        <div className="shrink-0 grid gap-2 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse border-t border-[var(--ui-borde)]">
          {onConfirm && (
            <button
              type="button"
              disabled={ocupado || (!isAlert && confirmDisabled)}
              className={`ui-boton ${estiloConfirmar}`}
              onClick={() => void confirmar()}
            >
              {ocupado && !isAlert ? 'Procesando…' : confirmText}
            </button>
          )}
          {!isAlert && (
            <button
              type="button"
              data-cancelar="true"
              disabled={ocupado}
              className="ui-boton ui-boton-secundario"
              onClick={onCancel}
            >
              {cancelText}
            </button>
          )}
        </div>
      </div>
    </div>, document.body
  );
}
