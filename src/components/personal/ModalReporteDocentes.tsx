import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react';
import toast from 'react-hot-toast';
import type { Docente } from '../../types';
import { useDialogoPersonal } from '../../hooks/useDialogoPersonal';
import { paginaDirectorio } from '../../personal/directorio';
import {
  COLUMNAS_REPORTE_DOCENTES, filtrarDocentesReporte, prepararPdfReporteDocentes, valoresReporteDocente,
  type ColumnaReporteDocentes, type DetalleReporteDocente, type EstadoReporteDocentes,
} from '../../reportes/reporteDocentes';
import { consultarDetallesReporteDocentes } from '../../services/directorioPersonalService';
import EstadoError from '../ui/EstadoError';
import './reporteDocentes.css';

const ESTADOS = [{ id: 'activos', titulo: 'Activos' }, { id: 'noActivos', titulo: 'No activos' }] as const;
const OPCIONES_COLUMNAS = COLUMNAS_REPORTE_DOCENTES.slice(1);
const TAMANO_PAGINA = 15;

interface Props {
  key?: string;
  docentes: readonly Docente[];
  onClose: () => void;
}

export default function ModalReporteDocentes({ docentes, onClose }: Props) {
  const id = useId();
  const { dialogo, teclado } = useDialogoPersonal(true, onClose);
  const [estados, setEstados] = useState<EstadoReporteDocentes[]>(ESTADOS.map(estado => estado.id));
  const [opcionales, setOpcionales] = useState<ColumnaReporteDocentes['id'][]>(OPCIONES_COLUMNAS.map(columna => columna.id));
  const [pagina, setPagina] = useState(1);
  const [orden, setOrden] = useState<'asc' | 'desc'>('asc');
  const [intento, setIntento] = useState(0);
  const [detalles, setDetalles] = useState<Map<string, DetalleReporteDocente>>(() => new Map());
  const [errorConsulta, setErrorConsulta] = useState(false);
  const [exportando, setExportando] = useState(false);
  const exportacion = useRef<AbortController | null>(null);

  const columnas = COLUMNAS_REPORTE_DOCENTES.filter(columna => columna.id === 'nombre' || opcionales.includes(columna.id));
  const requiereFicha = opcionales.includes('telefono') || opcionales.includes('formacion');
  const filas = useMemo(() => filtrarDocentesReporte(docentes, estados, orden), [docentes, estados, orden]);
  const { actual, paginas, desde, hasta } = paginaDirectorio(filas.length, pagina, TAMANO_PAGINA);
  const visibles = useMemo(() => filas.slice(desde, hasta), [filas, desde, hasta]);
  const pendientes = useMemo(
    () => requiereFicha ? visibles.filter(docente => docente.persona_id && !detalles.has(docente.id)) : [],
    [visibles, requiereFicha, detalles],
  );

  useEffect(() => {
    setErrorConsulta(false);
    if (!pendientes.length) return;
    const control = new AbortController();
    void consultarDetallesReporteDocentes(pendientes, control.signal).then(resultado => {
      if (!control.signal.aborted) setDetalles(previos => new Map<string, DetalleReporteDocente>([...previos, ...resultado]));
    }).catch(() => {
      if (!control.signal.aborted) setErrorConsulta(true);
    });
    return () => control.abort();
  }, [pendientes, intento]);

  useEffect(() => () => exportacion.current?.abort(), []);

  async function descargarPdf() {
    if (exportacion.current || !filas.length || pendientes.length) return;
    const control = new AbortController();
    exportacion.current = control;
    setExportando(true);
    try {
      const porConsultar = requiereFicha ? filas.filter(docente => docente.persona_id && !detalles.has(docente.id)) : [];
      const nuevos = await consultarDetallesReporteDocentes(porConsultar, control.signal);
      const completos = new Map<string, DetalleReporteDocente>([...detalles, ...nuevos]);
      const contexto = estados.length === 2 ? 'Docentes activos y no activos' : estados.includes('activos') ? 'Docentes activos' : 'Docentes no activos';
      const pdf = await prepararPdfReporteDocentes(filas, columnas, completos, contexto);
      if (control.signal.aborted) return;
      if (nuevos.size) setDetalles(completos);
      pdf.save('listado-de-docentes.pdf');
    } catch {
      if (!control.signal.aborted) toast.error('No se pudo generar el PDF. Vuelve a intentar la descarga.');
    } finally {
      exportacion.current = null;
      if (!control.signal.aborted) setExportando(false);
    }
  }

  const flecha = orden === 'asc' ? <ArrowUp size={16} aria-hidden="true" /> : <ArrowDown size={16} aria-hidden="true" />;
  const esperandoDetalles = pendientes.length > 0 && !errorConsulta;

  return createPortal(
    <div className="reporte-docentes-fondo">
      <div className="reporte-docentes" role="dialog" aria-modal="true" aria-labelledby={id} ref={dialogo} onKeyDown={teclado}>
        <header className="reporte-docentes-cabecera">
          <h2 className="ui-seccion" id={id}>Listado de docentes</h2>
          <button type="button" className="ui-boton ui-boton-discreto" aria-label="Cerrar reporte" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="reporte-docentes-cuerpo">
          <div className="reporte-docentes-filtros">
            <fieldset disabled={exportando}>
              <legend>Estatus docente</legend>
              <div className="reporte-docentes-opciones">
                {ESTADOS.map(estado => (
                  <label key={estado.id}>
                    <input type="checkbox" checked={estados.includes(estado.id)} onChange={evento => {
                      const marcado = evento.target.checked;
                      setEstados(previos => marcado ? [...previos, estado.id] : previos.filter(id => id !== estado.id));
                      setPagina(1);
                    }} />
                    {estado.titulo}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset disabled={exportando}>
              <legend>Columnas del listado</legend>
              <div className="reporte-docentes-opciones">
                {OPCIONES_COLUMNAS.map(columna => (
                  <label key={columna.id}>
                    <input type="checkbox" checked={opcionales.includes(columna.id)} onChange={evento => {
                      const marcado = evento.target.checked;
                      setOpcionales(previas => marcado ? [...previas, columna.id] : previas.filter(id => id !== columna.id));
                    }} />
                    {columna.titulo}
                  </label>
                ))}
              </div>
              <p>Nombre completo siempre se incluye.</p>
            </fieldset>
          </div>

          {errorConsulta && pendientes.length > 0 && (
            <EstadoError mensaje="No se pudo obtener el teléfono o la formación de esta página." onReintentar={() => setIntento(numero => numero + 1)} />
          )}
          {esperandoDetalles && <p className="ui-texto-secundario" role="status">Cargando datos de la ficha…</p>}

          {filas.length ? <>
            <div className="reporte-docentes-tabla" role="region" aria-label="Tabla del listado de docentes" tabIndex={0}>
              <table aria-busy={esperandoDetalles}>
                <thead className="ui-tabla-encabezado">
                  <tr>{columnas.map(columna => columna.id === 'nombre' ? (
                    <th key={columna.id} scope="col" aria-sort={orden === 'asc' ? 'ascending' : 'descending'}>
                      <button type="button" className="ui-tabla-orden" disabled={exportando} onClick={() => {
                        setOrden(orden === 'asc' ? 'desc' : 'asc');
                        setPagina(1);
                      }}>{columna.titulo}{flecha}</button>
                    </th>
                  ) : <th key={columna.id} scope="col" data-columna={columna.id}>{columna.titulo}</th>)}</tr>
                </thead>
                <tbody>
                  {visibles.map(docente => {
                    const detalle = detalles.get(docente.id);
                    const valores = valoresReporteDocente(docente, detalle);
                    return <tr key={docente.id}>{columnas.map(({ id }) => {
                      if (id === 'nombre') return <th scope="row" key={id}>{valores.nombre}</th>;
                      const sinConsultar = !detalle && docente.persona_id && (id === 'telefono' || id === 'formacion');
                      return <td key={id}>{sinConsultar ? (errorConsulta ? 'Sin consultar' : '…') : valores[id]?.trim() || '—'}</td>;
                    })}</tr>;
                  })}
                </tbody>
              </table>
            </div>
            {paginas > 1 && <nav className="ui-paginacion" aria-label="Páginas del listado de docentes">
              <div className="ui-paginacion-grupo">
                <button type="button" className="ui-boton ui-boton-secundario" disabled={actual === 1 || exportando} onClick={() => setPagina(actual - 1)}>Anterior</button>
                <span>Página {actual} de {paginas}</span>
                <button type="button" className="ui-boton ui-boton-secundario" disabled={actual === paginas || exportando} onClick={() => setPagina(actual + 1)}>Siguiente</button>
              </div>
            </nav>}
          </> : <p className="reporte-docentes-vacio">{estados.length ? 'No hay docentes para el estatus seleccionado.' : 'Selecciona al menos un estatus.'}</p>}
        </div>

        <footer className="reporte-docentes-pie">
          <p role="status">{exportando ? 'Preparando el PDF…' : filas.length ? `${desde + 1}–${hasta} de ${filas.length} docentes` : '0 docentes'}</p>
          <button type="button" className="ui-boton ui-boton-primario" disabled={!filas.length || pendientes.length > 0 || exportando} onClick={() => void descargarPdf()}>
            <Download size={17} aria-hidden="true" /> Descargar PDF
          </button>
        </footer>
      </div>
    </div>, document.body,
  );
}
