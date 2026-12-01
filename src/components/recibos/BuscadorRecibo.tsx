import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import { posicionarSelector, type PosicionSelector } from '../../utils/posicionSelector';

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

export default function BuscadorRecibo({ id, etiqueta, placeholder, valor, textoSeleccionado,
  opciones, limite, mostrarLupa, disabled, onChange }: Props) {
  const listaId = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [posicion, setPosicion] = useState<PosicionSelector>();
  const mostrarLista = abierto && !disabled;
  const coincidencias = useMemo(() => {
    if (!mostrarLista) return [];
    const termino = normalizar(consulta ?? '');
    return termino ? opciones.filter(opcion => normalizar(opcion.label).includes(termino)) : opciones;
  }, [mostrarLista, consulta, opciones]);
  const visibles = coincidencias.slice(0, limite);
  const indiceActivo = Math.min(indice, visibles.length - 1);

  const abrir = () => {
    if (abierto) return;
    setIndice(Math.max(0, opciones.slice(0, limite).findIndex(opcion => opcion.value === valor)));
    setAbierto(true);
  };
  const cerrar = () => {
    setAbierto(false);
    setConsulta(null);
  };
  const elegir = (opcion: OpcionRecibo) => {
    onChange(opcion.value);
    cerrar();
  };

  useLayoutEffect(() => {
    const campo = entrada.current;
    if (!mostrarLista || !campo) return;
    const viewport = window.visualViewport;
    const colocar = () => {
      const rect = campo.getBoundingClientRect();
      const altura = Math.min(lista.current?.scrollHeight || 240, mostrarLupa ? 240 : 224);
      const ancho = viewport?.width ?? window.innerWidth;
      const alto = viewport?.height ?? window.innerHeight;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const siguiente = posicionarSelector({ left: rect.left - x, top: rect.top - y, bottom: rect.bottom - y, width: rect.width },
        { width: ancho, height: alto }, altura);
      setPosicion({
        ...siguiente,
        left: siguiente.left + x,
        top: siguiente.top === undefined ? undefined : siguiente.top + y,
        bottom: siguiente.bottom === undefined ? undefined : siguiente.bottom + window.innerHeight - alto - y,
      });
    };
    const desplazar = (e: Event) => { if (e.target !== lista.current) colocar(); };
    colocar();
    const observador = new ResizeObserver(colocar);
    observador.observe(campo);
    window.addEventListener('resize', colocar);
    window.addEventListener('scroll', desplazar, true);
    viewport?.addEventListener('resize', colocar);
    viewport?.addEventListener('scroll', colocar);
    return () => {
      observador.disconnect();
      window.removeEventListener('resize', colocar);
      window.removeEventListener('scroll', desplazar, true);
      viewport?.removeEventListener('resize', colocar);
      viewport?.removeEventListener('scroll', colocar);
    };
  }, [mostrarLista, coincidencias, mostrarLupa]);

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
      <input id={id} ref={entrada} type="text" role="combobox" aria-label={etiqueta}
        aria-autocomplete="list" aria-expanded={mostrarLista} aria-controls={mostrarLista ? listaId : undefined}
        aria-activedescendant={mostrarLista && indiceActivo >= 0 ? `${listaId}-${indiceActivo}` : undefined}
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
            if (!mostrarLista) abrir();
            else setIndice(Math.max(0, Math.min(visibles.length - 1, indiceActivo + (e.key === 'ArrowDown' ? 1 : -1))));
          }
          if (e.key === 'Enter' && mostrarLista) {
            e.preventDefault();
            if (visibles[indiceActivo]) elegir(visibles[indiceActivo]);
          }
          if (e.key === 'Escape' && mostrarLista) {
            e.preventDefault();
            e.stopPropagation();
            cerrar();
          }
        }} />
      {mostrarLista && createPortal(
        <div ref={lista} id={listaId} role="listbox" aria-label={etiqueta} className="recibo-buscador-lista"
          style={posicion ? { ...posicion, maxHeight: Math.min(posicion.maxHeight, mostrarLupa ? 240 : 224) } : { visibility: 'hidden' }}>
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
