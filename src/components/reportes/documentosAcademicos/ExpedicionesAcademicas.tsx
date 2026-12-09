import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import ModalConfirmacion from '../../ui/ModalConfirmacion';
import { fechaCortaDocumento } from '../../../reportes/documentosAcademicos/dominio';
import { direccionVerificacion, referenciaExpedicion, TIPOS_EXPEDICION, type ExpedicionAcademica } from '../../../reportes/documentosAcademicos/verificacion';
import { listarExpediciones, recuperarPdfExpedicion, revocarExpedicion } from '../../../reportes/documentosAcademicos/expedicionesService';

const POR_PAGINA = 10;
const fechaArchivo = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Mexico_City' });
export default function ExpedicionesAcademicas({ programa, revision, onRevocada }: {
  programa: string; revision: number; onRevocada: (codigo: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [filas, setFilas] = useState<ExpedicionAcademica[]>([]);
  const [estado, setEstado] = useState<'consultando' | 'listo' | 'error'>('consultando');
  const [motivo, setMotivo] = useState('');
  const [seleccion, setSeleccion] = useState<ExpedicionAcademica | null>(null);
  const [intento, reintentar] = useState(0);
  const [pdfAbierto, setPdfAbierto] = useState<{ url: string; referencia: string } | null>(null);
  const [descargando, setDescargando] = useState('');
  const descarga = useRef<AbortController | null>(null);

  useEffect(() => () => descarga.current?.abort(), []);
  useEffect(() => {
    if (pdfAbierto) return () => URL.revokeObjectURL(pdfAbierto.url);
  }, [pdfAbierto]);

  useEffect(() => {
    if (!abierto) return;
    const controlador = new AbortController();
    setEstado('consultando');
    listarExpediciones(programa, pagina, controlador.signal).then(datos => {
      if (controlador.signal.aborted) return;
      setFilas(datos);
      setEstado('listo');
    }).catch(() => { if (!controlador.signal.aborted) setEstado('error'); });
    return () => controlador.abort();
  }, [abierto, programa, pagina, revision, intento]);

  async function abrirParaReimpresion(fila: ExpedicionAcademica) {
    if (descarga.current) return;
    const controlador = new AbortController();
    descarga.current = controlador;
    setDescargando(fila.codigo);
    try {
      const pdf = await recuperarPdfExpedicion(fila.codigo, programa, controlador.signal);
      if (!controlador.signal.aborted) {
        setPdfAbierto({ url: URL.createObjectURL(pdf), referencia: referenciaExpedicion(fila.codigo) });
      }
    } catch (error) {
      if (!controlador.signal.aborted) {
        toast.error(error instanceof Error ? error.message : 'No se pudo recuperar el PDF.');
        reintentar(v => v + 1);
      }
    } finally {
      descarga.current = null;
      if (!controlador.signal.aborted) setDescargando('');
    }
  }

  return <>
    <details className="da-campos" onToggle={evento => setAbierto(evento.currentTarget.open)}>
      <summary>Expediciones con QR de este programa</summary>
      <div className="da-campos-cuerpo">
        {estado === 'consultando' && <p role="status">Consultando expediciones…</p>}
        {estado === 'error' && <div role="alert" className="da-aviso">
          No se pudo consultar el registro de expediciones.
          <button type="button" className="ui-boton ui-boton-secundario" onClick={() => reintentar(v => v + 1)}>Reintentar</button>
        </div>}
        {estado === 'listo' && (filas.length ? <ul className="da-expediciones">
          {filas.slice(0, POR_PAGINA).map(fila => {
            const vence = fila.archivo_hasta ? new Date(fila.archivo_hasta) : null;
            const reimprimible = fila.vigente && vence !== null && vence.getTime() > Date.now();
            return <li key={fila.codigo}>
            <div>
              <strong>{TIPOS_EXPEDICION[fila.tipo]}</strong>
              <p className="da-nota">{fechaCortaDocumento(fila.fecha_expedicion)} · {fila.vigente ? 'Vigente' : 'Revocada'}
                {fila.folio ? ` · Folio ${fila.folio}` : ''}</p>
              <p className="da-nota">{reimprimible && vence
                ? `PDF disponible hasta el ${fechaArchivo.format(vence)} (Ciudad de México)`
                : 'PDF no disponible para reimpresión'}</p>
            </div>
            <div className="da-enlaces-expedicion">
              <a className="ui-boton ui-boton-discreto" href={direccionVerificacion(window.location.href, fila.codigo)}
                target="_blank" rel="noreferrer" aria-label={`Consultar expedición ${referenciaExpedicion(fila.codigo)}`}>
                {referenciaExpedicion(fila.codigo)}
              </a>
              {reimprimible && <button type="button" className="ui-boton ui-boton-secundario" disabled={Boolean(descargando)}
                onClick={() => abrirParaReimpresion(fila)}>{descargando === fila.codigo ? 'Abriendo PDF…' : 'Reimprimir'}</button>}
              {fila.vigente && <button type="button" className="ui-boton ui-boton-secundario" disabled={Boolean(descargando)} onClick={() => {
                setMotivo(''); setSeleccion(fila);
              }}>Revocar</button>}
            </div>
          </li>;
          })}
        </ul> : <p className="da-nota">Este programa todavía no tiene expediciones con QR.</p>)}
        {estado === 'listo' && (pagina > 1 || filas.length > POR_PAGINA) &&
          <div className="da-navegacion-expedicion">
            <button type="button" className="ui-boton ui-boton-secundario" disabled={pagina === 1} onClick={() => setPagina(v => v - 1)}>Anterior</button>
            <span>Página {pagina}</span>
            <button type="button" className="ui-boton ui-boton-secundario" disabled={filas.length <= POR_PAGINA} onClick={() => setPagina(v => v + 1)}>Siguiente</button>
          </div>}
      </div>
    </details>
    {pdfAbierto && <ModalConfirmacion isOpen wide type="info" title="Reimprimir PDF original"
      message={<div className="da-dialogo">
        <a className="ui-boton ui-boton-secundario w-fit" href={pdfAbierto.url} target="_blank" rel="noreferrer">Abrir para imprimir</a>
        <iframe title={`PDF original de ${pdfAbierto.referencia}`} src={pdfAbierto.url} className="da-reimpresion-pdf" />
      </div>}
      cancelText="Cerrar" onCancel={() => setPdfAbierto(null)} />}
    {seleccion && <ModalConfirmacion isOpen type="danger" title="Revocar expedición"
      message={<div className="da-dialogo">
        <p>La consulta pública de {referenciaExpedicion(seleccion.codigo)} mostrará que la expedición fue revocada.</p>
        <label className="da-campo">Motivo de revocación
          <textarea className="ui-campo" rows={3} value={motivo} maxLength={500} onChange={evento => setMotivo(evento.currentTarget.value)} />
        </label>
      </div>}
      confirmText="Revocar expedición" confirmDisabled={motivo.trim().length < 5} onCancel={() => setSeleccion(null)}
      onConfirm={async () => {
        await revocarExpedicion(seleccion.codigo, programa, motivo);
        onRevocada(seleccion.codigo);
        setSeleccion(null);
        reintentar(v => v + 1);
        toast.success('Expedición revocada.');
      }} />}
  </>;
}
