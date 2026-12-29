import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, Cake, Cloud, FileText, RefreshCw } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { cumpleaniosService } from '../../services/cumpleaniosService';
import Buscador from '../ui/Buscador';
import EstadoError from '../ui/EstadoError';
import { CampoConAyuda } from '../ui/AyudaContextual';
import LoadingSkeleton from '../LoadingSkeleton';
import {
  generarOpcionesAniosCumpleanios,
  MESES_NOMBRES,
  obtenerFechaHoyCdmx,
  origenesPermitidosPorRol,
} from '../../cumpleanios/fechas';
import type { FiltrosCumpleanios, HorizonteCumpleanios, OrigenPersonaCumple, RegistroCumpleanios } from '../../cumpleanios/types';
import { crearFiltrosInicialesCumpleanios, useCumpleanios } from '../../hooks/useCumpleanios';
import TablaTarjetasCumpleanios from './TablaTarjetasCumpleanios';
import ModalDisenoCumpleanios from './ModalDisenoCumpleanios';
import ModalEnvioWhatsApp from './ModalEnvioWhatsApp';
import PanelPlantillasCumpleanios from './PanelPlantillasCumpleanios';
import PanelConfigTelegram from './PanelConfigTelegram';
import './cumpleanios.css';

type Pestania = 'lista' | 'plantillas' | 'telegram';

export default function CumpleaniosModule() {
  const rol = useAppStore(s => s.currentUser?.rol || '');
  const esAdmin = rol === 'ADMINISTRADOR';
  const esComunicacion = rol === 'STAFF COMUNICACION';
  const puedeEditarDiseno = esAdmin || esComunicacion;
  const origenesPermitidos = useMemo(() => origenesPermitidosPorRol(rol), [rol]);

  const [pestania, setPestania] = useState<Pestania>('lista');
  const [filtros, setFiltros] = useState<FiltrosCumpleanios>(() => crearFiltrosInicialesCumpleanios());
  const [registroDiseno, setRegistroDiseno] = useState<RegistroCumpleanios | null>(null);
  const [registroEnvio, setRegistroEnvio] = useState<RegistroCumpleanios | null>(null);
  const [estadoDriveInfo, setEstadoDriveInfo] = useState<{ conectado: boolean; correo: string | null } | null>(null);

  useEffect(() => {
    if (!puedeEditarDiseno) return;
    let vigente = true;
    void cumpleaniosService.invocarDrive<{ conectado: boolean; correo: string | null }>({
      action: 'estado_drive',
    }).then(res => {
      if (vigente && res.data) setEstadoDriveInfo(res.data);
    });
    return () => { vigente = false; };
  }, [puedeEditarDiseno]);

  const { datos, cargando, error, recargar } = useCumpleanios(filtros);

  const anioBaseActual = Number((datos?.fecha_hoy || obtenerFechaHoyCdmx()).slice(0, 4));
  const opcionesAnios = useMemo(
    () => generarOpcionesAniosCumpleanios(anioBaseActual, filtros.anio),
    [anioBaseActual, filtros.anio],
  );

  const registroDisenoActual = useMemo(() => {
    if (!registroDiseno) return null;
    return datos?.registros.find(
      r => r.persona_origen === registroDiseno.persona_origen
        && r.persona_id === registroDiseno.persona_id
        && r.anio === registroDiseno.anio,
    ) ?? registroDiseno;
  }, [datos?.registros, registroDiseno]);

  const registroEnvioActual = useMemo(() => {
    if (!registroEnvio) return null;
    return datos?.registros.find(
      r => r.persona_origen === registroEnvio.persona_origen
        && r.persona_id === registroEnvio.persona_id
        && r.anio === registroEnvio.anio,
    ) ?? registroEnvio;
  }, [datos?.registros, registroEnvio]);

  const actualizarFiltro = <K extends keyof FiltrosCumpleanios>(campo: K, valor: FiltrosCumpleanios[K]) => {
    setFiltros(prev => ({ ...prev, [campo]: valor }));
  };

  return (
    <section className="cumple-contenedor">
      <header className="cumple-cabecera">
        <div>
          <h1 className="cumple-titulo flex items-center gap-2.5">
            <Cake size={28} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />
            Cumpleaños y felicitaciones
          </h1>
          <p className="cumple-subtitulo">
            {esComunicacion
              ? 'Gestión anual de diseños en Drive y control de entregas. Los datos de contacto permanecen ocultos para este perfil.'
              : 'Seguimiento unificado de cumpleaños, diseños anuales en Drive, WhatsApp asistido y alertas de Telegram.'}
          </p>
          {puedeEditarDiseno && estadoDriveInfo?.conectado && estadoDriveInfo.correo && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--ui-texto-secundario)]">
              <Cloud size={13} aria-hidden="true" />
              Drive institucional: <span className="font-mono">{estadoDriveInfo.correo}</span>
            </p>
          )}
        </div>
        <button type="button" onClick={recargar} disabled={cargando} className="ui-boton ui-boton-secundario shrink-0">
          <RefreshCw size={16} className={cargando ? 'animate-spin' : ''} aria-hidden="true" />
          Actualizar
        </button>
      </header>

      {puedeEditarDiseno && estadoDriveInfo?.conectado === false && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
            {esAdmin
              ? 'La cuenta institucional de Google Drive no está conectada. Conéctala para subir o eliminar diseños.'
              : 'La cuenta institucional de Google Drive no está conectada. Solicita a Administración reconectarla en Configuración → Generales.'}
          </span>
          {esAdmin && (
            <Link to="/configuracion-app" className="ui-boton ui-boton-secundario !min-h-[36px] !text-xs shrink-0">
              Ir a Configuración general
            </Link>
          )}
        </div>
      )}

      <div className="cumple-tabs" role="tablist" aria-label="Secciones de cumpleaños">
        <button type="button" role="tab" aria-selected={pestania === 'lista'} className="cumple-tab" onClick={() => setPestania('lista')}>
          <Cake size={16} aria-hidden="true" /> Calendario y lista
        </button>
        {(esAdmin || esComunicacion) && (
          <button type="button" role="tab" aria-selected={pestania === 'plantillas'} className="cumple-tab" onClick={() => setPestania('plantillas')}>
            <FileText size={16} aria-hidden="true" /> Plantillas
          </button>
        )}
        {esAdmin && (
          <button type="button" role="tab" aria-selected={pestania === 'telegram'} className="cumple-tab" onClick={() => setPestania('telegram')}>
            <Bell size={16} aria-hidden="true" /> Alertas y Telegram
          </button>
        )}
      </div>

      {error && <EstadoError mensaje={error} onReintentar={recargar} />}

      {cargando && !datos ? (
        <LoadingSkeleton type="table" text="Cargando cumpleaños…" />
      ) : datos ? (
        <>
          {pestania === 'lista' && (
            <>
              <div className="cumple-kpis">
                <div className="cumple-kpi">
                  <span className="cumple-kpi-etiqueta">Hoy</span>
                  <span className="cumple-kpi-valor">{datos.resumen.hoy}</span>
                </div>
                <div className="cumple-kpi">
                  <span className="cumple-kpi-etiqueta">Próximos 7 días</span>
                  <span className="cumple-kpi-valor">{datos.resumen.proximos_7}</span>
                </div>
                <div className="cumple-kpi">
                  <span className="cumple-kpi-etiqueta">Sin diseño (ventana)</span>
                  <span className="cumple-kpi-valor">{datos.resumen.sin_diseno_7}</span>
                </div>
                <div className="cumple-kpi">
                  <span className="cumple-kpi-etiqueta">En el mes actual</span>
                  <span className="cumple-kpi-valor">{datos.resumen.mes_actual}</span>
                </div>
                {!esComunicacion && datos.resumen.enviados_anio !== null && (
                  <div className="cumple-kpi">
                    <span className="cumple-kpi-etiqueta">Enviados en {datos.anio}</span>
                    <span className="cumple-kpi-valor">{datos.resumen.enviados_anio}</span>
                  </div>
                )}
              </div>

              <div className="cumple-filtros">
                <div className="cumple-buscador-col">
                  <Buscador
                    etiqueta="Buscar persona"
                    placeholder="Nombre, carrera, puesto o clave…"
                    valor={filtros.busqueda}
                    onChange={valor => actualizarFiltro('busqueda', valor)}
                    consultando={cargando}
                  />
                </div>

                <CampoConAyuda etiqueta="Horizonte" ayuda="Filtra en el servidor para mantener respuestas rápidas.">
                  <select
                    value={filtros.horizonte}
                    onChange={e => actualizarFiltro('horizonte', e.target.value as HorizonteCumpleanios)}
                    className="cumple-control"
                  >
                    <option value="HOY">Hoy</option>
                    <option value="PROXIMOS_7">Próximos 7 días</option>
                    <option value="PROXIMOS_15">Próximos 15 días</option>
                    <option value="MES">Por mes</option>
                    <option value="TODOS">Todo el padrón</option>
                    <option value="SIN_FECHA">Sin fecha registrada</option>
                  </select>
                </CampoConAyuda>

                {filtros.horizonte === 'MES' && (
                  <CampoConAyuda etiqueta="Mes" ayuda="Selecciona el mes a consultar.">
                    <select
                      value={filtros.mes}
                      onChange={e => actualizarFiltro('mes', Number(e.target.value))}
                      className="cumple-control"
                    >
                      {MESES_NOMBRES.map((nombre, idx) => (
                        <option key={nombre} value={idx + 1}>{nombre}</option>
                      ))}
                    </select>
                  </CampoConAyuda>
                )}

                <CampoConAyuda etiqueta="Año de campaña" ayuda="Cada persona tiene 1 diseño y 1 felicitación por año.">
                  <select
                    value={filtros.anio}
                    onChange={e => actualizarFiltro('anio', Number(e.target.value))}
                    className="cumple-control"
                  >
                    {opcionesAnios.map(anio => (
                      <option key={anio} value={anio}>{anio}</option>
                    ))}
                  </select>
                </CampoConAyuda>

                {origenesPermitidos.length > 1 && (
                  <CampoConAyuda etiqueta="Perfil" ayuda="Solo aparecen perfiles autorizados para tu cuenta.">
                    <select
                      value={filtros.origen}
                      onChange={e => actualizarFiltro('origen', e.target.value as 'TODOS' | OrigenPersonaCumple)}
                      className="cumple-control"
                    >
                      <option value="TODOS">Todos los autorizados</option>
                      {origenesPermitidos.includes('ALUMNO') && <option value="ALUMNO">Alumnos</option>}
                      {origenesPermitidos.includes('DOCENTE') && <option value="DOCENTE">Docentes</option>}
                      {origenesPermitidos.includes('ADMINISTRATIVO') && <option value="ADMINISTRATIVO">Administrativos</option>}
                    </select>
                  </CampoConAyuda>
                )}
              </div>

              <div className="cumple-checks">
                <label className="cumple-check-label">
                  <input
                    type="checkbox"
                    checked={filtros.solo_sin_diseno}
                    onChange={e => actualizarFiltro('solo_sin_diseno', e.target.checked)}
                  />
                  <span>Solo sin diseño anual</span>
                </label>
                {!esComunicacion && (
                  <label className="cumple-check-label">
                    <input
                      type="checkbox"
                      checked={filtros.solo_pendiente_envio}
                      onChange={e => actualizarFiltro('solo_pendiente_envio', e.target.checked)}
                    />
                    <span>Solo pendientes de envío</span>
                  </label>
                )}
                {(filtros.horizonte === 'MES' || filtros.horizonte === 'TODOS') && (
                  <label className="cumple-check-label">
                    <input
                      type="checkbox"
                      checked={filtros.ocultar_pasados}
                      onChange={e => actualizarFiltro('ocultar_pasados', e.target.checked)}
                    />
                    <span>Ocultar fechas pasadas</span>
                  </label>
                )}
              </div>

              <TablaTarjetasCumpleanios
                registros={datos.registros}
                anioActual={Number(datos.fecha_hoy.slice(0, 4))}
                esComunicacion={esComunicacion}
                puedeEditarDiseno={puedeEditarDiseno}
                onAbrirDiseno={setRegistroDiseno}
                onAbrirEnvio={setRegistroEnvio}
              />
            </>
          )}

          {pestania === 'plantillas' && (esAdmin || esComunicacion) && (
            <PanelPlantillasCumpleanios
              plantillas={datos.plantillas}
              esAdmin={esAdmin}
              esComunicacion={esComunicacion}
              onActualizado={recargar}
            />
          )}

          {pestania === 'telegram' && esAdmin && (
            <PanelConfigTelegram
              configuracion={datos.configuracion}
              destinos={datos.telegram_destinos}
              onActualizado={recargar}
            />
          )}

          {registroDisenoActual && (
            <ModalDisenoCumpleanios
              registro={registroDisenoActual}
              puedeEditar={puedeEditarDiseno}
              onCerrar={() => setRegistroDiseno(null)}
              onActualizado={recargar}
            />
          )}

          {registroEnvioActual && !esComunicacion && (
            <ModalEnvioWhatsApp
              registro={registroEnvioActual}
              plantillas={datos.plantillas}
              onCerrar={() => setRegistroEnvio(null)}
              onActualizado={recargar}
            />
          )}
        </>
      ) : null}
    </section>
  );
}
