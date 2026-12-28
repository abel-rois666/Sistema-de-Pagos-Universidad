import { puedeCobrar } from './capacidades';

const titulos: Record<string, string> = {
  '/herramientas-escolares': 'Herramientas administrativas',
  '/dashboard': 'Inicio', '/control-escolar': 'Control Escolar', '/control-academico': 'Control Académico',
  '/alumnos': 'Gestión de alumnos', '/inscripciones': 'Inscripciones por ciclo',
  '/estadistica-911': 'Estadística 911', '/comunicados': 'Comunicados',
  '/planes-estudio': 'Planes de estudio', '/grupos': 'Grupos', '/docentes': 'Docentes', '/reportes-academicos': 'Reportes académicos',
  '/calificaciones': 'Calificaciones', '/horarios': 'Horarios', '/calendarios': 'Calendarios académicos',
  '/plan-pagos': 'Planes de pago', '/ficha-alumno': 'Ficha del alumno', '/control-ingresos': 'Control de ingresos',
  '/pagos-adeudos-alumnos': 'Pagos y adeudos por alumno',
  '/estadisticas': 'Estadísticas financieras', '/deudores': 'Deudores', '/cobertura-planes-pago': 'Cobertura de planes de pago',
  '/reportes-escolares': 'Reportes escolares', '/reporte-egresados': 'Reporte de egresados',
  '/certificacion': 'Exportar certificados', '/titulacion': 'Exportar títulos',
  '/rh': 'Recursos Humanos', '/rh/evaluacion': 'Evaluación NOM-035',
  '/rh/personal': 'Personal administrativo', '/rh/resultados': 'Resultados NOM-035', '/rh/planes': 'Planes de acción NOM-035',
  '/comunidad': 'Comunidad Universitaria', '/cumpleanios': 'Cumpleaños y felicitaciones',
  '/catalogos': 'Catálogos', '/plantillas': 'Plantillas y documentos', '/ciclos': 'Ciclos escolares',
  '/configuracion-app': 'Configuración general', '/usuarios': 'Usuarios', '/aprobacion-prospectos': 'Aprobación de prospectos',
};
const titulosReportes: Record<string, string> = {
  general: 'Listado general de alumnos',
  egresados: 'Reporte de egresados',
  boletas: 'Generador de boletas',
  'documentos-academicos': 'Documentos académicos',
  'documentos-titulacion': 'Documentos de titulación',
};

export function tituloRuta(ruta: string, rol?: string | null): string {
  const [path, consulta] = ruta.split('?');
  if (path === '/reportes-escolares') {
    const vista = new URLSearchParams(consulta).get('vista') || '';
    return Object.hasOwn(titulosReportes, vista) ? titulosReportes[vista] : titulos[path];
  }
  if (path === '/') return puedeCobrar(rol) ? 'Control Financiero' : 'Inicio';
  const clave = Object.keys(titulos).sort((a,b)=>b.length-a.length).find(p=>path===p || path.startsWith(p+'/'));
  return clave ? titulos[clave] : 'Gestión Universitaria';
}
