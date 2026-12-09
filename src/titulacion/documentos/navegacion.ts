type SeccionRevision = 'titulacion' | 'datos_generales';
type RutaCatalogo = '/planes-estudio' | '/configuracion-app';
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function rutaRevisionDocumento(alumnoId: string, programaId: string, seccion: SeccionRevision) {
  const parametros = new URLSearchParams({ alumno: alumnoId, programa: programaId, revisarDocumento: seccion });
  return '/ficha-alumno?' + parametros.toString();
}

export function leerRevisionDocumento(busqueda: string) {
  const parametros = new URLSearchParams(busqueda);
  const alumnoId = parametros.get('alumno') || '';
  const programaId = parametros.get('programa') || '';
  const seccion = parametros.get('revisarDocumento');
  if (!UUID.test(alumnoId) || !UUID.test(programaId) || (seccion !== 'titulacion' && seccion !== 'datos_generales')) return null;
  return { alumnoId, programaId, seccion };
}

export function rutaRevisionCatalogo(ruta: RutaCatalogo) {
  return ruta + '?desde=documentos-titulacion';
}

export function esRutaRevisionDocumento(ruta: string, busqueda: string) {
  if (ruta === '/ficha-alumno') return Boolean(leerRevisionDocumento(busqueda));
  return (ruta === '/planes-estudio' || ruta === '/configuracion-app')
    && new URLSearchParams(busqueda).get('desde') === 'documentos-titulacion';
}
