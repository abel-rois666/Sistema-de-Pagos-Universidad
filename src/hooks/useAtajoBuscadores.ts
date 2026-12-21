import { useEffect } from 'react';

const buscadores = 'input[type="search"], input[role="searchbox"], input[aria-keyshortcuts~="Control+K"]';
const modales = 'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
const selectores = 'button[data-atajo-buscador][aria-expanded="false"]:not(:disabled)';

function estaVisible(elemento: HTMLElement) {
  return elemento.getClientRects().length > 0 &&
    getComputedStyle(elemento).visibility === 'visible' &&
    !elemento.closest('[hidden], [inert], [aria-hidden="true"]');
}

/** Limita el atajo al diálogo activo y recorre los buscadores visibles de la sección. */
export function useAtajoBuscadores() {
  useEffect(() => {
    const enfocar = (evento: KeyboardEvent) => {
      if (evento.defaultPrevented || evento.isComposing || evento.repeat || evento.altKey ||
          evento.shiftKey || !(evento.ctrlKey || evento.metaKey) || evento.key.toLowerCase() !== 'k') return;

      const activo = document.activeElement;
      const dialogo = [...document.querySelectorAll<HTMLElement>(modales)].filter(estaVisible).at(-1);
      const ambito = dialogo || document;
      if (activo instanceof HTMLButtonElement && ambito.contains(activo) && activo.matches(selectores)) {
        evento.preventDefault();
        activo.click();
        return;
      }
      const disponibles = [...ambito.querySelectorAll<HTMLInputElement>(buscadores)]
        .filter(campo => !campo.matches(':disabled, [readonly], [aria-disabled="true"]') && estaVisible(campo));
      if (!disponibles.length) {
        const selector = [...ambito.querySelectorAll<HTMLButtonElement>(selectores)].find(estaVisible);
        if (selector) {
          evento.preventDefault();
          selector.click();
        }
        return;
      }

      const actual = disponibles.findIndex(campo => campo === activo);
      const destino = disponibles[(actual + 1) % disponibles.length];
      evento.preventDefault();
      destino.focus();
      destino.select();
    };

    window.addEventListener('keydown', enfocar);
    return () => window.removeEventListener('keydown', enfocar);
  }, []);
}
