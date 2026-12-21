import { lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SeccionRH } from '../hooks/useConsultasRH';
import { useAppStore } from '../store/useAppStore';
import { rutaInicialUsuario } from './inicioUsuario';
const RecursosHumanosConfig=lazy(()=>import('../components/RecursosHumanosConfig'));
/** Mantiene la sección del directorio y el menú lateral sincronizados con la URL. */
export default function RecursosHumanosRuta({seccion}:{seccion:SeccionRH}){
 const navigate=useNavigate();
 const rol=useAppStore(s=>s.currentUser?.rol||'');
 return <RecursosHumanosConfig seccion={seccion} onSeccionChange={s=>navigate(`/rh/${s==='directorio'?'personal':s}`)} onBack={()=>navigate(rutaInicialUsuario(rol))} onNavigateToEvaluacion={()=>navigate('/rh/evaluacion')}/>;
}
