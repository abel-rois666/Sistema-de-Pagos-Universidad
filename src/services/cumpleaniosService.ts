import { supabase } from '../lib/supabase';
import type {
  AlcanceTelegram,
  ConfiguracionCumpleanios,
  EstadoEnvioCumple,
  FiltrosCumpleanios,
  OrigenPersonaCumple,
  RespuestaConsultaCumpleanios,
  ResumenInicioCumpleanios,
} from '../cumpleanios/types';

export interface ResultadoServicio<T> {
  data: T | null;
  error: string | null;
}

function mensajeError(err: unknown, respaldo: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string' && err.message.trim()) {
    return err.message;
  }
  return respaldo;
}

export const cumpleaniosService = {
  async consultar(filtros: FiltrosCumpleanios): Promise<ResultadoServicio<RespuestaConsultaCumpleanios>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_consultar_v1', { p_filtros: filtros });
      if (error) return { data: null, error: error.message };
      return { data: data as RespuestaConsultaCumpleanios, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo consultar el módulo de cumpleaños.') };
    }
  },

  async resumenInicio(anio?: number): Promise<ResultadoServicio<ResumenInicioCumpleanios>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_resumen_inicio_v1', { p_anio: anio ?? null });
      if (error) return { data: null, error: error.message };
      return { data: data as ResumenInicioCumpleanios, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo cargar el resumen de cumpleaños.') };
    }
  },

  async guardarEnvio(payload: {
    persona_origen: OrigenPersonaCumple;
    persona_id: string;
    anio: number;
    estado: EstadoEnvioCumple;
    fecha_programada?: string | null;
    mensaje_final?: string | null;
    canal?: 'WHATSAPP' | 'TELEGRAM' | 'OTRO';
    notas?: string | null;
    nombre_completo?: string;
  }): Promise<ResultadoServicio<{ id: string; estado: EstadoEnvioCumple; telegram_chat_id?: string | null; telegram_message_id?: number | null }>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_guardar_envio_v1', { p_payload: payload });
      if (error) return { data: null, error: error.message };
      const resultado = data as { id: string; estado: EstadoEnvioCumple; telegram_chat_id?: string | null; telegram_message_id?: number | null };
      if (resultado.estado === 'ENVIADO' && resultado.telegram_chat_id && resultado.telegram_message_id) {
        // Sincronización inversa opcional web → Telegram sin bloquear el guardado principal.
        void supabase.functions.invoke('cumpleanios-telegram-webhook', {
          body: {
            action: 'sincronizar_envio_web',
            telegram_chat_id: resultado.telegram_chat_id,
            telegram_message_id: resultado.telegram_message_id,
            nombre_completo: payload.nombre_completo || 'Cumpleañero',
          },
        }).catch(() => undefined);
      }
      return { data: resultado, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo guardar el estado de envío.') };
    }
  },

  async actualizarPreferenciaPersona(payload: {
    persona_origen: OrigenPersonaCumple;
    persona_id: string;
    no_felicitar: boolean;
    motivo_no_felicitar?: string | null;
  }): Promise<ResultadoServicio<{ ok: boolean }>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_actualizar_preferencia_persona_v1', { p_payload: payload });
      if (error) return { data: null, error: error.message };
      return { data: data as { ok: boolean }, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo actualizar la preferencia.') };
    }
  },

  async guardarPlantilla(payload: {
    id?: string;
    perfil: OrigenPersonaCumple;
    nombre: string;
    cuerpo_whatsapp: string;
    cuerpo_telegram: string;
    nota_diseno: string;
    activa: boolean;
    predeterminada: boolean;
  }): Promise<ResultadoServicio<{ ok: boolean; id: string }>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_guardar_plantilla_v1', { p_payload: payload });
      if (error) return { data: null, error: error.message };
      return { data: data as { ok: boolean; id: string }, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo guardar la plantilla.') };
    }
  },

  async guardarConfiguracion(payload: Partial<ConfiguracionCumpleanios>): Promise<ResultadoServicio<{ ok: boolean }>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_guardar_configuracion_v1', { p_payload: payload });
      if (error) return { data: null, error: error.message };
      return { data: data as { ok: boolean }, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo guardar la configuración.') };
    }
  },

  async gestionarDestinoTelegram(payload: {
    accion: 'GUARDAR' | 'ELIMINAR';
    id?: string;
    nombre?: string;
    chat_id?: string;
    alcance?: AlcanceTelegram;
    activo?: boolean;
    permite_confirmar_envio?: boolean;
    recibe_diario?: boolean;
    recibe_semanal?: boolean;
    recibe_pendientes_diseno?: boolean;
  }): Promise<ResultadoServicio<{ ok: boolean; id?: string }>> {
    try {
      const { data, error } = await supabase.rpc('cumpleanios_gestionar_telegram_destino_v1', { p_payload: payload });
      if (error) return { data: null, error: error.message };
      return { data: data as { ok: boolean; id?: string }, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo guardar el destino de Telegram.') };
    }
  },

  async invocarDrive<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<ResultadoServicio<T>> {
    try {
      const { data, error } = await supabase.functions.invoke('cumpleanios-drive', { body });
      if (error) return { data: null, error: error.message || 'No se pudo completar la operación en Drive.' };
      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
        return { data: null, error: data.error };
      }
      return { data: data as T, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo conectar con Google Drive.') };
    }
  },

  async probarTelegram(destinoId?: string): Promise<ResultadoServicio<{ ok: boolean }>> {
    try {
      const { data, error } = await supabase.functions.invoke('cumpleanios-telegram-notificar', {
        body: { tipo: 'PRUEBA', destino_id: destinoId ?? null },
      });
      if (error) return { data: null, error: error.message };
      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
        return { data: null, error: data.error };
      }
      return { data: data as { ok: boolean }, error: null };
    } catch (err) {
      return { data: null, error: mensajeError(err, 'No se pudo enviar la prueba de Telegram.') };
    }
  },
};
