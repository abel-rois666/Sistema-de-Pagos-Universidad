import { puedeAccederRuta, ROL_COORDINACION_ACADEMICA } from './capacidades';
import { tareasAreas,type TareaArea } from './navegacion';
export { tareasAreas };
export const AREAS_INICIO = [
 {id:'escolar',titulo:'Control Escolar',descripcion:'Alumnos, inscripciones, documentos y reportes.'},
 {id:'academico',titulo:'Control Académico',descripcion:'Docentes, asignaturas y horarios.'},
 {id:'finanzas',titulo:'Control Financiero',descripcion:'Planes de pago, recibos y consultas.'},
 {id:'rh',titulo:'Recursos Humanos',descripcion:'Personal, expedientes y NOM-035.'},
] as const;
export function areaPreferidaInicio(rol?:string):TareaArea['area']{return rol==='DOCENTE'?'academico':rol==='COORDINADOR RECURSOS HUMANOS'?'rh':rol==='CAJERO'||rol==='COORDINADOR FINANCIERO'?'finanzas':'escolar';}
const prioridadAcademica = new Map(['/alumnos','/horarios','/calendarios','/planes-estudio'].map((ruta, indice) => [ruta, indice]));
/** Solo tareas operativas. Las herramientas de corrección conservan su acceso en el menú. */
export function tareasInicio(rol:string|undefined,area?:TareaArea['area'],busqueda=''){
 const normalizar=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
 const palabras=normalizar(busqueda).trim().split(/\s+/).filter(Boolean);
 const tareas = tareasAreas.filter(t=>t.ruta!=='/herramientas-escolares'&&t.roles.includes(rol||'')&&puedeAccederRuta(rol,t.ruta));
 const visibles = rol === ROL_COORDINACION_ACADEMICA
   ? tareas.map(t=>t.area==='academico'?{...t,area:'escolar' as const}:t)
     .sort((a,b)=>(prioridadAcademica.get(a.ruta)??prioridadAcademica.size)-(prioridadAcademica.get(b.ruta)??prioridadAcademica.size))
   : tareas;
 return visibles.filter(t=>(!area||t.area===area)&&palabras.every(p=>normalizar(`${t.titulo} ${t.descripcion} ${AREAS_INICIO.find(a=>a.id===t.area)?.titulo||''}`).includes(p)));
}
