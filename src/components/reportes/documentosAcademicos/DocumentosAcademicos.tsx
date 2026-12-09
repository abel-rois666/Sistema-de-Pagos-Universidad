import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Download, ExternalLink, FilePenLine, FileText, QrCode } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAppStore } from '../../../store/useAppStore';
import { useFirmanteEscolar } from '../../../hooks/useFirmanteEscolar';
import SelectorBusqueda from '../../ui/SelectorBusqueda';
import SelectorFirmanteEscolar from '../../ui/SelectorFirmanteEscolar';
import ModalConfirmacion from '../../ui/ModalConfirmacion';
import ExpedicionesAcademicas from './ExpedicionesAcademicas';
import { formatCicloEscolar } from '../../../utils/formatUtils';
import {
  consultarCalendarioDocumento, consultarExpedienteDocumento, consultarProgramasDocumentos, consultarTramiteEnCurso,
} from '../../../reportes/documentosAcademicos/consulta';
import {
  esEgresado, estatusDocumento, fechaEmisionDocumento, prepararHistorial, type ExpedienteDocumento, type ProgramaDocumento,
} from '../../../reportes/documentosAcademicos/dominio';
import {
  CAMPOS_CONSTANCIA, camposDisponibles, camposPredeterminados, ciclosParaConstancia, nombreConstancia,
  prepararConstancia, type CampoConstancia, type ContextoConstancia, type FormatoConstancia,
} from '../../../reportes/documentosAcademicos/constancia';
import { registrarExpedicion } from '../../../reportes/documentosAcademicos/expedicionesService';
import { direccionVerificacion, TIPOS_EXPEDICION, type TipoExpedicion } from '../../../reportes/documentosAcademicos/verificacion';
import './documentosAcademicos.css';

const DOCUMENTOS = [
  { id: 'constancia', titulo: 'Constancia de estudios', detalle: 'Estándar, especial o personalizada.', Icono: FilePenLine },
  { id: 'alumno', titulo: 'Historial para el alumno', detalle: 'Asignaturas por periodo, avance y firma.', Icono: BookOpen },
  { id: 'dgp', titulo: 'Historial para DGP', detalle: 'Formato tabular de asignaturas acreditadas.', Icono: FileText },
] as const;
type Documento = typeof DOCUMENTOS[number]['id'];

export default function DocumentosAcademicos({ onVolver }: { onVolver: () => void }) {
  const alumnos = useAppStore(s => s.alumnos);
  const [alumno, elegirAlumno] = useState('');
  const [programas, setProgramas] = useState<ProgramaDocumento[]>([]);
  const [programaId, elegirPrograma] = useState('');
  const [documento, elegirDocumento] = useState<Documento>('constancia');
  const [expediente, setExpediente] = useState<ExpedienteDocumento | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [intento, reintentar] = useState(0);
  const id = useId();
  const opciones = useMemo(() => alumnos.map(a => ({
    value: a.id, label: [a.nombre_completo, a.matricula].filter(Boolean).join(' · '),
  })).filter(a => a.label).sort((a, b) => a.label.localeCompare(b.label, 'es')), [alumnos]);

  useEffect(() => {
    if (!alumno) return;
    const controlador = new AbortController();
    setCargando(true);
    consultarProgramasDocumentos(alumno, controlador.signal).then(datos => {
      if (controlador.signal.aborted) return;
      setProgramas(datos);
      elegirPrograma(datos.find(p => p.es_vigente)?.id || (datos.length === 1 ? datos[0].id : ''));
      setError('');
    }).catch(() => {
      if (!controlador.signal.aborted) setError('No se pudieron consultar los programas del alumno.');
    }).finally(() => { if (!controlador.signal.aborted) setCargando(false); });
    return () => controlador.abort();
  }, [alumno, intento]);

  const programa = programas.find(p => p.id === programaId);
  const constanciaDisponible = programa && ['ACTIVO', 'EGRESADO', 'TITULADO'].includes(estatusDocumento(programa));
  const consulta = documento === 'constancia' && !constanciaDisponible ? '' : programaId;
  const [cargandoExpediente, setCargandoExpediente] = useState(false);
  const [errorExpediente, setErrorExpediente] = useState('');
  const [intentoExpediente, reintentarExpediente] = useState(0);
  useEffect(() => {
    if (!alumno || !consulta) return;
    const controlador = new AbortController();
    setCargandoExpediente(true);
    setErrorExpediente('');
    consultarExpedienteDocumento(alumno, consulta, controlador.signal).then(datos => {
      if (!controlador.signal.aborted) setExpediente(datos);
    }).catch(fallo => {
      if (!controlador.signal.aborted) setErrorExpediente(mensajeError(fallo));
    }).finally(() => { if (!controlador.signal.aborted) setCargandoExpediente(false); });
    return () => controlador.abort();
  }, [alumno, consulta, intentoExpediente]);
  const vigente = expediente?.alumno.id === alumno && expediente.programa.id === programaId ? expediente : null;

  return (
    <div className="documentos-academicos">
      <header className="da-encabezado">
        <button type="button" className="ui-boton ui-boton-discreto" onClick={onVolver}><ArrowLeft size={18} aria-hidden="true" /> Reportes escolares</button>
        <h1 className="ui-titulo">Documentos académicos</h1>
      </header>
      <fieldset className="da-tipos">
        <legend>Elige un documento</legend>
        <div className="da-tarjetas">
          {DOCUMENTOS.map(({ id: valor, titulo, detalle, Icono }) => <label className="da-tarjeta" key={valor}>
            <input type="radio" name={`${id}-documento`} value={valor} checked={documento === valor} onChange={() => elegirDocumento(valor)} />
            <span className="da-icono"><Icono size={21} aria-hidden="true" /></span>
            <span><strong>{titulo}</strong><small>{detalle}</small></span>
          </label>)}
        </div>
      </fieldset>
      <section className="da-panel" aria-labelledby={`${id}-expediente`}>
        <h2 id={`${id}-expediente`}>Alumno y programa</h2>
        <div className="da-controles">
          <div className="da-campo">
            <label htmlFor={`${id}-alumno`}>Alumno</label>
            <SelectorBusqueda id={`${id}-alumno`} etiqueta="Alumno por nombre o matrícula" placeholder="Buscar por nombre o matrícula"
              opciones={opciones} value={alumno} limiteResultados={40} onChange={valor => {
                if (valor === alumno) return;
                elegirAlumno(valor); setProgramas([]); elegirPrograma(''); setExpediente(null);
                setError(''); setErrorExpediente('');
              }} />
          </div>
          <div className="da-campo">
            <label htmlFor={`${id}-programa`}>Programa y plan de estudios</label>
            <select id={`${id}-programa`} className="ui-campo" value={programaId} disabled={!programas.length || cargando}
              onChange={evento => {
                elegirPrograma(evento.currentTarget.value); setExpediente(null); setErrorExpediente('');
              }}>
              <option value="">Selecciona un programa</option>
              {programas.map(p => <option key={p.id} value={p.id}>
                {p.plan.carrera.nombre} · {p.plan.clave_legado} · {estatusDocumento(p)}
              </option>)}
            </select>
          </div>
        </div>
        {cargando && <p role="status">Consultando programas…</p>}
        {error && <div role="alert" className="da-aviso">{error} <button type="button" className="ui-boton ui-boton-secundario" onClick={() => reintentar(v => v + 1)}>Reintentar</button></div>}
        {alumno && !cargando && !error && !programas.length && <p className="da-nota">El alumno no tiene programas disponibles.</p>}
        {programa && documento === 'constancia' && !constanciaDisponible &&
          <p className="da-aviso">Las constancias están disponibles para programas con estatus activo, egresado o titulado.</p>}
        {consulta && cargandoExpediente && <p role="status">Consultando expediente académico…</p>}
        {consulta && errorExpediente && <div role="alert" className="da-aviso">{errorExpediente} <button type="button"
          className="ui-boton ui-boton-secundario" onClick={() => reintentarExpediente(v => v + 1)}>Reintentar</button></div>}
      </section>
      {vigente && consulta && !cargandoExpediente && !errorExpediente &&
        <PreparacionDocumento key={`${alumno}/${programaId}/${documento}`} expediente={vigente} documento={documento} />}
    </div>
  );
}

const mensajeError = (error: unknown) => error instanceof Error ? error.message : 'No se pudo preparar el documento.';
const CONTEXTO_VACIO: ContextoConstancia = { calendario: null, eventos: [], ambiguo: false, tramiteEnCurso: null };

function PreparacionDocumento({ expediente, documento }: { expediente: ExpedienteDocumento; documento: Documento; key?: string }) {
  const config = useAppStore(s => s.appConfig);
  const necesitaFirma = documento !== 'dgp';
  const controlFirmante = useFirmanteEscolar(necesitaFirma);
  const { firmante } = controlFirmante;
  const [fecha, setFecha] = useState(fechaEmisionDocumento);
  const [folio, setFolio] = useState('');
  const [vista, setVista] = useState<{ url: string; archivo: string; codigo?: string } | null>(null);
  const [generando, setGenerando] = useState(false);
  const [conQr, setConQr] = useState(false);
  const [confirmarEmision, setConfirmarEmision] = useState(false);
  const [revisionEmisiones, setRevisionEmisiones] = useState(0);
  const borradorArchivo = useRef<{ codigo: string; pdf?: Blob } | null>(null);
  const [formato, setFormato] = useState<FormatoConstancia>(() =>
    esEgresado(estatusDocumento(expediente.programa)) ? 'egreso' : 'estandar');
  const [campos, setCampos] = useState(() => camposPredeterminados(formato));
  const ciclos = useMemo(() => ciclosParaConstancia(expediente, fecha), [expediente, fecha]);
  const [ciclo, setCiclo] = useState(() => {
    const fechaActual = ciclos.filter(({ ciclo: c }) => c.fecha_inicio && c.fecha_inicio <= fecha && c.fecha_termino && c.fecha_termino >= fecha);
    return fechaActual.length === 1 ? fechaActual[0].ciclo.id : ciclos.length === 1 ? ciclos[0].ciclo.id : '';
  });
  const inscripcion = ciclos.find(fila => fila.ciclo.id === ciclo);
  const conVacaciones = documento === 'constancia' && (campos.has('intermedio') || campos.has('intersemestral'));
  const conCalendario = documento === 'constancia' && Boolean(inscripcion && (conVacaciones || campos.has('fechas')));
  const conTramite = documento === 'constancia' && campos.has('tramite');
  const consultaContexto = conCalendario || conTramite;
  const [contexto, setContexto] = useState(CONTEXTO_VACIO);
  const [cargando, setCargando] = useState(false);
  const [falloContexto, setFalloContexto] = useState('');
  const [intento, reintentar] = useState(0);
  const id = useId();
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  useEffect(() => {
    if (!consultaContexto) return;
    let vigente = true;
    const controlador = new AbortController();
    setCargando(true);
    setFalloContexto('');
    Promise.all([
      conCalendario && inscripcion ? consultarCalendarioDocumento(expediente.programa, inscripcion, conVacaciones)
        : Promise.resolve(CONTEXTO_VACIO),
      conTramite ? consultarTramiteEnCurso(expediente.alumno.id, expediente.programa.id, controlador.signal) : Promise.resolve(null),
    ]).then(([calendario, tramiteEnCurso]) => {
      if (vigente) setContexto({ ...calendario, tramiteEnCurso });
    }).catch(() => {
      if (vigente) setFalloContexto('No se pudieron comprobar los datos complementarios.');
    }).finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; controlador.abort(); };
  }, [consultaContexto, expediente, inscripcion, conCalendario, conVacaciones, conTramite, intento]);

  useEffect(() => {
    if (vista) return () => URL.revokeObjectURL(vista.url);
  }, [vista]);

  const contextoAplicable = consultaContexto ? contexto : CONTEXTO_VACIO;
  const resultado = useMemo(() => documento === 'constancia'
    ? prepararConstancia(expediente, formato, campos, inscripcion, contextoAplicable) : null,
  [documento, expediente, formato, campos, inscripcion, contextoAplicable]);
  const historial = useMemo(() => documento === 'constancia' ? null : prepararHistorial(expediente, documento === 'dgp'), [documento, expediente]);
  const titulo = documento === 'constancia' ? nombreConstancia(formato, campos)
    : documento === 'dgp' ? 'Historial académico para DGP' : 'Historial académico para el alumno';
  const pendientes = resultado?.pendientes || [];
  const faltantesHistorial = documento === 'dgp'
    ? [!expediente.alumno.curp && 'CURP', !expediente.programa.plan.rvoe && 'RVOE',
      !expediente.programa.plan.fecha_rvoe && 'Fecha del RVOE'].filter(Boolean) : [];
  const habilitado = Boolean(config && (!necesitaFirma || firmante) && !pendientes.length && !faltantesHistorial.length &&
    (resultado || historial?.filas.length) && (!consultaContexto || (!cargando && !falloContexto)));

  function limpiarVista() {
    borradorArchivo.current = null;
    setFecha(fechaEmisionDocumento());
    setVista(null);
  }

  async function generar(emitir = false) {
    if (!habilitado || !config || generando) return;
    if (emitir && (!conQr || documento === 'dgp' || !vista || vista.codigo)) return;
    setGenerando(true);
    try {
      if (emitir && !borradorArchivo.current) borradorArchivo.current = { codigo: crypto.randomUUID() };
      const borrador = emitir ? borradorArchivo.current : null;
      const codigo = borrador?.codigo;
      const verificacion = codigo ? { codigo, url: direccionVerificacion(window.location.href, codigo) } : undefined;
      const emision = { fecha, folio: folio.trim(), ciudad: config.nombreEntidadUniversidad || 'Ciudad de México', verificacion, firmante };
      let blob = borrador?.pdf;
      if (!blob) {
        const { crearPdfConstancia, crearPdfHistorial } = await import('../../../reportes/documentosAcademicos/pdf');
        const pdf = documento === 'constancia' && resultado
          ? await crearPdfConstancia(titulo, resultado.parrafos, config, emision)
          : await crearPdfHistorial(expediente, documento === 'dgp' ? 'dgp' : 'alumno', config, emision);
        blob = pdf.output('blob');
        if (borrador) borrador.pdf = blob;
      }
      if (!montado.current) return;
      const identificador = (expediente.alumno.matricula || expediente.alumno.id).replace(/[^a-z0-9_-]/gi, '-');
      const tipo = documento === 'constancia' ? titulo.toLowerCase().replace(/ /g, '-') : `historial-academico-${documento}`;
      if (codigo) {
        const tipoExpedicion: TipoExpedicion = documento === 'alumno' ? 'HISTORIAL_ALUMNO'
          : titulo === TIPOS_EXPEDICION.PERSONALIZADA ? 'PERSONALIZADA' : formato === 'especial' ? 'ESPECIAL' : 'ESTANDAR';
        await registrarExpedicion({ codigo, alumno: expediente.alumno.id, programa: expediente.programa.id,
          tipo: tipoExpedicion, folio: emision.folio, fecha }, blob, {
          nombre_completo: expediente.alumno.nombre_completo,
          matricula: expediente.alumno.matricula,
          licenciatura: expediente.programa.plan.carrera.nombre,
        });
        if (!montado.current) return;
        borradorArchivo.current = null;
        setConfirmarEmision(false);
        setRevisionEmisiones(v => v + 1);
        toast.success('Expedición registrada. El PDF con QR está listo.');
      }
      setVista({ url: URL.createObjectURL(blob), archivo: `${tipo}-${identificador}.pdf`, codigo });
    } catch (error) {
      if (emitir) throw error instanceof Error ? error : new Error('No se pudo confirmar la expedición.');
      if (montado.current) toast.error(mensajeError(error));
    } finally { if (montado.current) setGenerando(false); }
  }

  return (
    <section className="da-panel da-preparacion" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} aria-live="polite">{titulo}</h2>
      <fieldset className="da-ajustes" disabled={generando}>
        <legend className="sr-only">Preparación del documento</legend>
        <div className="da-controles">
          {resultado && formato !== 'egreso' && <>
            <label className="da-campo">Formato base
              <select className="ui-campo" value={formato} onChange={evento => {
                const siguiente = evento.currentTarget.value as FormatoConstancia;
                setFormato(siguiente); setCampos(camposPredeterminados(siguiente)); limpiarVista();
              }}>
                <option value="estandar">Estándar</option>
                <option value="especial">Especial · Trámite médico o laboral</option>
              </select>
            </label>
            <label className="da-campo">Ciclo de inscripción
              <select className="ui-campo" value={ciclo} disabled={!ciclos.length} onChange={evento => {
                setCiclo(evento.currentTarget.value); limpiarVista();
              }}>
                <option value="">Selecciona un ciclo</option>
                {ciclos.map(({ ciclo: c }) => <option key={c.id} value={c.id}>{formatCicloEscolar(c)}</option>)}
              </select>
            </label>
          </>}
          {documento !== 'dgp' && <label className="da-campo">Folio del documento (opcional)
            <input className="ui-campo" value={folio} maxLength={40} onChange={evento => { setFolio(evento.currentTarget.value); limpiarVista(); }}
              placeholder="Captura el folio asignado" />
          </label>}
        </div>
        {necesitaFirma && <div className="mt-4 max-w-lg">
          <SelectorFirmanteEscolar control={controlFirmante} disabled={generando} onChange={limpiarVista} />
        </div>}
        {documento !== 'dgp' && <label className="da-opcion-qr">
          <input type="checkbox" checked={conQr} onChange={evento => { setConQr(evento.currentTarget.checked); limpiarVista(); }} />
          <span><strong>Incluir QR de verificación</strong>
            <small>Permite consultar la vigencia y la fecha de expedición del documento.</small>
          </span>
        </label>}
        {resultado && formato !== 'egreso' && (inscripcion ? <p className="da-nota">Fuente del ciclo · {inscripcion.origen}</p>
          : !ciclos.length && <p className="da-nota">El programa no tiene un ciclo de inscripción vigente identificado.</p>)}
        {resultado && <details className="da-campos">
          <summary>Campos de la constancia <span>{campos.size} seleccionados</span></summary>
          <div className="da-campos-cuerpo">
            <div className="da-checks">
              {camposDisponibles(formato).map(campo => <label key={campo}>
                <input type="checkbox" checked={campos.has(campo)} onChange={evento => {
                  const siguiente = new Set(campos);
                  if (evento.currentTarget.checked) siguiente.add(campo);
                  else siguiente.delete(campo);
                  setCampos(siguiente); limpiarVista();
                }} />
                <span>{CAMPOS_CONSTANCIA[campo]}</span>
              </label>)}
            </div>
            <button type="button" className="ui-boton ui-boton-secundario" onClick={() => {
              setCampos(camposPredeterminados(formato)); limpiarVista();
            }}>Restablecer campos del formato</button>
          </div>
        </details>}
      </fieldset>
      {historial && <p className="da-nota">{historial.filas.length} asignaturas {documento === 'dgp' ? 'acreditadas' : 'con calificación final'}
        {historial.promedio && ` · Promedio ${historial.promedio}`}</p>}
      {consultaContexto && cargando && <p role="status">Comprobando datos complementarios…</p>}
      {consultaContexto && falloContexto && <div role="alert" className="da-aviso">{falloContexto} <button type="button"
        className="ui-boton ui-boton-secundario" onClick={() => reintentar(v => v + 1)}>Reintentar</button></div>}
      {(!consultaContexto || (!cargando && !falloContexto)) && (pendientes.length > 0 || faltantesHistorial.length > 0) &&
        <div className="da-aviso"><strong>Revisa los datos pendientes</strong>
          <p>{[...pendientes, ...faltantesHistorial].join(' · ')}</p></div>}
      {(!consultaContexto || (!cargando && !falloContexto)) && resultado?.avisos.map(aviso => <p className="da-nota" key={aviso}>{aviso}</p>)}
      {vista && conQr && !vista.codigo && <p className="da-nota">Revisa la vista previa. El QR se incorpora al confirmar la expedición.</p>}
      <div className="da-acciones" aria-live="polite">
        {vista ? <>
          <a className="ui-boton ui-boton-secundario" href={vista.url} target="_blank" rel="noreferrer"><ExternalLink size={17} aria-hidden="true" /> Abrir PDF</a>
          {conQr && !vista.codigo ? <>
            <button type="button" className="ui-boton ui-boton-discreto" disabled={generando} onClick={limpiarVista}>Volver a preparar</button>
            <button type="button" className="ui-boton ui-boton-primario" disabled={generando} onClick={() => setConfirmarEmision(true)}>
              <QrCode size={17} aria-hidden="true" /> Emitir con QR
            </button>
          </> : <a className="ui-boton ui-boton-primario" download={vista.archivo} href={vista.url}><Download size={17} aria-hidden="true" /> Descargar PDF</a>}
        </> : <button type="button" className="ui-boton ui-boton-primario" disabled={!habilitado || generando} onClick={() => generar()}>
          <FileText size={17} aria-hidden="true" /> {generando ? 'Preparando PDF…' : 'Generar vista previa'}
        </button>}
      </div>
      {vista && <iframe title={`Vista previa de ${titulo}`} className="da-pdf" src={vista.url} />}
      {documento !== 'dgp' && <ExpedicionesAcademicas programa={expediente.programa.id} revision={revisionEmisiones}
        onRevocada={codigo => { if (vista?.codigo === codigo) limpiarVista(); }} />}
      {confirmarEmision && <ModalConfirmacion isOpen type="info" title="Confirmar expedición con QR"
        message="Cualquier persona con el QR podrá consultar el nombre completo, la matrícula, la licenciatura o programa, el folio del documento si lo capturas, y la vigencia de la expedición. Control Escolar podrá reimprimir el PDF original durante 30 días."
        confirmText="Registrar expedición" onCancel={() => setConfirmarEmision(false)} onConfirm={() => generar(true)} />}
    </section>
  );
}
