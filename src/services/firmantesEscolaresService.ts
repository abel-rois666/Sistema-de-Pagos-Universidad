import { supabase } from '../lib/supabase';
import { limpiarNombre } from '../personal/nombres';

export interface FirmanteEscolar {
  id: string;
  nombre: string;
  cargo: string;
}

export async function consultarFirmantesEscolares(signal: AbortSignal): Promise<FirmanteEscolar[]> {
  const { data, error } = await supabase.from('empleados')
    .select('id,nombres,apellido_paterno,apellido_materno,puesto')
    .eq('estatus', 'activo').eq('firmante_boletas', true)
    .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(12000)]));
  if (error) throw new Error('No se pudo consultar la lista de firmantes autorizados.');

  return (data ?? []).map(empleado => ({
    id: empleado.id,
    nombre: [empleado.nombres, empleado.apellido_paterno, empleado.apellido_materno].map(limpiarNombre).filter(Boolean).join(' '),
    cargo: limpiarNombre(empleado.puesto),
  })).filter(firmante => firmante.nombre && firmante.cargo)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX') || a.cargo.localeCompare(b.cargo, 'es-MX'));
}
