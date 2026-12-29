export type OrigenPersonaCumple = 'ALUMNO' | 'DOCENTE' | 'ADMINISTRATIVO';
export type FuenteFechaNacimiento = 'REGISTRO' | 'CURP' | 'SIN_FECHA';
export type Regla29Feb = '28_FEB' | '1_MAR';
export type HorizonteCumpleanios = 'HOY' | 'PROXIMOS_7' | 'PROXIMOS_15' | 'MES' | 'TODOS' | 'SIN_FECHA';
export type EstadoEnvioCumple = 'PENDIENTE' | 'PROGRAMADO' | 'ENVIADO' | 'OMITIDO';
export type AlcanceTelegram = 'ADMIN' | 'RH' | 'CONTROL_ESCOLAR' | 'ACADEMICO' | 'DOCENTES' | 'COMUNICACION';

export interface DisenoCumpleanios {
  id: string;
  drive_file_id: string | null;
  drive_url_archivo: string | null;
  drive_enlace_publico: string | null;
  enlace_publico_activo: boolean;
  storage_path: string | null;
  telegram_file_id?: string | null;
  mime_type: 'image/png' | 'image/jpeg' | 'image/webp' | null;
  nombre_archivo: string | null;
  origen_diseno: 'SUBIDA_DIRECTA' | 'DRIVE_PICKER';
  entregado_anual: boolean;
  entregado_en: string | null;
  notas: string | null;
}

export interface EnvioCumpleanios {
  estado: EstadoEnvioCumple;
  fecha_programada: string | null;
  enviado_en: string | null;
  origen_confirmacion: 'WEB' | 'TELEGRAM' | null;
  actor_telegram: string | null;
  mensaje_final: string | null;
  notas: string | null;
}

export interface RegistroCumpleanios {
  persona_origen: OrigenPersonaCumple;
  persona_id: string;
  referencia_id: string;
  anio: number;
  nombre_completo: string;
  subtitulo: string;
  clave: string;
  es_doble_funcion: boolean;
  fecha_nacimiento: string | null;
  fecha_fuente: FuenteFechaNacimiento;
  fecha_celebracion: string | null;
  mes_celebracion: number | null;
  dia_celebracion: number | null;
  dias_restantes: number | null;
  dias_inhabiles: string[];
  telefono: string | null;
  whatsapp_telefono: string | null;
  email: string | null;
  curp: string | null;
  diseno: DisenoCumpleanios | null;
  entregado_anual: boolean;
  envio: EnvioCumpleanios | null;
  no_felicitar: boolean;
  motivo_no_felicitar: string | null;
}

export interface PlantillaCumpleanios {
  id: string;
  perfil: OrigenPersonaCumple;
  nombre: string;
  cuerpo_whatsapp: string;
  cuerpo_telegram: string;
  nota_diseno: string;
  activa: boolean;
  predeterminada: boolean;
}

export interface ConfiguracionCumpleanios {
  regla_29_feb: Regla29Feb;
  dias_anticipacion_diseno: number;
  dias_anticipacion_semana: number;
  hora_envio_local: string;
  zona_horaria: string;
  activo_alertas_telegram: boolean;
}

export interface DestinoTelegramCumpleanios {
  id: string;
  nombre: string;
  chat_id: string;
  alcance: AlcanceTelegram;
  activo: boolean;
  permite_confirmar_envio: boolean;
  recibe_diario: boolean;
  recibe_semanal: boolean;
  recibe_pendientes_diseno: boolean;
}

export interface ResumenCumpleanios {
  hoy: number;
  proximos_7: number;
  mes_actual: number;
  sin_diseno_7: number;
  sin_fecha: number;
  enviados_anio: number | null;
  pendientes_envio_7: number | null;
}

export interface RespuestaConsultaCumpleanios {
  rol: string;
  fecha_hoy: string;
  anio: number;
  configuracion: ConfiguracionCumpleanios;
  resumen: ResumenCumpleanios;
  registros: RegistroCumpleanios[];
  plantillas: PlantillaCumpleanios[];
  telegram_destinos: DestinoTelegramCumpleanios[];
}

export interface FiltrosCumpleanios {
  anio: number;
  horizonte: HorizonteCumpleanios;
  mes: number;
  origen: 'TODOS' | OrigenPersonaCumple;
  busqueda: string;
  solo_sin_diseno: boolean;
  solo_pendiente_envio: boolean;
  ocultar_pasados: boolean;
}

export interface ResumenInicioCumpleanios {
  fecha_hoy: string;
  anio: number;
  hoy: number;
  proximos_7: number;
  sin_diseno_7: number;
}
