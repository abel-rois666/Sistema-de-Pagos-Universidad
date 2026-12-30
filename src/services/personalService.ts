import { fetchAllSupabase, supabase } from '../lib/supabase';
import type { CandidatoPersonal,OrigenPersonal,PerfilPersonal,SeccionDatosPersonal,NombreDocentePendiente,RevisionNombreDocente,CoincidenciaPersonal,ConfiguracionInstitucionalPersonal } from '../personal/types';
import type { Docente } from '../types';
const faltaFuncion=(e:{code?:string;message?:string})=>e.code==='PGRST202'||e.code==='42883';
const parametros=(o:OrigenPersonal)=>({p_tipo:o.tipo,p_id:o.id});
export const personalService={
  async nombresPendientes(busqueda:string,pagina:number):Promise<{filas:NombreDocentePendiente[];total:number}>{const {data,error}=await supabase.rpc('personal_nombres_pendientes_v1',{p_busqueda:busqueda.trim(),p_offset:pagina*15});if(error){if(faltaFuncion(error))throw new Error('Instala la actualización de nombres de Personal para habilitar esta revisión.');throw error;}return data;},
  async revisarNombres(filas:RevisionNombreDocente[],motivo:string){const {data,error}=await supabase.rpc('personal_nombres_revisar_lote_v1',{p_filas:filas.map(f=>({docente_id:f.docente_id,revision:f.revision,original:f.original,nombres:f.nombres,apellido_paterno:f.apellido_paterno,apellido_materno:f.apellido_materno,revisado:f.revisado})),p_motivo:motivo});if(error)throw error;if(data?.revisados!==filas.length)throw new Error('El servidor no confirmó todos los nombres revisados. Actualiza antes de reintentar.');},
  async consultar(origen:OrigenPersonal,signal?:AbortSignal):Promise<PerfilPersonal|null>{
    for (const version of ['personal_consultar_v3','personal_consultar_v2','personal_consultar_v1'] as const) {
      signal?.throwIfAborted();
      const consulta=supabase.rpc(version,parametros(origen));
      const {data,error}=await (signal ? consulta.abortSignal(signal) : consulta);
      if(!error)return data as PerfilPersonal;
      if(!faltaFuncion(error))throw error;
    }
    return null;
  },
  async buscarPersonas(busqueda:string,pagina:number):Promise<{filas:CoincidenciaPersonal[];total:number}>{const {data,error}=await supabase.rpc('personal_buscar_personas_v1',{p_busqueda:busqueda,p_offset:pagina*10});if(error)throw error;return data;},
  async anadirFuncion(origen:OrigenPersonal,perfil:PerfilPersonal,destino:OrigenPersonal['tipo'],nuevoId:string,datos:Record<string,unknown>,motivo:string){const {data,error}=await supabase.rpc('personal_anadir_funcion_v1',{...parametros(origen),p_destino:destino,p_nuevo_id:nuevoId,p_revision:perfil.revision,p_original:perfil.original,p_datos:datos,p_motivo:motivo});if(error)throw error;if(data?.id!==nuevoId||!data.persona_id)throw new Error('El servidor no confirmó la función. Recarga antes de crear otro registro.');return data;},
  async guardarInstitucional(origen:OrigenPersonal,perfil:PerfilPersonal,datos:ConfiguracionInstitucionalPersonal,motivo:string){const {error}=await supabase.rpc('personal_institucional_guardar_v1',{...parametros(origen),p_revision:perfil.revision,p_original:perfil.referencia_institucional,p_datos:datos,p_motivo:motivo});if(error)throw error;},
  async guardarDocencia(origen:OrigenPersonal,perfil:PerfilPersonal,estatus:string,motivo:string){const {error}=await supabase.rpc('personal_docencia_guardar_v1',{...parametros(origen),p_revision:perfil.revision,p_original:perfil.referencia_docente,p_estatus:estatus,p_motivo:motivo});if(error)throw error;},
  async guardar(origen:OrigenPersonal,perfil:PerfilPersonal,seccion:SeccionDatosPersonal,datos:unknown,motivo:string){const {data,error}=await supabase.rpc('personal_guardar_v1',{...parametros(origen),p_revision:perfil.revision,p_original:perfil.original,p_seccion:seccion,p_datos:datos,p_motivo:motivo});if(error)throw error;if(!data?.persona_id)throw new Error('El servidor no confirmó el guardado del expediente.');return data;},
  async candidatos(docenteId:string,busqueda:string):Promise<CandidatoPersonal[]>{const {data,error}=await supabase.rpc('personal_candidatos_v1',{p_docente:docenteId,p_busqueda:busqueda.trim()});if(error)throw error;return data||[];},
  async vincular(docenteId:string,perfil:PerfilPersonal,candidato:CandidatoPersonal,motivo:string){const {error}=await supabase.rpc('personal_vincular_v1',{p_docente:docenteId,p_empleado:candidato.id,p_revision_docente:perfil.revision,p_revision_empleado:candidato.revision,p_original_docente:perfil.original,p_original_empleado:candidato.original,p_motivo:motivo});if(error)throw error;},
  async directorio(busqueda:string,pagina:number):Promise<{filas:Docente[];total:number}|null>{const {data,error}=await supabase.rpc('personal_directorio_docente_v1',{p_busqueda:busqueda,p_offset:pagina*15});if(error){if(faltaFuncion(error))return null;throw error;}return data;},
  async guardarDocenteLegado(docente:Partial<Docente>,id?:string){const payload={clave_legado:docente.clave_legado,nombre_completo:docente.nombre_completo,rfc:docente.rfc||null,curp:docente.curp||null,email:docente.email||null,estatus:docente.estatus};const q=id?supabase.from('docentes').update(payload).eq('id',id):supabase.from('docentes').insert(payload);const {data,error}=await q.select('id').single();if(error)throw error;if(!data?.id)throw new Error('No se confirmó el registro del docente.');return data.id as string;},
  async siguienteClave(){const {data,error}=await fetchAllSupabase(()=>supabase.from('docentes').select('clave_legado').ilike('clave_legado','PF%').order('id'));if(error)throw error;const n=Math.max(0,...(data||[]).map(d=>Number(d.clave_legado?.match(/^PF(\d+)$/i)?.[1]||0)))+1;return `PF${String(n).padStart(4,'0')}`;},
};
