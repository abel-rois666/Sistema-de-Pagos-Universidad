import { supabase } from '../lib/supabase';
import { limpiarNombre } from '../personal/nombres';

export interface FirmanteEscolar {
  id: string;
  nombre: string;
  cargo: string;
}

const COLUMNAS_FIRMANTE = 'id,nombres,apellido_paterno,apellido_materno,puesto' as const;

function prepararFirmantes(personal: { id: string; nombres?: string | null; apellido_paterno?: string | null;
  apellido_materno?: string | null; puesto?: string | null }[]): FirmanteEscolar[] {
  return personal.map(empleado => ({
    id: empleado.id,
    nombre: [empleado.nombres, empleado.apellido_paterno, empleado.apellido_materno].map(limpiarNombre).filter(Boolean).join(' '),
    cargo: limpiarNombre(empleado.puesto),
  })).filter(firmante => firmante.nombre && firmante.cargo)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX') || a.cargo.localeCompare(b.cargo, 'es-MX'));
}

export async function consultarFirmantesEscolares(signal: AbortSignal): Promise<FirmanteEscolar[]> {
  const { data, error } = await supabase.from('empleados')
    .select(COLUMNAS_FIRMANTE)
    .eq('estatus', 'activo').eq('firmante_boletas', true)
    .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(12000)]));
  if (error) throw new Error('No se pudo consultar la lista de firmantes autorizados.');

  return prepararFirmantes(data ?? []);
}

export async function consultarRectoriaActa(signal: AbortSignal): Promise<FirmanteEscolar[]> {
  const { data, error } = await supabase.from('empleados').select('id,nombres,apellido_paterno,apellido_materno,puesto,sexo')
    .eq('estatus', 'activo').or('puesto.ilike.rector,puesto.ilike.rectora')
    .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(12000)]));
  if (error) throw new Error('No se pudo consultar el personal de Rectoría.');
  return prepararFirmantes((data ?? []).map(empleado => {
    const sexo = limpiarNombre(empleado.sexo).toLowerCase();
    const femenino = sexo === 'femenino' || sexo === 'm' || limpiarNombre(empleado.puesto).toLowerCase() === 'rectora';
    return { ...empleado, puesto: femenino ? 'Rectora' : 'Rector' };
  }));
}
