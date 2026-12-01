import { useEffect, useRef, type KeyboardEvent } from 'react';

const enfocables = (dialogo: HTMLDivElement | null) =>
  Array.from(dialogo?.querySelectorAll<HTMLElement>(
    'button, input, select, textarea, a[href], summary, [tabindex="0"]'
  ) || []).filter(nodo => nodo.tabIndex >= 0 && !nodo.matches(':disabled') && nodo.getClientRects().length > 0);

/** Contiene el foco y devuelve el control al botón que abrió la ficha. */
export function useDialogoPersonal(abierto:boolean,onCerrar:()=>void) {
  const dialogo=useRef<HTMLDivElement>(null),cerrar=useRef(onCerrar);cerrar.current=onCerrar;
  useEffect(()=>{if(!abierto)return;const anterior=document.activeElement as HTMLElement|null;
    enfocables(dialogo.current)[0]?.focus();
    const valor=document.body.style.overflow;document.body.style.overflow='hidden';
    return()=>{
      document.body.style.overflow=valor;
      if(!anterior?.isConnected)return;
      anterior.focus({preventScroll:true});
      queueMicrotask(()=>{
        if(document.activeElement===document.body&&anterior.isConnected)anterior.focus({preventScroll:true});
      });
    };
  },[abierto]);
  const teclado=(e:KeyboardEvent)=>{
    if (!dialogo.current?.contains(e.target as Node) || e.defaultPrevented) return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cerrar.current();}
    if(e.key!=='Tab')return;
    const nodos = enfocables(dialogo.current);
    const primero=nodos[0],ultimo=nodos.at(-1);
    if(e.shiftKey&&(document.activeElement===primero||!nodos.includes(document.activeElement as HTMLElement))){e.preventDefault();ultimo?.focus();}
    else if(!e.shiftKey&&document.activeElement===ultimo){e.preventDefault();primero?.focus();}
  };
  return {dialogo,teclado};
}
