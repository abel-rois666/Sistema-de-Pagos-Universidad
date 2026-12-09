import { ExternalLink, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ObservacionDocumento } from '../../../titulacion/documentos/dominio';
import { rutaRevisionCatalogo, rutaRevisionDocumento } from '../../../titulacion/documentos/navegacion';

const ORIGEN: Record<ObservacionDocumento['origen'], string> = {
  alumno: 'Ficha del alumno',
  expediente: 'Ficha de titulación',
  programa: 'Plan de estudios',
  configuracion: 'Configuración general',
  acta: 'Datos del acta',
  foto: 'Fotografía',
  xml: 'Institución',
};

export default function PendientesDocumento({ observaciones, alumnoId, programaId, administrador, titulo, onComprobar, enfocar }: {
  observaciones: ObservacionDocumento[];
  alumnoId: string;
  programaId: string;
  administrador: boolean;
  titulo: boolean;
  onComprobar: () => void;
  enfocar: (id: string) => void;
}) {
  const pendientes = observaciones.filter(o => !o.aviso);
  const origenes = new Set(pendientes.map(o => o.origen));
  const necesitaConsulta = ['alumno', 'expediente', 'programa', 'configuracion'].some(o =>
    pendientes.some(pendiente => pendiente.origen === o));
  return <>
    {pendientes.length ? <div id="documentos-tit-pendientes" tabIndex={-1} className="documentos-tit-siguiente ui-estado-aviso">
      <h3 className="font-semibold">
        {pendientes.length === 1 ? 'Un pendiente para generar el PDF final' : pendientes.length + ' pendientes para generar el PDF final'}
      </h3>
      <p className="text-sm">{titulo
        ? 'Corrige los datos indicados o adjunta el XML que corresponda. El QR aparece al generar el PDF final.'
        : 'Corrige los datos indicados para generar el acta final.'}</p>
    </div> : <p role="status" className="documentos-tit-siguiente ui-estado-exito text-sm font-semibold">Listo para generar el PDF final.</p>}
    {!!observaciones.length && <ul className="documentos-tit-observaciones">
      {observaciones.map(o => <li key={o.origen + o.campo} className={o.aviso ? 'ui-estado-info' : 'ui-estado-aviso'}>
        <strong>{o.campo}</strong>
        {o.xml !== undefined ? <div className="documentos-tit-cotejo">
          <span><b>{ORIGEN[o.origen]}</b> {o.expediente || 'Sin dato'}</span>
          <span><b>XML</b> {o.xml || 'Sin dato'}</span>
        </div> : <p>{ORIGEN[o.origen]} · {o.expediente}</p>}
      </li>)}
    </ul>}
    {!!pendientes.length && <div className="space-y-2">
      {necesitaConsulta && <p className="ui-texto-secundario text-sm">
        {administrador ? 'Si corriges los datos en otra pestaña, vuelve aquí y pulsa «Volver a comprobar». Se conservan los archivos adjuntos.'
          : 'Solicita a Administración la corrección de la ficha o la configuración. Cuando esté lista, pulsa «Volver a comprobar».'}
      </p>}
      <div className="flex flex-wrap items-center gap-2">
        {origenes.has('xml') || pendientes.some(o => o.xml !== undefined) ? <button type="button" className="ui-boton ui-boton-secundario"
          onClick={() => enfocar('documentos-tit-xml')}>Revisar XML</button> : null}
        {origenes.has('foto') && <button type="button" className="ui-boton ui-boton-secundario"
          onClick={() => enfocar('documentos-tit-foto')}>Ir a fotografía</button>}
        {origenes.has('acta') && <button type="button" className="ui-boton ui-boton-secundario"
          onClick={() => enfocar('documentos-tit-datos-acta')}>Ir a datos del acta</button>}
        {administrador && origenes.has('expediente') && <Link className="ui-boton ui-boton-secundario"
          to={rutaRevisionDocumento(alumnoId, programaId, 'titulacion')} target="_blank" rel="noopener">
          <ExternalLink size={15} aria-hidden="true" /> Abrir ficha de titulación
        </Link>}
        {administrador && origenes.has('alumno') && <Link className="ui-boton ui-boton-secundario"
          to={rutaRevisionDocumento(alumnoId, programaId, 'datos_generales')} target="_blank" rel="noopener">
          <ExternalLink size={15} aria-hidden="true" /> Abrir datos del alumno
        </Link>}
        {origenes.has('programa') && <Link className="ui-boton ui-boton-secundario"
          to={rutaRevisionCatalogo('/planes-estudio')} target="_blank" rel="noopener">
          <ExternalLink size={15} aria-hidden="true" /> Abrir planes de estudio
        </Link>}
        {administrador && origenes.has('configuracion') && <Link className="ui-boton ui-boton-secundario"
          to={rutaRevisionCatalogo('/configuracion-app')} target="_blank" rel="noopener">
          <ExternalLink size={15} aria-hidden="true" /> Abrir configuración general
        </Link>}
        {necesitaConsulta && <button type="button" className="ui-boton ui-boton-secundario" onClick={onComprobar}>
          <RefreshCw size={15} aria-hidden="true" /> Volver a comprobar
        </button>}
      </div>
    </div>}
  </>;
}
