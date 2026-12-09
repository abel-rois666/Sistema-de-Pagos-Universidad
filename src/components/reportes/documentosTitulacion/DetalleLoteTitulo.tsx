import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Eye, RefreshCw, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { VersionDocumentoTitulacion } from '../../../titulacion/documentos/dominio';
import { cargarFotoDocumento, ENCUADRE_INICIAL, MARCO_TITULO, type FotoCargada } from '../../../titulacion/documentos/fotografia';
import { puedePrepararVersion, type FilaLoteTitulo } from '../../../titulacion/documentos/loteTitulos';
import { rutaRevisionCatalogo, rutaRevisionDocumento } from '../../../titulacion/documentos/navegacion';
import { mensajeLoteTitulo } from '../../../titulacion/documentos/operacionesLoteTitulos';
import { urlConsultaTituloSiged } from '../../../titulacion/documentos/xmlTitulo';
import SelectorBusqueda from '../../ui/SelectorBusqueda';
import FotoDocumento from './FotoDocumento';

export function motivoFilaTitulo(fila: FilaLoteTitulo, duplicado: boolean) {
  if (duplicado) return 'El folio de control o el folio digital se repite en el lote. Conserva solo el XML que corresponda.';
  return fila.errorXml || fila.cotejo?.motivo || '';
}

export default function DetalleLoteTitulo({ fila, duplicado, versiones, fotos, admin, onXml, onComprobar, onFoto, onRevisar, onCerrar, generarPdf }: {
  fila: FilaLoteTitulo;
  duplicado: boolean;
  versiones: VersionDocumentoTitulacion[];
  fotos: File[];
  admin: boolean;
  onXml: (archivo: File) => void;
  onComprobar: () => void;
  onFoto: (foto?: FilaLoteTitulo['foto']) => void;
  onRevisar: (version: VersionDocumentoTitulacion, revisada: boolean) => void;
  onCerrar: () => void;
  generarPdf: (fila: FilaLoteTitulo, version: VersionDocumentoTitulacion) => Promise<Blob>;
}) {
  const [foto, setFoto] = useState<FotoCargada | null>(null);
  const [errorFoto, setErrorFoto] = useState('');
  const [cargandoFoto, setCargandoFoto] = useState(false);
  const [vista, setVista] = useState<{ url: string; version: VersionDocumentoTitulacion; fila: FilaLoteTitulo } | null>(null);
  const [generando, setGenerando] = useState<VersionDocumentoTitulacion | null>(null);
  const [errorPdf, setErrorPdf] = useState('');
  const activa = useRef(false);
  const enlacePdf = useRef<HTMLAnchorElement>(null);
  const archivoFoto = fila.foto?.archivo;
  const expediente = fila.cotejo?.expediente;
  const motivo = motivoFilaTitulo(fila, duplicado);
  const observaciones = fila.cotejo?.observaciones ?? [];
  const vistaVigente = vista && vista.fila.xml === fila.xml && vista.fila.cotejo?.huella === fila.cotejo?.huella
    && (vista.version === 'impresion' || vista.fila.foto === fila.foto)
    && versiones.includes(vista.version) && puedePrepararVersion(fila, vista.version, duplicado) ? vista : null;

  useEffect(() => { activa.current = true; return () => { activa.current = false; }; }, []);
  useEffect(() => {
    let vigente = true;
    let url: string | undefined;
    setFoto(null); setErrorFoto(''); setCargandoFoto(Boolean(archivoFoto));
    if (archivoFoto) void cargarFotoDocumento(archivoFoto).then(cargada => {
      if (vigente) { url = cargada.url; setFoto(cargada); }
      else URL.revokeObjectURL(cargada.url);
    }).catch(error => { if (vigente) setErrorFoto(mensajeLoteTitulo(error)); })
      .finally(() => { if (vigente) setCargandoFoto(false); });
    return () => { vigente = false; if (url) URL.revokeObjectURL(url); };
  }, [archivoFoto]);
  useEffect(() => {
    if (vista) enlacePdf.current?.focus();
    return () => { if (vista) URL.revokeObjectURL(vista.url); };
  }, [vista]);

  async function verPdf(version: VersionDocumentoTitulacion) {
    setVista(null); setErrorPdf(''); setGenerando(version);
    try {
      const blob = await generarPdf(fila, version);
      if (activa.current) setVista({ url: URL.createObjectURL(blob), version, fila });
    } catch (error) { if (activa.current) setErrorPdf(mensajeLoteTitulo(error)); }
    finally { if (activa.current) setGenerando(null); }
  }

  return <section id="detalle-lote-titulo" className="lote-titulos-revision" aria-labelledby="detalle-lote-titulo-encabezado">
    <div className="flex flex-wrap justify-between items-start gap-2">
      <h3 id="detalle-lote-titulo-encabezado" className="ui-seccion documentos-tit-destino" tabIndex={-1}>Revisar {fila.xml?.datos.nombre || fila.archivo}</h3>
      <button type="button" className="ui-boton ui-boton-discreto" onClick={onCerrar}>Cerrar revisión</button>
    </div>
    {motivo && <p className="documentos-tit-siguiente ui-estado-aviso text-sm">{motivo}</p>}
    {fila.errorReemplazoXml && <p role="alert" className="documentos-tit-siguiente ui-estado-aviso text-sm">
      Se conservó el XML anterior. {fila.errorReemplazoXml}
    </p>}
    {!!observaciones.length && <ul className="documentos-tit-observaciones">
      {observaciones.map(o => <li key={o.origen + o.campo} className={o.aviso ? 'ui-estado-info' : 'ui-estado-aviso'}>
        <strong>{o.campo}</strong>
        {o.xml === undefined ? <p>{o.expediente}</p> : <div className="documentos-tit-cotejo">
          <span>En el sistema <strong>{o.expediente || 'Sin dato'}</strong></span><span>En el XML <strong>{o.xml || 'Sin dato'}</strong></span>
        </div>}
      </li>)}
    </ul>}
    <div className="flex flex-wrap gap-2">
      <label className="ui-boton ui-boton-secundario documentos-tit-archivo">
        <Upload size={16} aria-hidden="true" /> Cambiar XML
        <input type="file" accept=".xml,text/xml,application/xml" onChange={evento => {
          const archivo = evento.currentTarget.files?.[0]; evento.currentTarget.value = ''; if (archivo) onXml(archivo);
        }} />
      </label>
      {fila.xml && <button type="button" className="ui-boton ui-boton-secundario" onClick={onComprobar}>
        <RefreshCw size={16} aria-hidden="true" /> Volver a comprobar esta fila
      </button>}
      {admin && expediente && <Link className="ui-boton ui-boton-discreto" target="_blank" rel="noopener"
        to={rutaRevisionDocumento(expediente.alumno.id, expediente.programa.id, 'titulacion')}>
        <ExternalLink size={16} aria-hidden="true" /> Abrir ficha de titulación
      </Link>}
      {admin && expediente && observaciones.some(o => o.origen === 'alumno') && <Link className="ui-boton ui-boton-discreto" target="_blank" rel="noopener"
        to={rutaRevisionDocumento(expediente.alumno.id, expediente.programa.id, 'datos_generales')}>Abrir datos del alumno</Link>}
      {observaciones.some(o => o.origen === 'programa') && <Link className="ui-boton ui-boton-discreto" target="_blank" rel="noopener"
        to={rutaRevisionCatalogo('/planes-estudio')}>Abrir planes de estudio</Link>}
      {admin && observaciones.some(o => o.origen === 'configuracion') && <Link className="ui-boton ui-boton-discreto" target="_blank" rel="noopener"
        to={rutaRevisionCatalogo('/configuracion-app')}>Abrir configuración general</Link>}
      {fila.xml && <a className="ui-boton ui-boton-discreto" href={urlConsultaTituloSiged(fila.xml.datos.folioDigital)} target="_blank" rel="noreferrer">
        <ExternalLink size={16} aria-hidden="true" /> Consultar folio en SIGED
      </a>}
    </div>
    {fila.xml && versiones.includes('digital') && <div className="space-y-2">
      {!archivoFoto && <p className="documentos-tit-siguiente ui-estado-aviso text-sm">Asigna una fotografía para preparar la versión digital.</p>}
      {!!fotos.length && <div className="max-w-lg space-y-1">
        <label htmlFor="lote-foto-cargada" className="block text-sm font-semibold">Elegir una foto cargada</label>
        <SelectorBusqueda id="lote-foto-cargada" etiqueta="Elegir una foto cargada" placeholder="Seleccionar archivo"
          value={archivoFoto && fotos.includes(archivoFoto) ? String(fotos.indexOf(archivoFoto)) : ''}
          opciones={fotos.map((archivo, i) => ({ value: String(i), label: `${i + 1}. ${archivo.name}` }))}
          onChange={valor => { if (valor !== '') onFoto({ archivo: fotos[Number(valor)], encuadre: ENCUADRE_INICIAL }); }} />
        <p className="ui-texto-secundario text-sm">Puedes elegir un archivo con nombre genérico. Comprueba en la miniatura que la foto corresponda al alumno.</p>
      </div>}
      {foto && <p className="text-sm font-semibold">{fila.foto?.sugerida ? 'Foto sugerida por folio' : 'Foto asignada a este documento'}</p>}
      <FotoDocumento foto={foto} marco={MARCO_TITULO} encuadre={fila.foto?.encuadre ?? ENCUADRE_INICIAL} cargando={cargandoFoto} error={errorFoto}
        onFoto={archivo => onFoto({ archivo, encuadre: ENCUADRE_INICIAL })} onQuitar={() => onFoto()}
        onEncuadre={encuadre => { if (archivoFoto) onFoto({ archivo: archivoFoto, encuadre }); }} />
      {errorFoto && <button className="ui-boton ui-boton-discreto" type="button" onClick={() => onFoto()}>Quitar archivo de foto</button>}
    </div>}
    {versiones.some(version => puedePrepararVersion(fila, version, duplicado)) && <div className="flex flex-wrap gap-2">
      {versiones.filter(version => puedePrepararVersion(fila, version, duplicado)).map(version => <button key={version} type="button"
        className="ui-boton ui-boton-secundario" disabled={Boolean(generando) || (version === 'digital' && !foto)} onClick={() => void verPdf(version)}>
        <Eye size={16} aria-hidden="true" /> {generando === version ? 'Generando vista previa…'
          : version === 'digital' ? 'Ver PDF digital' : 'Ver PDF para impresión'}
      </button>)}
    </div>}
    {!!errorPdf && <p role="alert" className="text-sm text-[var(--ui-error-texto)]">{errorPdf}</p>}
    {vistaVigente && <div className="space-y-3">
      <a ref={enlacePdf} className="ui-boton ui-boton-discreto" href={vistaVigente.url} target="_blank" rel="noreferrer">
        <ExternalLink size={16} aria-hidden="true" /> Abrir vista previa en otra pestaña
      </a>
      <object className="documentos-tit-pdf" data={vistaVigente.url} type="application/pdf" aria-label="Vista previa del PDF del lote" />
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input type="checkbox" className="mt-1" checked={fila.revisadas.includes(vistaVigente.version)} disabled={fila.exportadas.includes(vistaVigente.version)}
          onChange={evento => onRevisar(vistaVigente.version, evento.currentTarget.checked)} />
        {vistaVigente.version === 'digital' ? 'Revisé el PDF digital y la foto, y verifiqué el folio en SIGED.'
          : 'Revisé el PDF para impresión y verifiqué el folio en SIGED.'}
      </label>
    </div>}
  </section>;
}
