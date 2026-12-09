import { supabase } from '../../lib/supabase';
import { esValidezExpedicion, type ExpedicionAcademica, type IdentificacionExpedicion, type TipoExpedicion } from './verificacion';

const INSTALACION = 'El registro de expediciones todavía no está disponible en Supabase.';
const FUNCION_ARCHIVOS = 'archivos-expediciones';
function comprobarError(error: { code?: string; message: string } | null) {
  if (error) throw new Error(['PGRST202', '42883'].includes(error.code || '') ? INSTALACION : error.message);
}

async function comprobarErrorArchivo(error: { context?: unknown } | null, mensaje: string) {
  if (!error) return;
  const respuesta = error.context;
  if (respuesta instanceof Response) {
    const cuerpo = await respuesta.json().catch(() => null);
    if (typeof cuerpo?.error === 'string') throw new Error(cuerpo.error);
  }
  throw new Error(mensaje);
}

export async function registrarExpedicion(datos: {
  codigo: string; alumno: string; programa: string; tipo: TipoExpedicion; folio: string; fecha: string;
}, pdf: Blob, identidad: IdentificacionExpedicion) {
  const cuerpo = new FormData();
  for (const [campo, valor] of Object.entries(datos)) cuerpo.append(campo, valor);
  cuerpo.append('identidad', JSON.stringify(identidad));
  cuerpo.append('pdf', pdf, 'expedicion.pdf');
  const { data, error } = await supabase.functions.invoke<{ registro: ExpedicionAcademica }>(FUNCION_ARCHIVOS, {
    body: cuerpo, signal: AbortSignal.timeout(25000),
  });
  await comprobarErrorArchivo(error, 'No se pudo archivar la expedición. Reintenta para conservar el mismo folio.');
  const registro = data?.registro;
  if (!registro || !esValidezExpedicion(registro) || registro.codigo !== datos.codigo
    || registro.tipo !== datos.tipo || registro.folio !== (datos.folio || null) || registro.fecha_expedicion !== datos.fecha) {
    throw new Error('No se pudo confirmar la expedición. Reintenta para consultar el mismo registro.');
  }
  if (!registro.vigente) throw new Error('Esta expedición fue revocada. Prepara una nueva vista previa para emitir otra.');
}

export async function listarExpediciones(programa: string, pagina: number, signal: AbortSignal) {
  const { data, error } = await supabase.rpc('listar_expediciones_con_archivo', {
    p_programa: programa, p_pagina: pagina,
  }).abortSignal(signal);
  comprobarError(error);
  return (data || []) as ExpedicionAcademica[];
}

export async function recuperarPdfExpedicion(codigo: string, programa: string, signal: AbortSignal): Promise<Blob> {
  const { data, error } = await supabase.functions.invoke<Blob>(FUNCION_ARCHIVOS, {
    body: { accion: 'descargar', codigo, programa }, signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  await comprobarErrorArchivo(error, 'No se pudo recuperar el PDF archivado.');
  if (!(data instanceof Blob) || data.type !== 'application/pdf' || !data.size) {
    throw new Error('La respuesta del archivo no contiene un PDF.');
  }
  return data;
}

export async function revocarExpedicion(codigo: string, programa: string, motivo: string) {
  const { error } = await supabase.rpc('revocar_expedicion_academica', {
    p_codigo: codigo, p_programa: programa, p_motivo: motivo.trim(),
  }).abortSignal(AbortSignal.timeout(15000));
  comprobarError(error);
}
