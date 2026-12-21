import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import { elegirLadoSelector, posicionarSelector, type LadoSelector, type PosicionSelector } from '../../utils/posicionSelector';

interface OpcionRecibo {
  value: string;
  label: string;
  estado?: string;
}

interface Props {
  id: string;
  etiqueta: string;
  placeholder: string;
  valor: string;
  textoSeleccionado: string;
  opciones: readonly OpcionRecibo[];
  limite: number;
  mostrarLupa?: boolean;
  disabled?: boolean;
  onChange: (valor: string) => void;
}

const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
const ALTO_MINIMO_LISTA = 96;
const MARGEN_CAMPO = 4;

export default function BuscadorRecibo({ id, etiqueta, placeholder, valor, textoSeleccionado,
  opciones, limite, mostrarLupa, disabled, onChange }: Props) {
  const listaId = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const ajustarVista = useRef<(() => void) | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [posicion, setPosicion] = useState<PosicionSelector>();
  const mostrarLista = abierto && !disabled;
  const listaVisible = mostrarLista && posicion !== undefined;
  const altoMaximo = mostrarLupa ? 240 : 224;
  const coincidencias = useMemo(() => {
    if (!mostrarLista) return [];
    const termino = normalizar(consulta ?? '');
    return termino ? opciones.filter(opcion => normalizar(opcion.label).includes(termino)) : opciones;
  }, [mostrarLista, consulta, opciones]);
  const visibles = coincidencias.slice(0, limite);
  const indiceActivo = Math.min(indice, visibles.length - 1);

  const abrir = () => {
    if (abierto) {
      if (!listaVisible) ajustarVista.current?.();
      return;
    }
    setIndice(Math.max(0, opciones.slice(0, limite).findIndex(opcion => opcion.value === valor)));
    setAbierto(true);
  };
  const cerrar = () => {
    setAbierto(false);
    setConsulta(null);
    setPosicion(undefined);
  };
  const elegir = (opcion: OpcionRecibo) => {
    onChange(opcion.value);
    cerrar();
  };

  useLayoutEffect(() => {
    const campo = entrada.current;
    if (!mostrarLista || !campo) return;
    const viewport = window.visualViewport;
    const contenido = campo.closest<HTMLElement>('.app-contenido');
    const desplazable = contenido ?? document.scrollingElement;
    const navegacion = campo.closest('.app-shell')?.querySelector<HTMLElement>('.nav-movil');
    let lado: LadoSelector | undefined;
    const colocar = (ajustar = false) => {
      const ancho = viewport?.width ?? window.innerWidth;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const bordeSuperior = Math.max(y, contenido?.getBoundingClientRect().top ?? y);
      const barra = navegacion?.getBoundingClientRect();
      const bordeInferior = Math.min(y + (viewport?.height ?? window.innerHeight), barra?.height ? barra.top : Infinity);
      const altoVisible = bordeInferior - bordeSuperior;
      const altura = Math.min((lista.current?.scrollHeight ?? 0) + 2, altoMaximo);
      const minimo = Math.min(ALTO_MINIMO_LISTA, altura);
      const calcular = (rect: DOMRect, direccion: LadoSelector, movimiento = 0) => posicionarSelector(
        { left: rect.left - x, top: rect.top - bordeSuperior - movimiento,
          bottom: rect.bottom - bordeSuperior - movimiento, width: rect.width },
        { width: ancho, height: altoVisible }, altura, direccion,
      );
      let rect = campo.getBoundingClientRect();
      if (ajustar && desplazable && altoVisible >= rect.height + 2 * MARGEN_CAMPO) {
        if (rect.top < bordeSuperior) desplazable.scrollTop += rect.top - bordeSuperior - MARGEN_CAMPO;
        else if (rect.bottom > bordeInferior) desplazable.scrollTop += rect.bottom - bordeInferior + MARGEN_CAMPO;
        rect = campo.getBoundingClientRect();
      }
      if (rect.top < bordeSuperior - 1 || rect.bottom > bordeInferior + 1 || rect.right <= x || rect.left >= x + ancho) {
        setPosicion(undefined);
        return;
      }

      if (ajustar || !lado) {
        const espacio = { abajo: calcular(rect, 'abajo').maxHeight, arriba: calcular(rect, 'arriba').maxHeight };
        lado = elegirLadoSelector(espacio, minimo, lado);
        if (ajustar && desplazable && espacio[lado] < minimo) {
          // Solo desplazar si ambos lados necesitan espacio; conservar visible el campo.
          const abajo = Math.max(0, Math.min(rect.top - bordeSuperior - MARGEN_CAMPO,
            desplazable.scrollHeight - desplazable.clientHeight - desplazable.scrollTop));
          const arriba = Math.max(0, Math.min(bordeInferior - rect.bottom - MARGEN_CAMPO, desplazable.scrollTop));
          const posible = { abajo: calcular(rect, 'abajo', abajo).maxHeight, arriba: calcular(rect, 'arriba', -arriba).maxHeight };
          lado = elegirLadoSelector(posible, minimo, lado);
          const margen = lado === 'abajo' ? abajo : arriba;
          const avance = Math.max(0, margen - Math.max(0, posible[lado] - minimo));
          desplazable.scrollTop += lado === 'abajo' ? avance : -avance;
          rect = campo.getBoundingClientRect();
        }
      }
      const siguiente = calcular(rect, lado);
      if (siguiente.maxHeight === 0) setPosicion(undefined);
      else setPosicion({ ...siguiente, left: siguiente.left + x,
        top: siguiente.top === undefined ? undefined : siguiente.top + bordeSuperior,
        bottom: siguiente.bottom === undefined ? undefined : siguiente.bottom + window.innerHeight - bordeInferior,
      });
    };
    const desplazar = (e: Event) => { if (e.target !== lista.current) colocar(); };
    const redimensionar = () => colocar(true);
    ajustarVista.current = redimensionar;
    redimensionar();
    const observador = new ResizeObserver(() => colocar());
    observador.observe(campo);
    window.addEventListener('resize', redimensionar);
    window.addEventListener('scroll', desplazar, true);
    viewport?.addEventListener('resize', redimensionar);
    viewport?.addEventListener('scroll', desplazar);
    return () => {
      ajustarVista.current = null;
      observador.disconnect();
      window.removeEventListener('resize', redimensionar);
      window.removeEventListener('scroll', desplazar, true);
      viewport?.removeEventListener('resize', redimensionar);
      viewport?.removeEventListener('scroll', desplazar);
    };
  }, [mostrarLista, altoMaximo]);

  useLayoutEffect(() => {
    if (!mostrarLista || !lista.current) return;
    const panel = lista.current;
    const opcion = panel.querySelector<HTMLElement>('[data-activa="true"]');
    if (!opcion) return;
    const inicio = opcion.offsetTop;
    const fin = inicio + opcion.offsetHeight;
    if (inicio < panel.scrollTop) panel.scrollTop = inicio;
    else if (fin > panel.scrollTop + panel.clientHeight) panel.scrollTop = fin - panel.clientHeight;
  }, [indiceActivo, posicion, mostrarLista, consulta]);

  return (
    <div className="recibo-buscador">
      {mostrarLupa && !textoSeleccionado && consulta === null && <Search size={16} aria-hidden="true" />}
      <input aria-keyshortcuts="Control+K Meta+K" id={id} ref={entrada} type="text" role="combobox" aria-label={etiqueta}
        aria-autocomplete="list" aria-expanded={listaVisible} aria-controls={listaVisible ? listaId : undefined}
        aria-activedescendant={listaVisible && indiceActivo >= 0 ? `${listaId}-${indiceActivo}` : undefined}
        autoComplete="off" disabled={disabled} placeholder={placeholder}
        value={mostrarLista ? consulta ?? textoSeleccionado : textoSeleccionado}
        onFocus={abrir} onClick={abrir} onBlur={cerrar}
        onChange={e => {
          const texto = e.target.value;
          setConsulta(texto);
          setAbierto(true);
          setIndice(0);
          if (!texto && textoSeleccionado) onChange('');
        }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!listaVisible) abrir();
            else setIndice(Math.max(0, Math.min(visibles.length - 1, indiceActivo + (e.key === 'ArrowDown' ? 1 : -1))));
          }
          if (e.key === 'Enter' && mostrarLista) {
            e.preventDefault();
            if (listaVisible && visibles[indiceActivo]) elegir(visibles[indiceActivo]);
          }
          if (e.key === 'Escape' && mostrarLista) {
            e.preventDefault();
            e.stopPropagation();
            cerrar();
          }
        }} />
      {mostrarLista && createPortal(
        <div ref={lista} id={listaId} role="listbox" aria-label={etiqueta} className="recibo-buscador-lista"
          style={posicion ? { ...posicion, maxHeight: Math.min(posicion.maxHeight, altoMaximo) }
            : { visibility: 'hidden', top: 0, left: 0, maxHeight: 0 }}>
          {visibles.map((opcion, i) => (
            <div key={opcion.value} id={`${listaId}-${i}`} role="option" aria-selected={opcion.value === valor}
              data-activa={i === indiceActivo} data-plan={opcion.value.startsWith('PLAN_')}
              onMouseDown={e => e.preventDefault()} onClick={() => elegir(opcion)}>
              <span>{opcion.label}</span>
              {opcion.estado && <span className={['EGRESADO', 'TITULADO'].includes(opcion.estado) ? 'recibo-estado-egreso' : 'recibo-estado-alerta'}>{opcion.estado}</span>}
            </div>
          ))}
          {!visibles.length && <p role="status">No se encontraron coincidencias.</p>}
          {coincidencias.length > visibles.length && <p role="status">Escribe más caracteres para acotar los resultados.</p>}
        </div>, document.body)}
    </div>
  );
}
