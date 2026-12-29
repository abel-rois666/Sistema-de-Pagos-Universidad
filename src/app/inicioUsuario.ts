import { normalizarRuta, puedeAccederRuta, ROL_COORDINACION_ACADEMICA } from './capacidades';
import { leerRevisionDocumento } from '../titulacion/documentos/navegacion';

/** Pantalla inicial según el perfil. */
export function rutaInicialUsuario(rol:string){
 if(rol==='DOCENTE')return '/calificaciones';
 if(rol==='STAFF COMUNICACION')return '/cumpleanios';
 if(rol==='COORDINADOR FINANCIERO'||rol==='CAJERO')return '/';
 if(rol==='COORDINADOR RECURSOS HUMANOS')return '/rh';
 if(rol==='COORDINADOR CONTROL ESCOLAR')return '/control-escolar';
 if(rol===ROL_COORDINACION_ACADEMICA)return '/control-academico';
 return '/dashboard';
}
/** Devuelve null cuando la sesión puede conservar la URL completa. */
export function destinoAlRestaurarSesion(rol: string, pathname: string, search: string): string | null {
  const ruta = normalizarRuta(pathname);
  const inicio = rutaInicialUsuario(rol);
  if (rol === 'DOCENTE' && ruta !== '/calificaciones') return inicio;
  if (rol === 'STAFF COMUNICACION' && ruta !== '/cumpleanios' && ruta !== '/comunidad') return inicio;
  if (ruta === '/' && !search) return inicio === pathname ? null : inicio;
  if (!puedeAccederRuta(rol, pathname)) return inicio;
  if (ruta === '/ficha-alumno' && rol !== 'ADMINISTRADOR' && leerRevisionDocumento(search)) return inicio;
  return null;
}

export const usaInicioFinanciero=(rol?:string)=>rol==='COORDINADOR FINANCIERO'||rol==='CAJERO';
