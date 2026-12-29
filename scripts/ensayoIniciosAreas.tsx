// Solo respuestas ficticias. No inicia sesiones ni escribe en Supabase.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Navigate,Routes,Route,useNavigate,useLocation} from 'react-router-dom';
import '../src/index.css';
import {ROL_COORDINACION_ACADEMICA} from '../src/app/capacidades';
import {rutaInicialUsuario,usaInicioFinanciero} from '../src/app/inicioUsuario';
import escudo from '../src/titulacion/documentos/assets/escudo-cuom.jpg';
const qs=new URLSearchParams(location.search),rol=qs.get('rol')||'COORDINADOR RECURSOS HUMANOS';document.documentElement.classList.toggle('dark',qs.has('oscuro'));
const datosCalendario: Record<string, unknown[]> = {
 configuracion_app: [{id:'app_title',valor:'CUOM Gestión'},{id:'app_logo',valor:escudo}],
 calendarios_academicos: [{id:'cal-ficticio',ciclo_id:'c27',nombre:'Calendario de ensayo',tipo_periodo:'CUATRIMESTRAL',modalidad:'ESCOLARIZADA',fecha_inicio:'2027-01-11',fecha_fin:'2027-01-29',turnos:['MATUTINO'],calendarios_planes:[{plan_id:'estudio-ficticio'}]}],
 calendario_eventos: [{id:'evento-ficticio',calendario_id:'cal-ficticio',nombre:'Actividad de ensayo',tipo:'OTRO',fecha_inicio:'2027-01-15',fecha_fin:'2027-01-15',color:'#2563eb',suspende_clases:false}],
 planes_estudio: [{id:'estudio-ficticio',nombre:'Plan de ensayo',clave_legado:'FICTICIO',tipo_periodo:'CUATRIMESTRAL',modalidad:'ESCOLARIZADA',carreras:{nombre:'Programa de ensayo'}}],
};
window.fetch=async entrada=>{
 const url=new URL(entrada instanceof Request?entrada.url:String(entrada),location.href);
 return new Response(JSON.stringify(datosCalendario[url.pathname.split('/').at(-1)||'']||[]),{status:200,headers:{'content-type':'application/json'}});
};
const {useAppStore}=await import('../src/store/useAppStore');useAppStore.setState({currentUser:{id:'usuario-ficticio',rol,username:qs.has('extenso')?'Administración con un nombre de usuario extenso':'Ensayo',preferencia_tema:qs.has('oscuro')?'dark':'light'} as any,activeCicloId:'c27',alumnos:[{id:'alumno-ficticio',nombre_completo:'Persona de ensayo',estatus:'ACTIVO'}] as any,plans:[{id:'plan-ficticio',alumno_id:'alumno-ficticio',ciclo_id:'c27',cantidad_1:qs.has('extenso')?386611.5:200,fecha_1:'2025-01-01',estatus_1:'PENDIENTE'}] as any,ciclos:[{id:'c27',nombre:'2027-1',tipo_periodo:'Cuatrimestral'},{id:'c26',nombre:'2026-2',tipo_periodo:'Semestral'}] as any});
const {getAppConfig}=await import('../src/lib/supabase');
useAppStore.setState({appConfig:await getAppConfig()});
const {default:AppLayout}=await import('../src/components/AppLayout');
const {default:InicioArea}=await import('../src/app/InicioArea');
const {default:Dashboard}=await import('../src/components/Dashboard');
const {ReportesControlEscolar}=await import('../src/components/reportes/ReportesControlEscolar');
const {default:RecursosHumanosConfig}=await import('../src/components/RecursosHumanosConfig');
const {default:AccesoRuta}=await import('../src/app/AccesoRuta');
const {default:AlumnosConfig}=await import('../src/components/AlumnosConfig');
const {default:CalendarioAcademico}=await import('../src/components/calendario/CalendarioAcademico');
function App(){
 const nav=useNavigate(),loc=useLocation();
 return <AppLayout><AccesoRuta><Routes>
  <Route path="/" element={rol==='ADMINISTRADOR'||usaInicioFinanciero(rol)?<Dashboard/>:<InicioArea/>}/>
  <Route path="/dashboard" element={<InicioArea/>}/>
  <Route path="/rh" element={<InicioArea area="rh"/>}/>
  <Route path="/control-escolar" element={rol===ROL_COORDINACION_ACADEMICA?<Navigate to={rutaInicialUsuario(rol)} replace/>:<InicioArea area="escolar"/>}/>
  <Route path="/control-academico" element={<InicioArea area="academico"/>}/>
  <Route path="/alumnos" element={<AlumnosConfig onBack={()=>nav('/dashboard')} onViewFicha={alumnoId=>nav('/ficha-alumno',{state:{alumnoId}})}/>}/>
  <Route path="/calendarios" element={<CalendarioAcademico/>}/>
  <Route path="/ficha-alumno" element={<h1>Ficha de ensayo: {loc.state?.alumnoId}</h1>}/>
  <Route path="/reportes-escolares" element={<ReportesControlEscolar/>}/>
  <Route path="/rh/personal" element={<RecursosHumanosConfig seccion="directorio" onSeccionChange={s=>nav(`/rh/${s==='directorio'?'personal':s}`)} onBack={()=>nav('/rh')} onNavigateToEvaluacion={()=>nav('/rh/evaluacion')}/>}/>
  <Route path="/rh/resultados" element={<RecursosHumanosConfig seccion="resultados" onSeccionChange={s=>nav(`/rh/${s==='directorio'?'personal':s}`)} onBack={()=>nav('/rh')} onNavigateToEvaluacion={()=>nav('/rh/evaluacion')}/>}/>
  <Route path="/rh/planes" element={<RecursosHumanosConfig seccion="planes" onSeccionChange={s=>nav(`/rh/${s==='directorio'?'personal':s}`)} onBack={()=>nav('/rh')} onNavigateToEvaluacion={()=>nav('/rh/evaluacion')}/>}/>
  <Route path="*" element={<h1>Pantalla ficticia: {loc.pathname}</h1>}/>
 </Routes></AccesoRuta></AppLayout>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[qs.get('ruta')||rutaInicialUsuario(rol)]}><App/></MemoryRouter>);
