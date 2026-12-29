import { puedeAccederRuta, ROL_COORDINACION_ACADEMICA } from './capacidades';
import { tareasAreas,type TareaArea } from './navegacion';
export { tareasAreas };
export const AREAS_INICIO = [
 {id:'escolar',titulo:'Control Escolar',descripcion:'Alumnos, inscripciones, documentos y reportes.'},
 {id:'academico',titulo:'Control Académico',descripcion:'Docentes, asignaturas y horarios.'},
 {id:'finanzas',titulo:'Control Financiero',descripcion:'Planes de pago, recibos y consultas.'},
 {id:'rh',titulo:'Recursos Humanos',descripcion:'Personal, expedientes y NOM-035.'},
 {id:'comunidad',titulo:'Comunidad Universitaria',descripcion:'Cumpleaños, felicitaciones y diseños anuales.'},
 {id:'configuracion',titulo:'Configuración',descripcion:'Catálogos, plantillas, ciclos y cuentas.'},
] as const;
export function areaPreferidaInicio(rol?: string): TareaArea['area'] {
 if (rol === ROL_COORDINACION_ACADEMICA || rol === 'DOCENTE') return 'academico';
 if (rol === 'STAFF COMUNICACION') return 'comunidad';
 if (rol === 'COORDINADOR RECURSOS HUMANOS') return 'rh';
 if (rol === 'CAJERO' || rol === 'COORDINADOR FINANCIERO') return 'finanzas';
 return 'escolar';
}
const prioridadAcademica = new Map(['/alumnos','/horarios','/calendarios','/planes-estudio'].map((ruta, indice) => [ruta, indice]));
const accesosCompartidosAdmin: Partial<Record<TareaArea['area'], readonly string[]>> = {
  escolar: ['/calificaciones', '/reportes-academicos', '/pagos-adeudos-alumnos'],
  academico: ['/grupos', '/planes-estudio', '/calendarios'],
};
export function tareasInicio(rol:string|undefined,area?:TareaArea['area'],busqueda=''){
 const normalizar=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
 const palabras=normalizar(busqueda).trim().split(/\s+/).filter(Boolean);
 const tareas = tareasAreas.filter(t=>t.roles.includes(rol||'')&&puedeAccederRuta(rol,t.ruta));
 const visibles = rol === ROL_COORDINACION_ACADEMICA
   ? tareas.map(t=>t.area==='escolar'?{...t,area:'academico' as const}:t)
     .sort((a,b)=>(prioridadAcademica.get(a.ruta)??prioridadAcademica.size)-(prioridadAcademica.get(b.ruta)??prioridadAcademica.size))
   : rol === 'COORDINADOR CONTROL ESCOLAR'
     ? tareas.map(t=>t.area==='academico'||t.area==='finanzas'?{...t,area:'escolar' as const}:t)
     : tareas;
 const compartidas = rol==='ADMINISTRADOR' && area ? accesosCompartidosAdmin[area] : undefined;
 return visibles.filter(t=>(!area||t.area===area||compartidas?.includes(t.ruta))&&palabras.every(p=>normalizar(`${t.titulo} ${t.descripcion} ${AREAS_INICIO.find(a=>a.id===(area||t.area))?.titulo||''}`).includes(p)));
}
