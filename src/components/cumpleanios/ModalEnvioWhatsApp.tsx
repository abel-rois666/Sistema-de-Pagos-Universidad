import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Ban, CheckCircle2, Copy, ExternalLink, Loader2, X } from 'lucide-react';
import { CampoConAyuda } from '../ui/AyudaContextual';
import { useProteccionCaptura } from '../../app/ProteccionCaptura';
import { renderizarPlantilla } from '../../cumpleanios/plantillas';
import { construirEnlaceWhatsApp } from '../../cumpleanios/whatsapp';
import { copiarImagenODescargar } from '../../cumpleanios/portapapelesImagen';
import { tieneVistaPreviaDiseno } from '../../cumpleanios/telegram';
import { cumpleaniosService } from '../../services/cumpleaniosService';
import type { EstadoEnvioCumple, PlantillaCumpleanios, RegistroCumpleanios } from '../../cumpleanios/types';

interface Props {
  registro: RegistroCumpleanios;
  plantillas: PlantillaCumpleanios[];
  onCerrar: () => void;
  onActualizado: () => void;
}

export default function ModalEnvioWhatsApp({ registro, plantillas, onCerrar, onActualizado }: Props) {
  const plantillaDefault = plantillas.find(p => p.perfil === registro.persona_origen && p.predeterminada && p.activa)
    || plantillas.find(p => p.perfil === registro.persona_origen && p.activa);
  const inicial = registro.envio?.mensaje_final
    || (plantillaDefault
      ? renderizarPlantilla(plantillaDefault.cuerpo_whatsapp, registro)
      : `¡Feliz cumpleaños, ${registro.nombre_completo}! Te deseamos un excelente día de parte de CUOM.`);

  const [mensaje, setMensaje] = useState(inicial);
  const [estado, setEstado] = useState<EstadoEnvioCumple>(registro.envio?.estado || 'PENDIENTE');
  const [fechaProgramada, setFechaProgramada] = useState(registro.envio?.fecha_programada || registro.fecha_celebracion || '');
  const [noFelicitar, setNoFelicitar] = useState(registro.no_felicitar);
  const [motivoNo, setMotivoNo] = useState(registro.motivo_no_felicitar || '');
  const [urlPreview, setUrlPreview] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');

  const sucio = mensaje !== inicial || estado !== (registro.envio?.estado || 'PENDIENTE')
    || noFelicitar !== registro.no_felicitar;
  const solicitarSalida = useProteccionCaptura(sucio, procesando);

  useEffect(() => {
    if (!tieneVistaPreviaDiseno(registro.diseno)) return;
    let vigente = true;
    void cumpleaniosService.invocarDrive<{ url: string }>({
      action: 'obtener_imagen_firmada',
      persona_origen: registro.persona_origen,
      persona_id: registro.persona_id,
      anio: registro.anio,
    }).then(res => {
      if (vigente && res.data?.url) setUrlPreview(res.data.url);
    });
    return () => { vigente = false; };
  }, [
    registro.persona_origen,
    registro.persona_id,
    registro.anio,
    registro.diseno?.drive_file_id,
    registro.diseno?.storage_path,
  ]);

  const enlaceWa = construirEnlaceWhatsApp(registro.whatsapp_telefono || registro.telefono, mensaje);

  const copiarYAbrirWhatsApp = async () => {
    if (!enlaceWa) {
      setError('Esta persona no tiene un teléfono mexicano de 10 dígitos válido.');
      return;
    }
    setProcesando(true);
    setError('');
    try {
      if (urlPreview) {
        const resultado = await copiarImagenODescargar(
          urlPreview,
          registro.diseno?.nombre_archivo || `felicitacion-${registro.anio}.png`,
        );
        toast.success(
          resultado === 'COPIADA'
            ? 'Imagen copiada. Pégala en WhatsApp (Ctrl+V).'
            : 'Imagen descargada para adjuntarla en WhatsApp.',
        );
      }
      window.open(enlaceWa, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo preparar la imagen.');
    } finally {
      setProcesando(false);
    }
  };

  const guardarEstado = async (nuevoEstado: EstadoEnvioCumple) => {
    setProcesando(true);
    setError('');
    if (noFelicitar !== registro.no_felicitar || motivoNo !== (registro.motivo_no_felicitar || '')) {
      const prefRes = await cumpleaniosService.actualizarPreferenciaPersona({
        persona_origen: registro.persona_origen,
        persona_id: registro.persona_id,
        no_felicitar: noFelicitar,
        motivo_no_felicitar: motivoNo || null,
      });
      if (prefRes.error) {
        setProcesando(false);
        setError(prefRes.error);
        return;
      }
    }

    if (noFelicitar) {
      setProcesando(false);
      toast.success('Preferencia "No felicitar" guardada.');
      onActualizado();
      onCerrar();
      return;
    }

    const res = await cumpleaniosService.guardarEnvio({
      persona_origen: registro.persona_origen,
      persona_id: registro.persona_id,
      anio: registro.anio,
      estado: nuevoEstado,
      fecha_programada: nuevoEstado === 'PROGRAMADO' ? (fechaProgramada || null) : null,
      mensaje_final: mensaje,
      canal: 'WHATSAPP',
      nombre_completo: registro.nombre_completo,
    });
    setProcesando(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    toast.success(nuevoEstado === 'ENVIADO' ? 'Felicitación marcada como enviada.' : 'Estado de envío guardado.');
    onActualizado();
    onCerrar();
  };

  return (
    <div className="cumple-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-wa">
      <div className="cumple-modal">
        <div className="cumple-modal-head">
          <div>
            <h2 id="titulo-modal-wa" className="text-lg font-bold text-[var(--ui-texto)]">
              Felicitar por WhatsApp
            </h2>
            <p className="text-sm text-[var(--ui-texto-secundario)]">
              {registro.nombre_completo} · {registro.telefono || 'Sin teléfono registrado'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => solicitarSalida(onCerrar)}
            aria-label="Cerrar"
            className="ui-boton ui-boton-discreto !p-2"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="cumple-modal-body">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}

          {urlPreview && (
            <div className="flex justify-center rounded-xl border border-[var(--ui-borde)] bg-slate-50/70 dark:bg-slate-900/40 p-3">
              <img src={urlPreview} alt="Vista previa de felicitación" className="max-h-52 rounded-lg object-contain" />
            </div>
          )}

          {!registro.diseno && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              Aún no hay diseño cargado para este año. Puedes enviar solo el mensaje de texto o pedir a Comunicación que suba la imagen.
            </p>
          )}

          <CampoConAyuda
            etiqueta="Mensaje de felicitación"
            ayuda="Edita libremente el texto antes de abrir WhatsApp. El enlace se genera con https://wa.me/52 y el número a 10 dígitos."
          >
            <textarea
              rows={4}
              value={mensaje}
              onChange={e => setMensaje(e.target.value)}
              disabled={noFelicitar}
              className="cumple-control !h-auto py-2"
            />
          </CampoConAyuda>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CampoConAyuda
              etiqueta="Estado del envío"
              ayuda="Registra si la felicitación sigue pendiente, programada, ya fue enviada o se omitirá este año."
            >
              <select
                value={estado}
                onChange={e => setEstado(e.target.value as EstadoEnvioCumple)}
                disabled={noFelicitar}
                className="cumple-control"
              >
                <option value="PENDIENTE">Pendiente</option>
                <option value="PROGRAMADO">Programado</option>
                <option value="ENVIADO">Enviado</option>
                <option value="OMITIDO">Omitido</option>
              </select>
            </CampoConAyuda>

            {estado === 'PROGRAMADO' && !noFelicitar && (
              <CampoConAyuda
                etiqueta="Fecha programada"
                ayuda="Fecha prevista para enviar la felicitación."
              >
                <input
                  type="date"
                  value={fechaProgramada}
                  onChange={e => setFechaProgramada(e.target.value)}
                  className="cumple-control"
                />
              </CampoConAyuda>
            )}
          </div>

          <div className="rounded-xl border border-[var(--ui-borde)] p-3">
            <label className="cumple-check-label">
              <input
                type="checkbox"
                checked={noFelicitar}
                onChange={e => setNoFelicitar(e.target.checked)}
              />
              <Ban size={15} aria-hidden="true" />
              <span>No felicitar a esta persona (aplica también a alertas de Telegram)</span>
            </label>
            {noFelicitar && (
              <input
                type="text"
                value={motivoNo}
                onChange={e => setMotivoNo(e.target.value)}
                placeholder="Motivo opcional (ej. solicitud expresa)"
                className="cumple-control mt-2"
              />
            )}
          </div>

          {!noFelicitar && (
            <button
              type="button"
              disabled={procesando || !enlaceWa}
              onClick={copiarYAbrirWhatsApp}
              className="ui-boton ui-boton-secundario justify-center !min-h-[44px]"
            >
              {procesando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : urlPreview ? <Copy size={16} aria-hidden="true" /> : <ExternalLink size={16} aria-hidden="true" />}
              {urlPreview ? 'Copiar imagen y abrir WhatsApp' : 'Abrir WhatsApp'}
            </button>
          )}
        </div>

        <div className="cumple-modal-foot">
          <button
            type="button"
            onClick={() => solicitarSalida(onCerrar)}
            disabled={procesando}
            className="ui-boton ui-boton-secundario"
          >
            Cancelar
          </button>
          {!noFelicitar && estado !== 'ENVIADO' && (
            <button
              type="button"
              onClick={() => guardarEstado(estado)}
              disabled={procesando}
              className="ui-boton ui-boton-secundario"
            >
              Guardar estado
            </button>
          )}
          <button
            type="button"
            onClick={() => guardarEstado(noFelicitar ? 'OMITIDO' : 'ENVIADO')}
            disabled={procesando}
            className="ui-boton ui-boton-primario"
          >
            {procesando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
            {noFelicitar ? 'Guardar preferencia' : 'Marcar enviado'}
          </button>
        </div>
      </div>
    </div>
  );
}
