import { lazy, useCallback, useEffect, useMemo, useRef, useState, type RefCallback } from 'react';
import { ArrowLeft, Download, ExternalLink, Eye, Files, FileText, GraduationCap, Monitor, Printer, Upload, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useProteccionCaptura } from '../../../app/ProteccionCaptura';
import { consultarRectoriaActa, type FirmanteEscolar } from '../../../services/firmantesEscolaresService';
import { consultarDatosCotejoDocumento, consultarTitulacion, type ConsultaTitulacion } from '../../../services/titulacionService';
import { useAppStore } from '../../../store/useAppStore';
import { datosProgramaDocumento, datosRegistroActa, iniciarDatosActa, revisarDocumentoTitulacion,
  type DatosActaImpresion, type TipoDocumentoTitulacion, type VersionDocumentoTitulacion } from '../../../titulacion/documentos/dominio';
import { ENCUADRE_INICIAL, MARCO_ACTA, MARCO_TITULO, recortarFoto, cargarFotoDocumento, type FotoCargada } from '../../../titulacion/documentos/fotografia';
import { rutaRevisionDocumento } from '../../../titulacion/documentos/navegacion';
import { abrirXmlTitulo, urlConsultaTituloSiged, type XmlTituloCargado } from '../../../titulacion/documentos/xmlTitulo';
import EstadoError from '../../ui/EstadoError';
import SelectorBusqueda from '../../ui/SelectorBusqueda';
import DatosActaDocumento from './DatosActaDocumento';
import FotoDocumento from './FotoDocumento';
import PendientesDocumento from './PendientesDocumento';
import './documentosTitulacion.css';

interface VistaPrevia { url: string; archivo: string; borrador: boolean; datosActa: string | null }
const mensajeError = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';
const ENCUADRES_INICIALES = { titulo: ENCUADRE_INICIAL, acta: ENCUADRE_INICIAL };
const GeneracionLoteTitulos = lazy(() => import('./GeneracionLoteTitulos'));
type ModoTitulacion = 'individual' | 'lote';
type RetornoExpediente = { alumnoDocumentoId?: string; programaDocumentoId?: string };

const MODOS = [
  { id: 'individual', titulo: 'Individual', icono: UserRound, descripcion: 'Busca a un alumno y prepara su título, diploma o acta.' },
  { id: 'lote', titulo: 'Por lote', icono: Files, descripcion: 'Carga varios XML autenticados y descarga en ZIP los títulos y diplomas revisados.' },
] as const;

function enfocarSeccion(id: string) {
  const destino = document.getElementById(id);
  destino?.focus({ preventScroll: true });
  destino?.scrollIntoView({ block: 'start' });
}

export default function DocumentosTitulacion({ onVolver }: { onVolver: () => void }) {
  const retorno = useLocation().state as RetornoExpediente | null;
  const [modo, setModo] = useState<ModoTitulacion | null>(() => retorno?.alumnoDocumentoId ? 'individual' : null);
  const [precarga, setPrecarga] = useState(retorno);
  const moverFoco = useRef(true);
  const focoTitulo: RefCallback<HTMLHeadingElement> = useCallback((nodo: HTMLHeadingElement | null) => {
    if (nodo && moverFoco.current) { moverFoco.current = false; nodo.focus(); }
  }, []);

  function elegir(siguiente: ModoTitulacion | null) {
    moverFoco.current = true;
    if (siguiente === null) setPrecarga(null);
    setModo(siguiente);
  }

  if (modo === 'lote') return <GeneracionLoteTitulos onModalidades={() => elegir(null)} focoTitulo={focoTitulo} />;
  if (modo === 'individual') return <DocumentoIndividual retorno={precarga} onModalidades={() => elegir(null)} focoTitulo={focoTitulo} />;

  return <main className="documentos-tit">
    <header className="documentos-tit-cabecera">
      <button type="button" className="ui-boton ui-boton-discreto" onClick={onVolver}>
        <ArrowLeft size={17} aria-hidden="true" /> Reportes escolares
      </button>
      <h1 className="ui-titulo documentos-tit-destino" tabIndex={-1} ref={focoTitulo}>Documentos de titulación</h1>
    </header>
    <section className="documentos-tit-modalidades" aria-labelledby="documentos-tit-elegir-modalidad">
      <h2 id="documentos-tit-elegir-modalidad" className="ui-seccion">Elige una modalidad de generación</h2>
      <div className="documentos-tit-modalidades-grid">
        {MODOS.map(({ id, titulo, icono: Icono, descripcion }) => <button key={id} type="button" className="documentos-tit-modalidad"
          aria-labelledby={`titulo-modo-${id}`} aria-describedby={`ayuda-modo-${id}`} onClick={() => elegir(id)}>
          <span className="documentos-tit-modalidad-icono"><Icono size={28} aria-hidden="true" /></span>
          <span id={`titulo-modo-${id}`} className="documentos-tit-modalidad-titulo">{titulo}</span>
          <span id={`ayuda-modo-${id}`} className="ui-texto-secundario text-sm">{descripcion}</span>
        </button>)}
      </div>
    </section>
  </main>;
}

function DocumentoIndividual({ retorno, onModalidades, focoTitulo }: {
  retorno: RetornoExpediente | null;
  onModalidades: () => void;
  focoTitulo: RefCallback<HTMLHeadingElement>;
}) {
  const alumnos = useAppStore(s => s.alumnos);
  const config = useAppStore(s => s.appConfig);
  const puedeEditar = useAppStore(s => s.currentUser?.rol === 'ADMINISTRADOR');
  const opcionesAlumnos = useMemo(() => alumnos.map(a => ({
    value: a.id, label: [a.nombre_completo, a.matricula].filter(Boolean).join(' · '),
  })).sort((a, b) => a.label.localeCompare(b.label, 'es-MX')), [alumnos]);
  const [alumnoId, seleccionarAlumno] = useState(retorno?.alumnoDocumentoId || '');
  const [programaId, seleccionarPrograma] = useState(retorno?.programaDocumentoId || '');
  const [consulta, setConsulta] = useState<ConsultaTitulacion | null>(null);
  const [fuentesRevisadas, setFuentesRevisadas] = useState<Awaited<ReturnType<typeof consultarDatosCotejoDocumento>> | null>(null);
  const [revision, setRevision] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [errorConsulta, setErrorConsulta] = useState('');
  const [tipo, setTipo] = useState<TipoDocumentoTitulacion>('titulo');
  const [version, setVersion] = useState<VersionDocumentoTitulacion>('digital');
  const [xml, setXml] = useState<XmlTituloCargado | null>(null);
  const [foto, setFoto] = useState<FotoCargada | null>(null);
  const [encuadres, setEncuadres] = useState(ENCUADRES_INICIALES);
  const [capturaActa, setCapturaActa] = useState<Partial<DatosActaImpresion>>({});
  const [personalRectoria, setPersonalRectoria] = useState<FirmanteEscolar[] | null>(null);
  const [errorRectoria, setErrorRectoria] = useState('');
  const [errorXml, setErrorXml] = useState('');
  const [errorFoto, setErrorFoto] = useState('');
  const [errorPdf, setErrorPdf] = useState('');
  const [abriendoXml, setAbriendoXml] = useState(false);
  const [abriendoFoto, setAbriendoFoto] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const encuadre = encuadres[tipo];
  const bloqueado = abriendoXml || abriendoFoto || generando;
  const activo = useRef(false);
  const enlacePrevia = useRef<HTMLAnchorElement>(null);
  const alumno = fuentesRevisadas?.alumno ?? alumnos.find(a => a.id === alumnoId);
  const claveInstitucion = fuentesRevisadas?.claveInstitucion ?? config.claveInstitucion;
  const programas = consulta?.programas || [];
  const programa = programas.find(p => p.id === programaId);
  const fichas = consulta?.fichas.filter(f => f.alumno_programa_id === programaId && f.alumno_id === alumnoId && !f.archivado_en) || [];
  const ficha = fichas.length === 1 ? fichas[0] : undefined;
  const datosPrograma = programa && datosProgramaDocumento(programa);
  const registro = ficha && datosRegistroActa(ficha);
  const autoridadRectoria = personalRectoria?.length === 1 ? personalRectoria[0] : undefined;
  const actaInicial = iniciarDatosActa({ directorNombre: autoridadRectoria?.nombre || '', directorCargo: autoridadRectoria?.cargo || '' },
    ficha?.modalidad, datosPrograma?.nivel);
  const acta = { ...actaInicial, ...capturaActa };
  const datosActa = JSON.stringify(acta);
  const cambioLocal = Boolean(xml || foto || datosActa !== JSON.stringify(actaInicial));
  const solicitarSalida = useProteccionCaptura(cambioLocal, bloqueado);
  const cargarRectoria = tipo === 'acta' && Boolean(ficha);
  const observaciones = alumno && programa && ficha
    ? revisarDocumentoTitulacion(tipo, version, alumno, programa, ficha, xml?.datos || null, Boolean(foto), acta, { claveInstitucion }) : [];
  const completo = !observaciones.some(o => !o.aviso);
  const datosActaPdf = tipo === 'acta' ? datosActa : null;
  const vistaVigente = vista && vista.borrador === !completo && vista.datosActa === datosActaPdf && !errorConsulta ? vista : null;
  const vistaFinal = vistaVigente && !vistaVigente.borrador ? vistaVigente : null;
  const consultaSiged = xml ? urlConsultaTituloSiged(xml.datos.folioDigital) : null;
  const etiquetaDescarga = version === 'digital' ? 'Descargar PDF digital' : 'Descargar PDF para impresión';

  useEffect(() => {
    activo.current = true;
    return () => { activo.current = false; };
  }, []);
  useEffect(() => {
    if (!cargarRectoria || personalRectoria || errorRectoria) return;
    const cancelacion = new AbortController();
    void consultarRectoriaActa(cancelacion.signal).then(personal => {
      if (!cancelacion.signal.aborted) setPersonalRectoria(personal);
    }).catch(error => {
      if (!cancelacion.signal.aborted) setErrorRectoria(mensajeError(error));
    });
    return () => cancelacion.abort();
  }, [cargarRectoria, personalRectoria, errorRectoria]);
  useEffect(() => {
    if (!alumnoId) return;
    const cancelacion = new AbortController();
    setCargando(true);
    setErrorConsulta('');
    void Promise.all([
      consultarTitulacion(alumnoId, cancelacion.signal),
      revision > 0 ? consultarDatosCotejoDocumento(alumnoId, cancelacion.signal) : Promise.resolve(null),
    ]).then(([datos, fuentes]) => {
      if (cancelacion.signal.aborted) return;
      const programasAlumno = datos.programas.filter(p => p.alumno_id === alumnoId);
      setConsulta({ ...datos, programas: programasAlumno });
      setFuentesRevisadas(fuentes);
      seleccionarPrograma(id => {
        if (id) return programasAlumno.some(p => p.id === id) ? id : '';
        return programasAlumno.length === 1 ? programasAlumno[0].id : '';
      });
    }).catch(error => {
      if (!cancelacion.signal.aborted) setErrorConsulta(mensajeError(error));
    }).finally(() => {
      if (!cancelacion.signal.aborted) setCargando(false);
    });
    return () => cancelacion.abort();
  }, [alumnoId, revision]);
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);
  useEffect(() => {
    if (vista) enlacePrevia.current?.focus();
    return () => { if (vista) URL.revokeObjectURL(vista.url); };
  }, [vista]);

  const limpiarVista = () => { setVista(null); setConfirmado(false); setErrorPdf(''); };
  const limpiarCaptura = () => {
    limpiarVista(); setXml(null); setFoto(null); setEncuadres(ENCUADRES_INICIALES);
    setCapturaActa({}); setErrorXml(''); setErrorFoto('');
  };
  const elegirAlumno = (id: string) => {
    if (id === alumnoId) return;
    solicitarSalida(() => {
      limpiarCaptura(); setConsulta(null); setFuentesRevisadas(null); setRevision(0);
      setErrorConsulta(''); seleccionarPrograma(''); seleccionarAlumno(id);
    });
  };
  const elegirPrograma = (id: string) => {
    if (id === programaId) return;
    solicitarSalida(() => { limpiarCaptura(); seleccionarPrograma(id); });
  };
  const actualizarExpediente = () => { limpiarVista(); setRevision(n => n + 1); };

  const cargarXml = async (archivo: File) => {
    limpiarVista(); setAbriendoXml(true); setErrorXml('');
    try {
      const cargado = await abrirXmlTitulo(archivo);
      if (activo.current) setXml(cargado);
    } catch (error) {
      if (activo.current) setErrorXml(mensajeError(error));
    } finally { if (activo.current) setAbriendoXml(false); }
  };
  const cargarFoto = async (archivo: File) => {
    limpiarVista(); setAbriendoFoto(true); setErrorFoto('');
    try {
      const resultado = await cargarFotoDocumento(archivo);
      if (activo.current) { setFoto(resultado); setEncuadres(ENCUADRES_INICIALES); }
      else URL.revokeObjectURL(resultado.url);
    } catch (error) {
      if (activo.current) setErrorFoto(mensajeError(error));
    } finally { if (activo.current) setAbriendoFoto(false); }
  };
  const verPdf = async () => {
    if (!alumno || !programa || !ficha || bloqueado || cargando || errorConsulta || (tipo === 'titulo' && !xml)) return;
    limpiarVista(); setGenerando(true);
    try {
      const { crearPdfDocumento, cargarRecursosDocumento } = await import('../../../titulacion/documentos/pdfDocumentos');
      const recursos = await cargarRecursosDocumento(tipo);
      if (!activo.current) return;
      const imagen = version === 'digital' && foto ? recortarFoto(foto.imagen, tipo === 'titulo' ? MARCO_TITULO : MARCO_ACTA, encuadre) : undefined;
      const pdf = crearPdfDocumento({ tipo, version, alumno, programa, ficha, xml, acta, foto: imagen, borrador: !completo }, recursos);
      const folio = (registro?.folio || 'revision').replace(/[^a-z0-9-]/gi, '-');
      const etiqueta = tipo === 'acta' ? registro?.esExamen ? 'Acta-examen' : 'Acta-exencion' : datosPrograma?.nivel === 'ESPECIALIDAD' ? 'Diploma' : 'Titulo';
      setVista({ url: URL.createObjectURL(pdf.output('blob')), archivo: etiqueta + '-' + folio + '-' + version + '.pdf',
        borrador: !completo, datosActa: datosActaPdf });
    } catch (error) {
      if (activo.current) setErrorPdf(mensajeError(error));
    } finally { if (activo.current) setGenerando(false); }
  };

  return <main className="documentos-tit">
    <header className="documentos-tit-cabecera">
      <button type="button" className="ui-boton ui-boton-discreto" onClick={() => solicitarSalida(onModalidades)}>
        <ArrowLeft size={17} aria-hidden="true" /> Cambiar modalidad
      </button>
      <h1 className="ui-titulo documentos-tit-destino" tabIndex={-1} ref={focoTitulo}>Generación individual</h1>
      <p className="ui-texto-secundario text-sm">Prepara el título o diploma y su acta para un alumno y programa.</p>
    </header>

    <section className="documentos-tit-panel">
      <h2 className="ui-seccion">Alumno y programa</h2>
      <div className="documentos-tit-campos">
        <div>
          <label htmlFor="documentos-tit-alumno">Alumno</label>
          <SelectorBusqueda id="documentos-tit-alumno" etiqueta="Alumno" placeholder="Busca por nombre o matrícula"
            value={alumnoId} opciones={opcionesAlumnos} limiteResultados={30} onChange={elegirAlumno} disabled={bloqueado} />
        </div>
        <div>
          <label htmlFor="documentos-tit-programa">Programa de estudios</label>
          <SelectorBusqueda id="documentos-tit-programa" etiqueta="Programa de estudios" placeholder="Selecciona el programa"
            value={programaId} opciones={programas.map(p => {
              const d = datosProgramaDocumento(p);
              return { value: p.id, label: [d.nombre || 'Carrera sin nombre', d.plan, d.clavePlan, d.rvoe && 'RVOE ' + d.rvoe].filter(Boolean).join(' · ') };
            }).sort((a, b) => a.label.localeCompare(b.label, 'es-MX'))} onChange={elegirPrograma} disabled={bloqueado || cargando || !programas.length} />
        </div>
      </div>
      {cargando && <p role="status" className="ui-texto-secundario text-sm">Consultando el expediente de titulación…</p>}
      {errorConsulta && !ficha && <EstadoError mensaje={errorConsulta} onReintentar={actualizarExpediente} />}
      {consulta && !programas.length && <p className="ui-texto-secundario text-sm">El alumno no tiene programas asociados.</p>}
      {programa && !ficha && !cargando && <p role="status" className="ui-estado-aviso rounded-lg p-3 text-sm">
        {fichas.length > 1 ? 'Hay más de una ficha activa para el mismo programa. Revisa su asociación en Titulación.' :
          'Este programa aún no tiene una ficha activa de titulación. Revisa su expediente antes de generar los documentos.'}
      </p>}
      {programa && <>
        {ficha && registro && <dl className="documentos-tit-resumen">
          <div><dt>Modalidad</dt><dd>{ficha.modalidad || 'Pendiente'}</dd></div>
          <div><dt>{registro.etiquetaFecha}</dt><dd>{registro.fecha || 'Pendiente'}</dd></div>
          <div><dt>Folio de control</dt><dd>{registro.folio || 'Pendiente'}</dd></div>
          <div><dt>Libro y foja</dt><dd>{[registro.libro, registro.foja].filter(Boolean).join(' / ') || 'Pendiente'}</dd></div>
        </dl>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={cargando || bloqueado} className="ui-boton ui-boton-secundario" onClick={actualizarExpediente}>Actualizar expediente</button>
          {puedeEditar && <Link className="ui-boton ui-boton-discreto"
            to={rutaRevisionDocumento(alumnoId, programa.id, 'titulacion')} target="_blank" rel="noopener">
            <ExternalLink size={15} aria-hidden="true" /> Ir a la ficha de titulación
          </Link>}
        </div>
      </>}
    </section>

    {ficha && registro && <fieldset className="documentos-tit-operacion" disabled={bloqueado || cargando}>
      <legend className="sr-only">Preparar el documento</legend>
      <div role="group" aria-label="Documento a preparar" className="documentos-tit-opciones">
        <button type="button" aria-pressed={tipo === 'titulo'} className="ui-boton ui-boton-secundario"
          onClick={() => { if (tipo !== 'titulo') { limpiarVista(); setTipo('titulo'); } }}>
          <GraduationCap size={18} aria-hidden="true" /> {datosPrograma?.nivel === 'ESPECIALIDAD' ? 'Diploma' : 'Título'} en oficio
        </button>
        <button type="button" aria-pressed={tipo === 'acta'} className="ui-boton ui-boton-secundario"
          onClick={() => { if (tipo !== 'acta') { limpiarVista(); setTipo('acta'); } }}>
          <FileText size={18} aria-hidden="true" /> {registro.esExamen ? 'Acta de examen' : 'Acta de exención'} en carta
        </button>
      </div>
      <div className="documentos-tit-version">
        <span className="text-sm font-semibold" id="documentos-tit-version">Versión del PDF</span>
        <div role="group" aria-labelledby="documentos-tit-version" className="documentos-tit-opciones">
          <button type="button" aria-pressed={version === 'digital'} className="ui-boton ui-boton-secundario"
            onClick={() => { if (version !== 'digital') { limpiarVista(); setVersion('digital'); } }}>
            <Monitor size={17} aria-hidden="true" /> Digital con foto
          </button>
          <button type="button" aria-pressed={version === 'impresion'} className="ui-boton ui-boton-secundario"
            onClick={() => { if (version !== 'impresion') { limpiarVista(); setVersion('impresion'); } }}>
            <Printer size={17} aria-hidden="true" /> Impresión sin foto
          </button>
        </div>
        {version === 'impresion' && <p className="ui-texto-secundario text-sm">El óvalo queda vacío para colocar la fotografía física.</p>}
      </div>
      <div className="documentos-tit-entrada" data-version={version}>
        {tipo === 'titulo' ? <section id="documentos-tit-xml" tabIndex={-1} className="documentos-tit-panel documentos-tit-destino">
          <h2 className="ui-seccion">XML autenticado</h2>
          <p className="ui-texto-secundario text-sm">Adjunta el archivo recibido del MET. Su contenido se imprime en el reverso, como en la plantilla institucional.</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="ui-boton ui-boton-secundario documentos-tit-archivo">
              <Upload size={16} aria-hidden="true" /> {abriendoXml ? 'Abriendo XML…' : xml ? 'Cambiar XML' : 'Adjuntar XML'}
              <input type="file" accept=".xml,text/xml,application/xml" onChange={evento => {
                const archivo = evento.currentTarget.files?.[0]; evento.currentTarget.value = '';
                if (archivo) void cargarXml(archivo);
              }} />
            </label>
            {xml && <button type="button" className="ui-boton ui-boton-discreto" onClick={() => { setXml(null); setErrorXml(''); limpiarVista(); }}>Quitar XML</button>}
          </div>
          {errorXml && <p role="alert" className="text-[var(--ui-error-texto)] text-sm">{errorXml}</p>}
          {xml && <div className="documentos-tit-xml">
            <p className="break-all text-sm font-semibold">{xml.nombre}</p>
            <dl className="documentos-tit-resumen">
              <div><dt>Folio digital</dt><dd>{xml.datos.folioDigital}</dd></div>
              <div><dt>Fecha de expedición</dt><dd>{xml.datos.fechaExpedicion}</dd></div>
            </dl>
            <a className="ui-boton ui-boton-discreto" href={consultaSiged ?? undefined} target="_blank" rel="noreferrer">
              <ExternalLink size={15} aria-hidden="true" /> Consultar el folio en SIGED
            </a>
          </div>}
        </section> : <DatosActaDocumento key={ficha.id} acta={acta} esExamen={registro.esExamen} personalRectoria={personalRectoria} errorRectoria={errorRectoria}
          reintentarRectoria={() => setErrorRectoria('')} onChange={datos => { setCapturaActa(anterior => ({ ...anterior, ...datos })); limpiarVista(); }} />}
        {version === 'digital' && <FotoDocumento foto={foto} marco={tipo === 'titulo' ? MARCO_TITULO : MARCO_ACTA} encuadre={encuadre} onFoto={a => void cargarFoto(a)}
          onQuitar={() => { setFoto(null); setErrorFoto(''); limpiarVista(); }}
          onEncuadre={d => { setEncuadres(previo => ({ ...previo, [tipo]: d })); limpiarVista(); }} cargando={abriendoFoto} error={errorFoto} />}
      </div>

      <section className="documentos-tit-panel">
        <h2 className="ui-seccion">Revisión y PDF</h2>
        {errorConsulta ? <EstadoError mensaje={errorConsulta} onReintentar={actualizarExpediente} />
          : <PendientesDocumento observaciones={observaciones} alumnoId={alumnoId} programaId={programaId}
            administrador={puedeEditar} titulo={tipo === 'titulo'} onComprobar={actualizarExpediente} enfocar={enfocarSeccion} />}
        <div className="flex flex-wrap items-center gap-2">
          {!vistaVigente && <button type="button" className={'ui-boton ' + (completo ? 'ui-boton-primario' : 'ui-boton-secundario')}
            disabled={Boolean(errorConsulta) || (tipo === 'titulo' && !xml)} onClick={() => void verPdf()}>
            <Eye size={17} aria-hidden="true" /> {generando ? 'Generando…' : completo ? 'Generar PDF final' : 'Ver borrador'}
          </button>}
          {vistaVigente && <a ref={enlacePrevia} href={vistaVigente.url} target="_blank" rel="noreferrer" className="ui-boton ui-boton-secundario">
            <ExternalLink size={16} aria-hidden="true" /> Abrir vista previa del PDF
          </a>}
        </div>
        {errorPdf && <p role="alert" className="text-[var(--ui-error-texto)] text-sm">{errorPdf}</p>}
        {vistaFinal && <div className="documentos-tit-siguiente ui-estado-info space-y-2">
            <h3 className="text-sm font-semibold">Confirma la revisión para descargar</h3>
            {tipo === 'titulo' && consultaSiged && <a className="ui-boton ui-boton-secundario" href={consultaSiged} target="_blank" rel="noreferrer">
              <ExternalLink size={15} aria-hidden="true" /> Consultar el folio en SIGED
            </a>}
            <label className="flex items-start gap-2 text-sm">
              <input className="mt-1" type="checkbox" checked={confirmado} onChange={evento => setConfirmado(evento.currentTarget.checked)} />
              <span>{tipo === 'titulo' ? 'Revisé el PDF y comprobé el folio digital en SIGED.' : 'Revisé los datos del acta y las personas que firmarán.'}</span>
            </label>
            {confirmado ? <a download={vistaFinal.archivo} href={vistaFinal.url} className="ui-boton ui-boton-primario w-fit"><Download size={17} aria-hidden="true" /> {etiquetaDescarga}</a>
              : <button type="button" disabled className="ui-boton ui-boton-primario w-fit"><Download size={17} aria-hidden="true" /> {etiquetaDescarga}</button>}
          </div>}
        {vistaVigente && <>
          <object className="documentos-tit-pdf" data={vistaVigente.url} type="application/pdf" aria-label="Vista previa del documento">
            <p className="ui-texto-secundario text-sm">Puedes abrir el PDF con el enlace de vista previa.</p>
          </object>
          {vistaVigente.borrador && <button type="button" className="ui-boton ui-boton-secundario w-fit"
            onClick={() => enfocarSeccion('documentos-tit-pendientes')}>Volver a los pendientes del borrador</button>}
        </>}
      </section>
    </fieldset>}
  </main>;
}
