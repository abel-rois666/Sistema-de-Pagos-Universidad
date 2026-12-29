import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarX,
  CheckCircle2,
  ImagePlus,
  Link2,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import {
  formatearEtiquetaDiasCumpleanios,
  formatearFechaCumpleaniosTabla,
  obtenerFechaHoyCdmx,
  ordenarRegistrosCumpleanios,
  type OrdenCumpleanios,
} from '../../cumpleanios/fechas';
import type { OrigenPersonaCumple, RegistroCumpleanios } from '../../cumpleanios/types';

const TAMANO_PAGINA = 20;

interface Props {
  registros: RegistroCumpleanios[];
  anioActual?: number;
  esComunicacion: boolean;
  puedeEditarDiseno: boolean;
  onAbrirDiseno: (registro: RegistroCumpleanios) => void;
  onAbrirEnvio: (registro: RegistroCumpleanios) => void;
}

const ETIQUETA_ORIGEN: Record<OrigenPersonaCumple, string> = {
  ALUMNO: 'Alumno',
  DOCENTE: 'Docente',
  ADMINISTRATIVO: 'Administrativo',
};

const CLASE_ORIGEN: Record<OrigenPersonaCumple, string> = {
  ALUMNO: 'cumple-insignia-alumno',
  DOCENTE: 'cumple-insignia-docente',
  ADMINISTRATIVO: 'cumple-insignia-admin',
};

function EtiquetaDias({ dias }: { dias: number | null }) {
  const { texto, tono } = formatearEtiquetaDiasCumpleanios(dias);
  if (tono === 'ok') {
    return <span className="cumple-insignia cumple-insignia-ok"><Sparkles size={12} aria-hidden="true" /> {texto}</span>;
  }
  if (tono === 'alerta') {
    return <span className="cumple-insignia cumple-insignia-alerta">{texto}</span>;
  }
  if (tono === 'neutra') {
    return <span className="cumple-insignia cumple-insignia-neutra">{texto}</span>;
  }
  return <span className="text-xs text-[var(--ui-texto-secundario)]">{texto}</span>;
}

function EstadoEnvioInsignia({ registro }: { registro: RegistroCumpleanios }) {
  if (registro.no_felicitar) {
    return <span className="cumple-insignia cumple-insignia-neutra">No felicitar</span>;
  }
  const estado = registro.envio?.estado || 'PENDIENTE';
  if (estado === 'ENVIADO') {
    const origen = registro.envio?.origen_confirmacion === 'TELEGRAM' ? ' (Telegram)' : '';
    return (
      <span className="cumple-insignia cumple-insignia-ok">
        <CheckCircle2 size={12} aria-hidden="true" /> Enviado{origen}
      </span>
    );
  }
  if (estado === 'PROGRAMADO') {
    return <span className="cumple-insignia cumple-insignia-alumno">Programado</span>;
  }
  if (estado === 'OMITIDO') {
    return <span className="cumple-insignia cumple-insignia-neutra">Omitido</span>;
  }
  return <span className="cumple-insignia cumple-insignia-alerta">Pendiente</span>;
}

export default function TablaTarjetasCumpleanios({
  registros,
  anioActual = Number(obtenerFechaHoyCdmx().slice(0, 4)),
  esComunicacion,
  puedeEditarDiseno,
  onAbrirDiseno,
  onAbrirEnvio,
}: Props) {
  const [orden, setOrden] = useState<OrdenCumpleanios>('inteligente');
  const [pagina, setPagina] = useState(0);

  useEffect(() => {
    setPagina(0);
    setOrden('inteligente');
  }, [registros]);

  const todosPasados = useMemo(
    () => registros.some(r => r.dias_restantes !== null)
      && !registros.some(r => r.dias_restantes !== null && r.dias_restantes >= 0),
    [registros],
  );

  const registrosOrdenados = useMemo(
    () => ordenarRegistrosCumpleanios(registros, orden),
    [registros, orden],
  );

  const totalPaginas = Math.max(1, Math.ceil(registrosOrdenados.length / TAMANO_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas - 1);
  const registrosPaginados = useMemo(
    () => registrosOrdenados.slice(paginaActual * TAMANO_PAGINA, (paginaActual + 1) * TAMANO_PAGINA),
    [registrosOrdenados, paginaActual],
  );

  const alternarOrdenCumpleanios = () => {
    setOrden(prev => {
      if (prev === 'inteligente') return todosPasados ? 'fecha_desc' : 'fecha_asc';
      return prev === 'fecha_asc' ? 'fecha_desc' : 'fecha_asc';
    });
    setPagina(0);
  };

  const ordenVisual: 'asc' | 'desc' | 'auto' = orden === 'fecha_asc'
    ? 'asc'
    : orden === 'fecha_desc'
      ? 'desc'
      : todosPasados
        ? 'asc'
        : 'auto';

  const ariaSortCumpleanios: 'ascending' | 'descending' | 'none' = orden === 'fecha_asc'
    ? 'ascending'
    : orden === 'fecha_desc'
      ? 'descending'
      : 'none';

  const textoOrdenMovil = ordenVisual === 'asc'
    ? 'Cumpleaños: más antiguo primero'
    : ordenVisual === 'desc'
      ? 'Cumpleaños: más reciente primero'
      : 'Cumpleaños: próximos primero';

  if (!registros.length) {
    return (
      <div className="cumple-panel text-center py-12">
        <p className="text-base font-semibold text-[var(--ui-texto)]">No hay cumpleaños con estos filtros</p>
        <p className="mt-1 text-sm text-[var(--ui-texto-secundario)]">
          Prueba cambiando el horizonte, el mes o el texto de búsqueda.
        </p>
      </div>
    );
  }

  const inicio = paginaActual * TAMANO_PAGINA + 1;
  const fin = Math.min((paginaActual + 1) * TAMANO_PAGINA, registrosOrdenados.length);

  return (
    <>
      {/* Vista escritorio */}
      <div className="cumple-tabla-wrap">
        <table className="cumple-tabla">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Perfil</th>
              <th aria-sort={ariaSortCumpleanios}>
                <button
                  type="button"
                  onClick={alternarOrdenCumpleanios}
                  className="cumple-th-orden"
                  title="Ordenar por fecha de cumpleaños"
                >
                  <span>Cumpleaños</span>
                  {ordenVisual === 'asc' ? (
                    <ArrowUp size={13} aria-hidden="true" />
                  ) : ordenVisual === 'desc' ? (
                    <ArrowDown size={13} aria-hidden="true" />
                  ) : (
                    <ArrowUpDown size={13} aria-hidden="true" />
                  )}
                </button>
              </th>
              <th>Diseño anual</th>
              {!esComunicacion && <th>Envío</th>}
              <th className="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {registrosPaginados.map(r => (
              <tr key={`${r.persona_origen}-${r.persona_id}`}>
                <td>
                  <div className="font-semibold text-[var(--ui-texto)]">{r.nombre_completo}</div>
                  <div className="text-xs text-[var(--ui-texto-secundario)]">
                    {r.subtitulo}{r.clave ? ` · ${r.clave}` : ''}
                  </div>
                  {r.dias_inhabiles.length > 0 && (
                    <div className="mt-1 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                      <CalendarX size={12} aria-hidden="true" />
                      Día inhábil: {r.dias_inhabiles[0]}
                    </div>
                  )}
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    <span className={`cumple-insignia ${CLASE_ORIGEN[r.persona_origen]}`}>
                      {ETIQUETA_ORIGEN[r.persona_origen]}
                    </span>
                    {r.es_doble_funcion && (
                      <span className="cumple-insignia cumple-insignia-neutra">Docente + Admin</span>
                    )}
                  </div>
                </td>
                <td>
                  <div className="font-medium text-[var(--ui-texto)]">
                    {formatearFechaCumpleaniosTabla(r.fecha_celebracion, r.anio, anioActual)}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <EtiquetaDias dias={r.dias_restantes} />
                    {r.fecha_fuente === 'CURP' && (
                      <span className="cumple-insignia cumple-insignia-alerta" title="Fecha inferida de la CURP por falta de fecha capturada">
                        CURP
                      </span>
                    )}
                  </div>
                </td>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.entregado_anual ? (
                      <span className="cumple-insignia cumple-insignia-ok">
                        <CheckCircle2 size={12} aria-hidden="true" /> Entregado {r.anio}
                      </span>
                    ) : (
                      <span className="cumple-insignia cumple-insignia-alerta">Pendiente</span>
                    )}
                    {r.diseno?.enlace_publico_activo && (
                      <span className="cumple-insignia cumple-insignia-alumno" title="Enlace público activo en Drive">
                        <Link2 size={12} aria-hidden="true" /> Público
                      </span>
                    )}
                  </div>
                </td>
                {!esComunicacion && (
                  <td>
                    <EstadoEnvioInsignia registro={r} />
                    {!r.whatsapp_telefono && !r.no_felicitar && (
                      <div className="mt-1 text-xs text-[var(--ui-texto-secundario)]">Sin teléfono MX</div>
                    )}
                  </td>
                )}
                <td>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onAbrirDiseno(r)}
                      className="ui-boton ui-boton-secundario !min-h-[38px] !px-3 !text-xs"
                    >
                      <ImagePlus size={15} aria-hidden="true" />
                      {puedeEditarDiseno ? (r.diseno ? 'Gestionar diseño' : 'Subir diseño') : 'Ver diseño'}
                    </button>
                    {!esComunicacion && (
                      <button
                        type="button"
                        onClick={() => onAbrirEnvio(r)}
                        className="ui-boton ui-boton-primario !min-h-[38px] !px-3 !text-xs"
                      >
                        <MessageCircle size={15} aria-hidden="true" />
                        Felicitar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Vista móvil / tableta (<900 px) */}
      <div className="cumple-orden-movil">
        <button
          type="button"
          onClick={alternarOrdenCumpleanios}
          className="ui-boton ui-boton-secundario !min-h-[38px] !px-3 !text-xs"
        >
          {ordenVisual === 'asc' ? (
            <ArrowUp size={14} aria-hidden="true" />
          ) : ordenVisual === 'desc' ? (
            <ArrowDown size={14} aria-hidden="true" />
          ) : (
            <ArrowUpDown size={14} aria-hidden="true" />
          )}
          <span>{textoOrdenMovil}</span>
        </button>
      </div>

      <div className="cumple-tarjetas">
        {registrosPaginados.map(r => (
          <article key={`${r.persona_origen}-${r.persona_id}-mov`} className="cumple-tarjeta">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--ui-texto)]">{r.nombre_completo}</h3>
                <p className="text-xs text-[var(--ui-texto-secundario)]">
                  {r.subtitulo}{r.clave ? ` · ${r.clave}` : ''}
                </p>
              </div>
              <span className={`cumple-insignia ${CLASE_ORIGEN[r.persona_origen]}`}>
                {ETIQUETA_ORIGEN[r.persona_origen]}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <strong className="text-[var(--ui-texto)]">
                {formatearFechaCumpleaniosTabla(r.fecha_celebracion, r.anio, anioActual)}
              </strong>
              <EtiquetaDias dias={r.dias_restantes} />
              {r.fecha_fuente === 'CURP' && (
                <span className="cumple-insignia cumple-insignia-alerta">Inferida de CURP</span>
              )}
              {r.es_doble_funcion && (
                <span className="cumple-insignia cumple-insignia-neutra">Docente + Admin</span>
              )}
            </div>

            {r.dias_inhabiles.length > 0 && (
              <p className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                <CalendarX size={12} aria-hidden="true" />
                Coincide con día inhábil: {r.dias_inhabiles[0]}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {r.entregado_anual ? (
                <span className="cumple-insignia cumple-insignia-ok">Diseño entregado {r.anio}</span>
              ) : (
                <span className="cumple-insignia cumple-insignia-alerta">Diseño pendiente</span>
              )}
              {!esComunicacion && <EstadoEnvioInsignia registro={r} />}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onAbrirDiseno(r)}
                className="ui-boton ui-boton-secundario flex-1 !min-h-[42px] !text-xs"
              >
                <ImagePlus size={15} aria-hidden="true" />
                {puedeEditarDiseno ? (r.diseno ? 'Gestionar diseño' : 'Subir diseño') : 'Ver diseño'}
              </button>
              {!esComunicacion && (
                <button
                  type="button"
                  onClick={() => onAbrirEnvio(r)}
                  className="ui-boton ui-boton-primario flex-1 !min-h-[42px] !text-xs"
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  Felicitar
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {/* Paginación */}
      <div className="cumple-paginacion" aria-label="Paginación de cumpleaños">
        <span className="text-xs font-medium text-[var(--ui-texto-secundario)]">
          Mostrando {inicio}–{fin} de {registrosOrdenados.length}{' '}
          {registrosOrdenados.length === 1 ? 'persona' : 'personas'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="ui-boton ui-boton-secundario !min-h-[36px] !px-3 !text-xs"
            disabled={paginaActual === 0}
            onClick={() => setPagina(p => Math.max(0, p - 1))}
          >
            Anterior
          </button>
          <span className="text-xs font-semibold text-[var(--ui-texto)]">
            Página {paginaActual + 1} de {totalPaginas}
          </span>
          <button
            type="button"
            className="ui-boton ui-boton-secundario !min-h-[36px] !px-3 !text-xs"
            disabled={paginaActual >= totalPaginas - 1}
            onClick={() => setPagina(p => Math.min(totalPaginas - 1, p + 1))}
          >
            Siguiente
          </button>
        </div>
      </div>
    </>
  );
}
