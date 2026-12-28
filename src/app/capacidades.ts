/** Capacidades de interfaz; Supabase vuelve a autorizar cada operación. */
import { ROLES911 } from '../estadistica911/types';

export const ROL_COORDINACION_ACADEMICA = 'COORDINADOR ACADEMICO';
export const ROL_STAFF_COMUNICACION = 'STAFF COMUNICACION';
export const ROLES_ESCOLARES = ['ADMINISTRADOR', 'COORDINADOR CONTROL ESCOLAR'] as const;
export const ROLES_CONSULTA_ESCOLAR = [...ROLES_ESCOLARES, ROL_COORDINACION_ACADEMICA] as const;
export const ROLES_ACADEMICOS = ['ADMINISTRADOR', ROL_COORDINACION_ACADEMICA] as const;
export const ROLES_REPORTES_ACADEMICOS = ['ADMINISTRADOR', 'COORDINADOR ACADEMICO', 'COORDINADOR CONTROL ESCOLAR'] as const;
export const ROLES_REPORTE_PAGOS = ['ADMINISTRADOR','COORDINADOR FINANCIERO','COORDINADOR CONTROL ESCOLAR'] as const;
export const ROLES_COBRO = ['ADMINISTRADOR', 'COORDINADOR FINANCIERO', 'CAJERO'] as const;
export const ROLES_CUMPLEANIOS = [
  'ADMINISTRADOR',
  'COORDINADOR RECURSOS HUMANOS',
  'COORDINADOR CONTROL ESCOLAR',
  'COORDINADOR ACADEMICO',
  ROL_STAFF_COMUNICACION,
] as const;
const personal = ['ADMINISTRADOR','CAJERO','COORDINADOR FINANCIERO','COORDINADOR CONTROL ESCOLAR','COORDINADOR ACADEMICO','COORDINADOR RECURSOS HUMANOS'];
const rutas: Record<string, readonly string[]> = {
  '/herramientas-escolares': ['ADMINISTRADOR'],
  '/alumnos': ROLES_CONSULTA_ESCOLAR, '/inscripciones': ROLES_ESCOLARES, '/comunicados': ROLES_ESCOLARES,
  '/control-escolar': ROLES_CONSULTA_ESCOLAR, '/certificacion': ROLES_ESCOLARES, '/titulacion': ROLES_ESCOLARES,
  '/reportes-escolares': ROLES_ESCOLARES, '/reporte-egresados': ROLES_ESCOLARES, '/aprobacion-prospectos': ROLES_ESCOLARES,
  '/grupos': ROLES_CONSULTA_ESCOLAR,
  '/planes-estudio': ROLES_CONSULTA_ESCOLAR,
  '/calificaciones': [...ROLES_CONSULTA_ESCOLAR,'DOCENTE'],
  '/docentes': ROLES_ACADEMICOS, '/control-academico': ROLES_ACADEMICOS, '/horarios': ROLES_ACADEMICOS,
  '/reportes-academicos': ROLES_REPORTES_ACADEMICOS,
  '/calendarios': ROLES_CONSULTA_ESCOLAR, '/plan-pagos': personal, '/ficha-alumno': personal, '/control-ingresos': personal,
  '/estadisticas': ROLES_COBRO, '/deudores': ROLES_COBRO,
  '/pagos-adeudos-alumnos': ROLES_REPORTE_PAGOS,
  '/cobertura-planes-pago': ['ADMINISTRADOR','COORDINADOR FINANCIERO'],
  '/estadistica-911': ROLES911,
  '/rh': ['ADMINISTRADOR','COORDINADOR RECURSOS HUMANOS'],
  '/comunidad': ROLES_CUMPLEANIOS,
  '/cumpleanios': ROLES_CUMPLEANIOS,
  '/ciclos': ['ADMINISTRADOR'], '/catalogos': ['ADMINISTRADOR'], '/plantillas': ['ADMINISTRADOR'],
  '/usuarios': ['ADMINISTRADOR'], '/configuracion-app': ['ADMINISTRADOR'],
};

export function puedeCobrar(rol?: string | null): boolean { return ROLES_COBRO.includes(rol as typeof ROLES_COBRO[number]); }
export function normalizarRuta(ruta: string): string {
  const pathname = ruta.split('?')[0];
  let decodificada = pathname;
  try {
    decodificada = pathname.split('/').map(segmento => decodeURIComponent(segmento).replace(/\//g, '%2F')).join('/');
  } catch {
    // El router conserva la ruta original si contiene escapes inválidos.
  }
  return decodificada.replace(/\/+$/, '').toLowerCase() || '/';
}

export function puedeAccederRuta(rol: string | null | undefined, ruta: string): boolean {
  const path = normalizarRuta(ruta);
  if (rol === ROL_STAFF_COMUNICACION) {
    return path === '/cumpleanios' || path.startsWith('/cumpleanios/')
      || path === '/comunidad' || path.startsWith('/comunidad/');
  }
  if (path === '#' || path === '/dashboard' || path === '/') return Boolean(rol);
  const clave = Object.keys(rutas).sort((a,b)=>b.length-a.length).find(p => path === p || path.startsWith(p+'/'));
  // Una ruta desconocida muestra el 404, no un módulo de otro rol.
  return Boolean(rol) && (!clave || rutas[clave].includes(rol!));
}
