import { Fragment, useEffect, useRef, useState, type RefCallback } from 'react';
import { ArrowLeft, Download, Layers, RefreshCw, Upload } from 'lucide-react';
import { useProteccionCaptura } from '../../../app/ProteccionCaptura';
import { useLoteTitulos } from '../../../hooks/useLoteTitulos';
import { useAppStore } from '../../../store/useAppStore';
import { datosProgramaDocumento, type VersionDocumentoTitulacion } from '../../../titulacion/documentos/dominio';
import { puedePrepararVersion, VERSIONES_TITULO, type FilaLoteTitulo } from '../../../titulacion/documentos/loteTitulos';
import ModalConfirmacion from '../../ui/ModalConfirmacion';
import PasosAsistente from '../../ui/PasosAsistente';
import DetalleLoteTitulo, { motivoFilaTitulo } from './DetalleLoteTitulo';
import './generacionLoteTitulos.css';

const TAMANO_PAGINA = 6;
const VERSIONES: Record<'digital' | 'impresion' | 'ambas', VersionDocumentoTitulacion[]> = {
  digital: ['digital'], impresion: ['impresion'], ambas: ['digital', 'impresion'],
};
const ETAPAS = ['Adjuntar archivos', 'Revisar documentos', 'Descargar ZIP'];

function estadoVersion(fila: FilaLoteTitulo, version: VersionDocumentoTitulacion, duplicado: boolean) {
  if (!puedePrepararVersion(fila, version, duplicado)) return { texto: 'Pendiente', estilo: 'aviso' };
  if (fila.exportadas.includes(version)) return { texto: 'Generado', estilo: 'exito' };
  if (fila.erroresPdf?.[version]) return { texto: 'Error al generar', estilo: 'aviso' };
  if (fila.revisadas.includes(version)) return { texto: 'Lista', estilo: 'exito' };
  return { texto: 'Por revisar', estilo: 'info' };
}

export default function GeneracionLoteTitulos({ onModalidades, focoTitulo }: { onModalidades: () => void; focoTitulo: RefCallback<HTMLHeadingElement> }) {
  const [modo, setModo] = useState<keyof typeof VERSIONES>('impresion');
  const [paso, setPaso] = useState(1);
  const [pagina, setPagina] = useState(1);
  const [filtro, setFiltro] = useState('todas');
  const [activa, setActiva] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<FilaLoteTitulo | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const focoResumen = useRef<HTMLHeadingElement>(null);
  const controlFiltro = useRef<HTMLSelectElement>(null);
  const enlaceZip = useRef<HTMLAnchorElement>(null);
  const solicitandoFoco = useRef(false);
  const admin = useAppStore(s => s.currentUser?.rol === 'ADMINISTRADOR');
  const versiones = VERSIONES[modo];
  const lote = useLoteTitulos(versiones);
  const bloquear = Boolean(lote.progreso);
  const salir = useProteccionCaptura(Boolean(lote.filas.length || lote.fotos.length), bloquear);
  const totalListas = lote.piezasListas.length;
  const resumenVersiones = versiones.map(version => {
    const cantidad = lote.piezasListas.filter(pieza => pieza.version === version).length;
    return `${VERSIONES_TITULO[version]} ${cantidad}`;
  }).join(' · ');
  const zipParcial = lote.pendientes > 0;
  const fotosAsignadas = new Set(lote.filas.map(fila => fila.foto?.archivo));
  const fotosSinAsignar = lote.fotos.filter(foto => !fotosAsignadas.has(foto)).length;
  const filtradas = lote.filas.filter(fila => filtro === 'todas' || versiones.some(version => {
    const { texto } = estadoVersion(fila, version, lote.duplicados.has(fila.id));
    return filtro === 'listas' ? texto === 'Lista' || texto === 'Error al generar' : texto !== 'Lista' && texto !== 'Generado';
  }));
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / TAMANO_PAGINA));
  const paginaVigente = Math.min(pagina, totalPaginas);
  const visibles = filtradas.slice((paginaVigente - 1) * TAMANO_PAGINA, paginaVigente * TAMANO_PAGINA);
  const activaVisible = visibles.some(fila => fila.id === activa);

  useEffect(() => {
    if (!activa || paso === 1) return;
    if (activaVisible) document.getElementById('detalle-lote-titulo-encabezado')?.focus();
    else { setActiva(null); controlFiltro.current?.focus(); }
  }, [activa, activaVisible]);
  useEffect(() => {
    if (solicitandoFoco.current) { focoResumen.current?.focus(); solicitandoFoco.current = false; }
  }, [paso]);
  useEffect(() => {
    if (lote.paquete) { setPaso(3); enlaceZip.current?.focus(); }
  }, [lote.paquete]);

  function irAlPaso(siguiente: number) { solicitandoFoco.current = true; setActiva(null); setPaso(siguiente); }

  function cerrarDetalle(id: string) {
    setActiva(null);
    document.getElementById(`lote-titulos-accion-${id}`)?.focus();
  }

  async function reemplazarXml(id: string, archivo: File) {
    await lote.cargarXml([archivo], id);
    requestAnimationFrame(() => {
      const destino = document.getElementById(`lote-titulos-accion-${id}`);
      if (destino) destino.focus();
      else controlFiltro.current?.focus();
    });
  }

  return <main className="documentos-tit documentos-tit-lote">
    <header className="documentos-tit-cabecera">
      <button type="button" className="ui-boton ui-boton-discreto" onClick={() => salir(onModalidades)}>
        <ArrowLeft size={17} aria-hidden="true" /> Cambiar modalidad
      </button>
      <h1 className="ui-titulo documentos-tit-destino" tabIndex={-1} ref={focoTitulo}>Generar títulos por lote</h1>
      <p className="ui-texto-secundario text-sm">Revisa los XML autenticados y descarga en un ZIP los títulos y diplomas que estén listos.</p>
    </header>
    <PasosAsistente paso={paso} etapas={ETAPAS} />

    <fieldset className="documentos-tit-operacion" disabled={bloquear}>
      <legend className="sr-only">Preparar el lote de titulación</legend>
      {paso === 1 && <section className="documentos-tit-panel">
        <h2 className="ui-seccion" ref={focoResumen} tabIndex={-1}>Adjuntar archivos</h2>
        <div className="documentos-tit-campos">
          <div>
            <label htmlFor="lote-version-titulo">Versiones a generar</label>
            <select id="lote-version-titulo" className="ui-campo w-full" value={modo} onChange={evento => setModo(evento.currentTarget.value as keyof typeof VERSIONES)}>
              <option value="impresion">Impresión sin foto</option><option value="digital">Digital con foto</option><option value="ambas">Digital e impresión</option>
            </select>
          </div>
        </div>
        <div className="lote-titulos-archivos">
          <div className="lote-titulos-entrada">
            <h3 className="font-semibold">XML autenticados</h3>
            <p className="ui-texto-secundario text-sm">Selecciona los XML recibidos del MET. El lote busca cada expediente por la CURP y los datos de su programa.</p>
            <label className="ui-boton ui-boton-secundario documentos-tit-archivo w-fit">
              <Upload size={16} aria-hidden="true" /> Adjuntar XML
              <input type="file" multiple accept=".xml,text/xml,application/xml" onChange={evento => {
                const control: HTMLInputElement = evento.currentTarget;
                const archivos = Array.from(control.files ?? []);
                control.value = '';
                if (archivos.length) void lote.cargarXml(archivos);
              }} />
            </label>
            <p className="text-sm font-medium">{lote.filas.length} archivos en el lote</p>
          </div>
          {modo !== 'impresion' && <div className="lote-titulos-entrada">
            <h3 className="font-semibold">Fotografías digitales</h3>
            <p className="ui-texto-secundario text-sm">Si el archivo se llama como el folio de control, se sugiere la foto. Los nombres genéricos quedan disponibles para asignación manual.</p>
            <label className="ui-boton ui-boton-secundario documentos-tit-archivo w-fit">
              <Upload size={16} aria-hidden="true" /> Adjuntar fotos
              <input type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={evento => {
                const control: HTMLInputElement = evento.currentTarget;
                const archivos = Array.from(control.files ?? []);
                control.value = '';
                if (archivos.length) lote.cargarFotos(archivos);
              }} />
            </label>
            <p className="text-sm font-medium">{lote.fotos.length} fotos cargadas{fotosSinAsignar > 0 && ` · ${fotosSinAsignar} sin asignar`}</p>
          </div>}
        </div>
        <button type="button" className="ui-boton ui-boton-primario w-fit" disabled={!lote.filas.length} onClick={() => irAlPaso(2)}>
          Revisar {lote.filas.length || ''} {lote.filas.length === 1 ? 'documento' : 'documentos'}
        </button>
      </section>}

      {paso > 1 && <>
        <section className="documentos-tit-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="ui-seccion" ref={focoResumen} tabIndex={-1}>Revisar documentos</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ui-boton ui-boton-secundario" onClick={() => irAlPaso(1)}>Adjuntar más archivos</button>
              <button type="button" className="ui-boton ui-boton-secundario" onClick={() => void lote.volverAComprobar()}>
                <RefreshCw size={16} aria-hidden="true" /> Volver a comprobar el lote
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm">
              <p className="ui-texto-secundario">Corrige los pendientes o abre una fila para revisar sus PDF.</p>
              {versiones.includes('digital') && fotosSinAsignar > 0 && <p className="mt-1 font-medium">
                {fotosSinAsignar === 1 ? '1 foto disponible para asignar' : `${fotosSinAsignar} fotos disponibles para asignar`}
              </p>}
            </div>
            <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">Mostrar
              <select ref={controlFiltro} className="ui-campo" value={filtro} onChange={evento => { setFiltro(evento.currentTarget.value); setPagina(1); setActiva(null); }}>
                <option value="todas">Todas las filas</option><option value="pendientes">Con pendientes</option><option value="listas">Listas para generar</option>
              </select>
            </label>
          </div>
          {visibles.length ? <div className="lote-titulos-tabla" aria-label="Documentos del lote" role="region" tabIndex={0}>
            <table role="table">
              <thead className="ui-tabla-encabezado"><tr><th scope="col">Alumno y programa</th><th scope="col">Folio de control</th>
                <th scope="col">Revisión por versión</th><th scope="col">Acciones</th></tr></thead>
              <tbody role="rowgroup">{visibles.map(fila => {
                const expediente = fila.cotejo?.expediente;
                const programa = expediente && datosProgramaDocumento(expediente.programa);
                const duplicado = lote.duplicados.has(fila.id);
                const pendienteExpediente = motivoFilaTitulo(fila, duplicado) || fila.cotejo?.observaciones?.find(o => !o.aviso)?.campo;
                const faltaFoto = versiones.includes('digital') && !fila.foto;
                const motivo = pendienteExpediente || (faltaFoto ? 'Falta foto para la versión digital.' : '');
                const expandida = activa === fila.id;
                const accion = pendienteExpediente ? 'Resolver pendiente' : faltaFoto ? 'Asignar foto' : 'Revisar';
                return <Fragment key={fila.id}><tr role="row" data-activa={expandida || undefined}>
                  <th scope="row" role="rowheader"><strong>{fila.xml?.datos.nombre || fila.archivo}</strong>
                    <span className="lote-titulos-secundario">{programa ? [programa.nombre, programa.plan].filter(Boolean).join(' · ') : fila.xml?.datos.carrera}</span></th>
                  <td role="cell">{fila.xml?.datos.folioControl || 'Sin folio'}<span className="lote-titulos-secundario">{fila.xml && fila.archivo}</span></td>
                  <td role="cell"><div className="flex flex-wrap gap-1">{versiones.map(version => {
                    const estado = estadoVersion(fila, version, duplicado);
                    return <span key={version} className={'lote-titulos-estado ui-estado-' + estado.estilo}>{VERSIONES_TITULO[version]} · {estado.texto}</span>;
                  })}</div>{motivo && !expandida && <span className="lote-titulos-secundario">{motivo}</span>}
                    {versiones.map(version => fila.erroresPdf?.[version] && <span key={version} className="lote-titulos-secundario">{fila.erroresPdf[version]}</span>)}</td>
                  <td role="cell"><div className="flex flex-wrap items-center gap-1">
                    {fila.errorXml ? <label className="ui-boton ui-boton-secundario documentos-tit-archivo">
                      Cambiar XML
                      <input id={`lote-titulos-accion-${fila.id}`} type="file" accept=".xml,text/xml,application/xml" onChange={evento => {
                        const control: HTMLInputElement = evento.currentTarget;
                        const archivo = control.files?.[0]; control.value = '';
                        if (archivo) void reemplazarXml(fila.id, archivo);
                      }} />
                    </label> : <button id={`lote-titulos-accion-${fila.id}`} type="button" aria-expanded={expandida} aria-controls={expandida ? 'detalle-lote-titulo' : undefined}
                      className="ui-boton ui-boton-secundario" onClick={() => expandida ? cerrarDetalle(fila.id) : setActiva(fila.id)}>{expandida ? 'Cerrar' : accion}</button>}
                    <button type="button" className="ui-boton ui-boton-discreto" onClick={() => setQuitar(fila)}>Quitar</button>
                  </div></td>
                </tr>
                  {expandida && <tr role="row" className="lote-titulos-detalle">
                    <td role="cell" colSpan={4}>
                      <DetalleLoteTitulo fila={fila} duplicado={duplicado} fotos={lote.fotos} versiones={versiones} admin={admin} generarPdf={lote.generarPdf}
                        onXml={archivo => void lote.cargarXml([archivo], fila.id)} onComprobar={() => void lote.volverAComprobar(fila.id)}
                        onFoto={foto => lote.cambiarFoto(fila.id, foto)} onRevisar={(version, revisada) => lote.marcarRevisada(fila.id, version, revisada)}
                        onCerrar={() => cerrarDetalle(fila.id)} />
                    </td>
                  </tr>}
                </Fragment>;
              })}</tbody>
            </table>
          </div> : <p className="ui-texto-secundario text-sm">No hay documentos con este filtro.</p>}
          {totalPaginas > 1 && <nav className="ui-paginacion" aria-label="Paginación de documentos">
            <button type="button" className="ui-boton ui-boton-secundario" disabled={paginaVigente === 1}
              onClick={() => { setPagina(paginaVigente - 1); setActiva(null); }}>Anterior</button>
            <span aria-live="polite">Página {paginaVigente} de {totalPaginas}</span>
            <button type="button" className="ui-boton ui-boton-secundario" disabled={paginaVigente === totalPaginas}
              onClick={() => { setPagina(paginaVigente + 1); setActiva(null); }}>Siguiente</button>
          </nav>}
        </section>

        <section className="documentos-tit-panel" aria-labelledby="lote-titulos-descarga">
          <h2 id="lote-titulos-descarga" className="ui-seccion">Generar y descargar</h2>
          <div className="text-sm" aria-live="polite">
            <p className="font-semibold">{totalListas} PDF {totalListas === 1 ? 'listo' : 'listos'} para generar</p>
            <p className="ui-texto-secundario">{resumenVersiones}{zipParcial && ` · Pendientes: ${lote.pendientes}`}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="ui-boton ui-boton-primario" disabled={!totalListas} onClick={() => setConfirmar(true)}>
              <Layers size={17} aria-hidden="true" /> {totalListas && zipParcial ? 'Generar ZIP parcial' : 'Generar ZIP'}
            </button>
            {lote.paquete && <a ref={enlaceZip} className="ui-boton ui-boton-secundario" download={lote.paquete.nombre} href={lote.paquete.url}>
              <Download size={17} aria-hidden="true" /> Descargar último ZIP ({lote.paquete.total} PDF)
            </a>}
          </div>
        </section>
      </>}
    </fieldset>

    {lote.progreso && <p className="documentos-tit-siguiente ui-estado-info text-sm lote-titulos-progreso" role="status">{lote.progreso}</p>}
    {lote.error && <p className="documentos-tit-siguiente ui-estado-aviso text-sm lote-titulos-progreso" role="alert">{lote.error}</p>}
    <ModalConfirmacion isOpen={confirmar} type={zipParcial ? 'warning' : 'info'} title={zipParcial ? 'Generar ZIP parcial' : 'Generar ZIP del lote'}
      confirmText={zipParcial ? 'Generar ZIP parcial' : 'Generar ZIP'} cancelText={zipParcial ? 'Continuar revisión' : 'Cancelar'}
      message={<div className="space-y-2">
        <p>{totalListas === 1 ? 'Se preparará 1 PDF.' : `Se prepararán ${totalListas} PDF.`} {resumenVersiones}.</p>
        {zipParcial && <p>{lote.pendientes === 1 ? 'Una versión queda pendiente fuera del ZIP.'
          : `${lote.pendientes} versiones quedan pendientes fuera del ZIP.`} Puedes seguir revisando el lote antes de descargarlo.</p>}
      </div>}
      onCancel={() => {
        setConfirmar(false);
        if (zipParcial) requestAnimationFrame(() => {
          (document.getElementById('detalle-lote-titulo-encabezado') ?? focoResumen.current)?.focus();
        });
      }} onConfirm={() => { setConfirmar(false); void lote.generarZip(); }} />
    <ModalConfirmacion isOpen={quitar !== null} title="Quitar documento del lote" confirmText="Quitar documento"
      message={<p>Se quitarán el XML, la foto asignada y la revisión de {quitar?.archivo} en este lote.</p>}
      onCancel={() => setQuitar(null)} onConfirm={() => { if (quitar) lote.quitarFila(quitar.id); setQuitar(null); }} />
  </main>;
}
