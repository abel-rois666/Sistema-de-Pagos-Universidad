import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Eye } from 'lucide-react';
import type { VersionDocumentoTitulacion } from '../../../titulacion/documentos/dominio';
import { puedePrepararVersion, type FilaLoteTitulo } from '../../../titulacion/documentos/loteTitulos';
import { mensajeLoteTitulo } from '../../../titulacion/documentos/operacionesLoteTitulos';
import { urlConsultaTituloSiged } from '../../../titulacion/documentos/xmlTitulo';

type GenerarPdf = (fila: FilaLoteTitulo, version: VersionDocumentoTitulacion) => Promise<Blob>;

interface RecursoVista {
  cargando?: boolean;
  url?: string;
}

function useVistaTitulo(fila: FilaLoteTitulo, version: VersionDocumentoTitulacion, generarPdf: GenerarPdf) {
  const { xml } = fila;
  const huella = fila.cotejo?.huella;
  const foto = version === 'digital' ? fila.foto : undefined;
  const recurso = useRef<RecursoVista>({});
  const [vista, setVista] = useState<{ xml: typeof xml; huella: typeof huella; foto: typeof foto;
    cargando?: boolean; url?: string; error?: string } | null>(null);
  const vigente = vista?.xml === xml && vista?.huella === huella && vista?.foto === foto ? vista : null;

  useEffect(() => {
    setVista(null);
    return () => {
      if (recurso.current.url) URL.revokeObjectURL(recurso.current.url);
      recurso.current = {};
    };
  }, [xml, huella, foto]);

  async function abrir() {
    const actual = recurso.current;
    if (actual.url || actual.cargando) return;
    actual.cargando = true;
    const fuente = { xml, huella, foto };
    setVista({ ...fuente, cargando: true });
    try {
      const pdf = await generarPdf(fila, version);
      if (recurso.current !== actual) return;
      actual.url = URL.createObjectURL(pdf);
      setVista({ ...fuente, url: actual.url });
    } catch (error) {
      if (recurso.current === actual) setVista({ ...fuente, error: mensajeLoteTitulo(error) });
    } finally { actual.cargando = false; }
  }

  return { vista: vigente, abrir };
}

const ETIQUETA: Record<VersionDocumentoTitulacion, string> = {
  digital: 'Digital con foto',
  impresion: 'Impresión sin foto',
};

export default function RevisionVersionesTitulo({ fila, versiones, duplicado, fotoLista, generarPdf, onRevisar }: {
  fila: FilaLoteTitulo;
  versiones: VersionDocumentoTitulacion[];
  duplicado: boolean;
  fotoLista: boolean;
  generarPdf: GenerarPdf;
  onRevisar: (version: VersionDocumentoTitulacion, revisada: boolean) => void;
}) {
  const [elegida, setElegida] = useState<VersionDocumentoTitulacion | null>(null);
  const digital = useVistaTitulo(fila, 'digital', generarPdf);
  const impresion = useVistaTitulo(fila, 'impresion', generarPdf);
  const vistas = { digital, impresion };
  const puedeAbrir = (version: VersionDocumentoTitulacion) => puedePrepararVersion(fila, version, duplicado)
    && (version !== 'digital' || fotoLista);
  const seleccion = elegida && versiones.includes(elegida) && puedeAbrir(elegida) ? elegida : null;
  const vista = seleccion ? vistas[seleccion].vista : null;
  const folioDigital = fila.xml?.datos.folioDigital;
  if (!folioDigital) return null;

  return <section className="space-y-3" aria-label="Vista previa por versión">
    <div className="lote-titulos-versiones" role="group" aria-label="Versiones del PDF">
      {versiones.map(version => {
        const revisada = fila.revisadas.includes(version);
        const exportada = fila.exportadas.includes(version);
        const disponible = puedeAbrir(version);
        const estado = !disponible ? 'Pendiente' : exportada ? 'Generada' : revisada ? 'Revisada' : 'Por revisar';
        const estilo = !disponible ? 'aviso' : revisada || exportada ? 'exito' : 'info';
        return <button key={version} type="button" className="ui-boton ui-boton-secundario lote-titulos-version"
          aria-pressed={seleccion === version} aria-controls="lote-titulos-visor" disabled={!disponible}
          onClick={() => { setElegida(version); void vistas[version].abrir(); }}>
          <span className="inline-flex items-center gap-2"><Eye size={16} aria-hidden="true" />{ETIQUETA[version]}</span>
          <span className={`lote-titulos-estado ui-estado-${estilo}`}>{estado}</span>
        </button>;
      })}
    </div>
    <div id="lote-titulos-visor" className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <a className="ui-boton ui-boton-secundario" href={urlConsultaTituloSiged(folioDigital)} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} aria-hidden="true" /> Consultar folio en SIGED (otra pestaña)
        </a>
        {vista?.url && <a className="ui-boton ui-boton-discreto" href={vista.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} aria-hidden="true" /> Abrir PDF en otra pestaña
        </a>}
      </div>
      {vista?.cargando && <p role="status" className="ui-texto-secundario text-sm">Generando vista previa…</p>}
      {vista?.error && <p role="alert" className="text-sm text-[var(--ui-error-texto)]">{vista.error}</p>}
      {seleccion && vista?.url && <>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-1" checked={fila.revisadas.includes(seleccion)} disabled={fila.exportadas.includes(seleccion)}
            onChange={evento => onRevisar(seleccion, evento.currentTarget.checked)} />
          {seleccion === 'digital' ? 'Revisé el PDF digital y la foto, y verifiqué el folio en SIGED.'
            : 'Revisé el PDF para impresión y verifiqué el folio en SIGED.'}
        </label>
        <object key={seleccion} className="documentos-tit-pdf" data={vista.url} type="application/pdf"
          aria-label={`Vista previa del PDF · ${ETIQUETA[seleccion]}`} />
      </>}
    </div>
  </section>;
}
