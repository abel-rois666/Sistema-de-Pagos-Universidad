import {validarArchivoTitulacion} from '../titulacion/revision';
import {supabase} from '../lib/supabase';
import type {FichaTitulacion,AlumnoPrograma} from '../types';
import type { AlumnoDocumento } from '../titulacion/documentos/dominio';
const campos=['modalidad','pago_titulacion','certificado_estudios','ingles','servicio_social_req','fotografias','doc_antecedente','doc_antecedente_nota','doc_acta_nacimiento','doc_acta_nacimiento_nota','doc_curp','doc_curp_nota','doc_titulo_profesional','doc_titulo_profesional_nota','doc_cedula_profesional','doc_cedula_profesional_nota','promedio_alto_rendimiento','fecha_inicio_tramite','fecha_estimada_culminacion','enlace_drive','libro','foja','folio_control','fecha_examen','fecha_exencion'];
const RESPUESTA_NO_CONFIRMADA = 'No se pudo confirmar el cambio. La captura se conserva. Consulta el expediente antes de volver a guardar.';

async function conLimiteTitulacion<T>(peticion: (signal: AbortSignal) => PromiseLike<T>, mensaje: string, ms: number): Promise<T> {
 const controlador = new AbortController();
 let temporizador: ReturnType<typeof setTimeout> | undefined;
 try {
  const limite = new Promise<never>((_, rechazar) => {
   temporizador = setTimeout(() => { rechazar(new Error(mensaje)); controlador.abort(); }, ms);
  });
  return await Promise.race([limite, peticion(controlador.signal)]);
 } finally {
  clearTimeout(temporizador);
 }
}

export async function consultarFichaTitulacion(alumno: string, programa: string): Promise<FichaTitulacion | null> {
 const { data, error } = await conLimiteTitulacion(signal => supabase.from('ficha_titulacion').select('*')
  .eq('alumno_id', alumno).eq('alumno_programa_id', programa).is('archivado_en', null).abortSignal(signal).maybeSingle(),
  'El expediente tardó demasiado en responder. Reintenta la consulta.', 15000);
 if (error) throw new Error(error.message);
 return data as FichaTitulacion | null;
}

export async function guardarTitulacion(alumno:string,programa:string,ficha:FichaTitulacion|null,draft:object,accion='GUARDAR',motivo='Actualización revisada del trámite'){
 if(motivo.trim().length<5)throw new Error('Describe el motivo de la operación (mínimo 5 caracteres).');
 const datos=Object.fromEntries(Object.entries(draft).filter(([k])=>campos.includes(k)||['plan_pago_requisito_id','servicio_social_requisito_id'].includes(k)));
 const {data,error,status}=await conLimiteTitulacion(signal => supabase.rpc('titulacion_guardar_v1',{
  p_alumno:alumno,p_programa:programa,p_id:ficha?.id||null,p_revision:ficha?.revision??0,p_datos:datos,p_accion:accion,p_motivo:motivo,
 }).abortSignal(signal), RESPUESTA_NO_CONFIRMADA, 25000);
 if(error && [0,502,503,504].includes(status))throw new Error(RESPUESTA_NO_CONFIRMADA);
 if(error)throw new Error(['PGRST202','42883'].includes(error.code)?'Falta instalar titulación por programa (20261110100000). La captura se conserva.':error.message);
 if(!data?.id || data.alumno_id!==alumno || data.alumno_programa_id!==programa || (ficha && data.id!==ficha.id))
  throw new Error(RESPUESTA_NO_CONFIRMADA);
 return data as FichaTitulacion;
}

export interface ConsultaTitulacion {fichas:FichaTitulacion[];programas:AlumnoPrograma[];ocupados:string[]}
function falloRevision(error:{code?:string;message:string}){return new Error(['PGRST202','42883'].includes(error.code||'')?'Falta instalar la revisión y archivo de titulación (20261110120000). No se modificó ninguna ficha.':error.message);}
export async function consultarTitulacion(alumno:string,signal?:AbortSignal):Promise<ConsultaTitulacion>{
 let q=supabase.rpc('titulacion_consultar_v1',{p_alumno:alumno});if(signal)q=q.abortSignal(signal);const {data,error}=await q;
 if(error)throw falloRevision(error);if(!data||!Array.isArray(data.fichas)||!Array.isArray(data.programas)||!Array.isArray(data.ocupados))throw new Error('Consulta de titulación incompleta.');return data;
}

export async function consultarClaveInstitucionDocumento(señal: AbortSignal): Promise<string> {
 const clave = await supabase.from('configuracion_app').select('valor').eq('id', 'clave_institucion').abortSignal(señal).maybeSingle();
 if (clave.error) throw new Error('No se pudo consultar la clave de institución.');
 return clave.data?.valor ?? '';
}

export async function consultarAlumnosDocumentoPorCurp(curp: string, señal: AbortSignal): Promise<AlumnoDocumento[]> {
 const { data, error } = await supabase.from('alumnos').select('id, nombres, apellido_paterno, apellido_materno, nombre_completo, curp, matricula')
  .ilike('curp', curp).limit(2).abortSignal(señal);
 if (error) throw new Error('No se pudo buscar el alumno por CURP.');
 return data ?? [];
}

export async function consultarDatosCotejoDocumento(alumnoId: string, señal: AbortSignal) {
 const [alumno, claveInstitucion] = await Promise.all([
  supabase.from('alumnos').select('id, nombres, apellido_paterno, apellido_materno, nombre_completo, curp, matricula')
   .eq('id', alumnoId).abortSignal(señal).single(),
  consultarClaveInstitucionDocumento(señal),
 ]);
 if (alumno.error || !alumno.data) throw new Error('No se pudieron actualizar los datos del alumno.');
 return { alumno: alumno.data as AlumnoDocumento, claveInstitucion };
}
export async function archivarTitulacion(ficha:FichaTitulacion,motivo:string){
 validarArchivoTitulacion(ficha,motivo);
 const {error,status}=await conLimiteTitulacion(signal => supabase.rpc('titulacion_archivar_v1',{
  p_id:ficha.id,p_revision:ficha.revision??0,p_motivo:motivo.trim(),
 }).abortSignal(signal), RESPUESTA_NO_CONFIRMADA, 25000);
 if(error && [0,502,503,504].includes(status))throw new Error(RESPUESTA_NO_CONFIRMADA);
 if(error)throw falloRevision(error);
}
export async function asociarTitulacionAnterior(ficha:FichaTitulacion,programa:string,motivo:string):Promise<FichaTitulacion>{
 const {data,error}=await supabase.rpc('titulacion_asociar_anterior_v1',{p_id:ficha.id,p_revision:ficha.revision??0,p_programa:programa,p_motivo:motivo.trim()});if(error)throw falloRevision(error);if(!data?.id)throw new Error('No se confirmó la asignación. Actualiza antes de reintentar.');return data;
}
