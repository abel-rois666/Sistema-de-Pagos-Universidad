import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { consultarExpedicionPublica, type ConsultaPublica } from '../../../reportes/documentosAcademicos/consultaPublica';
import { fechaCortaDocumento } from '../../../reportes/documentosAcademicos/dominio';
import { codigoExpedicionValido, referenciaExpedicion, TIPOS_EXPEDICION, type ValidezExpedicion } from '../../../reportes/documentosAcademicos/verificacion';
import './documentosAcademicos.css';
import DesafioVerificacion from './DesafioVerificacion';

type Consulta = { estado: 'consultando' } | ConsultaPublica;

export default function ValidarDocumentoAcademico() {
  const { codigo = '' } = useParams();
  const [intento, setIntento] = useState<{ numero: number; codigo?: string; token?: string }>({ numero: 0 });
  const reintentar = (token?: string) => setIntento(anterior => ({ numero: anterior.numero + 1, codigo, token }));
  const [respuesta, setRespuesta] = useState<{ codigo: string; consulta: Consulta }>({
    codigo: '', consulta: { estado: 'consultando' },
  });
  const consulta: Consulta = respuesta.codigo === codigo ? respuesta.consulta : { estado: 'consultando' };
  useEffect(() => {
    const titulo = document.title;
    document.title = 'Verificación de expedición · CUOM';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex,nofollow';
    document.head.append(robots);
    return () => { document.title = titulo; robots.remove(); };
  }, []);
  useEffect(() => {
    if (!codigoExpedicionValido(codigo)) return;
    const controlador = new AbortController();
    setRespuesta({ codigo, consulta: { estado: 'consultando' } });
    consultarExpedicionPublica(codigo, controlador.signal, intento.codigo === codigo ? intento.token : undefined).then(consulta => {
      if (!controlador.signal.aborted) setRespuesta({ codigo, consulta });
    }).catch(() => { if (!controlador.signal.aborted) setRespuesta({ codigo, consulta: { estado: 'error' } }); });
    return () => controlador.abort();
  }, [codigo, intento]);

  const formatoValido = codigoExpedicionValido(codigo);
  return <main className="da-verificacion">
    <section className="da-panel da-ficha-publica" aria-labelledby="doc-verificar-titulo">
      <p className="da-nota">Centro Universitario Oriente de México</p>
      <h1 className="ui-titulo" id="doc-verificar-titulo">Verificación de expedición</h1>
      <div aria-live="polite">
        {!formatoValido && <p>El enlace de verificación está incompleto o tiene un formato inválido.</p>}
        {formatoValido && consulta.estado === 'consultando' && <p role="status">Consultando expedición…</p>}
        {formatoValido && consulta.estado === 'inexistente' && <p>El folio de verificación no se encontró en el registro institucional.</p>}
        {formatoValido && consulta.estado === 'error' && <>
          <p>No se pudo consultar el registro de expediciones en este momento.</p>
          <button type="button" className="ui-boton ui-boton-secundario" onClick={() => reintentar()}>Reintentar consulta</button>
        </>}
        {formatoValido && consulta.estado === 'presupuesto' &&
          <p>Verificación temporalmente no disponible. Intenta más tarde.</p>}
        {formatoValido && consulta.estado === 'frecuencia' &&
          <EsperaVerificacion hasta={consulta.reintentarEn} onReintentar={() => reintentar()} />}
        {formatoValido && consulta.estado === 'desafio' &&
          <DesafioVerificacion siteKey={consulta.siteKey} onToken={reintentar} onReintentar={() => reintentar()} />}
        {formatoValido && consulta.estado === 'encontrado' && <Resultado registro={consulta.registro} codigo={codigo} />}
      </div>
    </section>
  </main>;
}

function EsperaVerificacion({ hasta, onReintentar }: { hasta: number; onReintentar: () => void }) {
  const [ahora, setAhora] = useState(Date.now);
  useEffect(() => {
    const temporizador = window.setTimeout(() => setAhora(Date.now()), Math.max(0, hasta - Date.now()));
    return () => window.clearTimeout(temporizador);
  }, [hasta]);
  return <>
    <p>{ahora < hasta ? 'Demasiadas consultas. Espera un momento antes de volver a intentar.' : 'Ya puedes reintentar la consulta.'}</p>
    <button type="button" className="ui-boton ui-boton-secundario" disabled={ahora < hasta} onClick={onReintentar}>
      Reintentar consulta
    </button>
  </>;
}

function Resultado({ registro, codigo }: { registro: ValidezExpedicion; codigo: string }) {
  const Icono = registro.vigente ? ShieldCheck : ShieldAlert;
  return <>
    <p className="da-estado-publico" data-vigente={registro.vigente}><Icono size={20} aria-hidden="true" />
      {registro.vigente ? 'Expedición vigente' : 'Expedición revocada'}
    </p>
    <dl className="da-datos-publicos">
      {registro.nombre_completo && <div><dt>Nombre completo</dt><dd>{registro.nombre_completo}</dd></div>}
      {registro.matricula && <div><dt>Matrícula</dt><dd>{registro.matricula}</dd></div>}
      {registro.licenciatura && <div><dt>Licenciatura o programa</dt><dd>{registro.licenciatura}</dd></div>}
      <div><dt>Tipo de documento</dt><dd>{TIPOS_EXPEDICION[registro.tipo]}</dd></div>
      <div><dt>Fecha de expedición</dt><dd>{fechaCortaDocumento(registro.fecha_expedicion)}</dd></div>
      <div><dt>Folio de verificación</dt><dd>{referenciaExpedicion(codigo)}</dd></div>
      {registro.folio && <div><dt>Folio del documento</dt><dd>{registro.folio}</dd></div>}
    </dl>
    <p className="da-nota">Compara el folio de verificación de esta ficha con el impreso junto al QR del documento.</p>
  </>;
}
