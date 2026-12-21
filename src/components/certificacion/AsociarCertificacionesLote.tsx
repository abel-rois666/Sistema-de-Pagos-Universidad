import SeleccionVisible from '../ui/SeleccionVisible';
import RevisionTitulacionLote from '../titulacion/RevisionTitulacionLote';
import {titulacionLoteService} from '../../services/titulacionLoteService';
import ResumenCertificacionesLote from './ResumenCertificacionesLote';
import {useSearchParams} from 'react-router-dom';
import {prepararDestinoLote} from '../../certificacion/lote';
import ProgramaDestinoLote from './ProgramaDestinoLote';
import {useEffect,useState} from 'react';
import toast from 'react-hot-toast';
import {certificacionLoteService,type CandidatoCertificacion} from '../../services/certificacionLoteService';
import {useAppStore} from '../../store/useAppStore';
import {useProteccionCaptura} from '../../app/ProteccionCaptura';
import ModalConfirmacion from '../ui/ModalConfirmacion';
import ConsultaAlumnoReporte from '../reportes/ConsultaAlumnoReporte';
import './asociarCertificacionesLote.css';
export default function AsociarCertificacionesLote({onBack,tipo='certificacion'}:{onBack:()=>void;tipo?:'certificacion'|'titulacion'}){
 const service=tipo==='titulacion'?titulacionLoteService:certificacionLoteService;
 const [parametros]=useSearchParams(),alumno=parametros.get('alumno')||'';
 const rol=useAppStore(s=>s.currentUser?.rol),permitido=rol==='ADMINISTRADOR';
 const [pagina,setPagina]=useState(0),[busqueda,setBusqueda]=useState(''),[consulta,setConsulta]=useState(''),[revision,setRevision]=useState(0);
 const [datos,setDatos]=useState<{total:number;filas:CandidatoCertificacion[]}>({total:0,filas:[]}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [seleccion,setSeleccion]=useState<Record<string,CandidatoCertificacion>>({}),[motivo,setMotivo]=useState(''),[confirmar,setConfirmar]=useState(false),[saving,setSaving]=useState(false);
 const [vista,setVista]=useState('todos'),[destinos,setDestinos]=useState<Record<string,string>>({});
 const [consultaAlumno,setConsultaAlumno]=useState<string|null>(null),[consultaFicha,setConsultaFicha]=useState<string|null>(null);
 const filas=Object.values<CandidatoCertificacion>(seleccion),captura=filas.length>0||Object.keys(destinos).length>0||Boolean(motivo.trim());const solicitarSalida=useProteccionCaptura(captura,saving);
 useEffect(()=>{if(!permitido)return;const c=new AbortController();setLoading(true);setError('');
  void service.consultar(pagina*25,consulta,c.signal,vista,alumno).then(d=>{if(!c.signal.aborted){setDatos(d);setSeleccion(prev=>Object.fromEntries(Object.entries<CandidatoCertificacion>(prev).filter(([id,f])=>!d.filas.some(n=>n.id===id&&n.huella!==f.huella))));const ultima=Math.max(0,Math.ceil(d.total/25)-1);if(pagina>ultima)setPagina(ultima);}}).catch(e=>{if(!c.signal.aborted)setError(e.message||'No se pudo consultar.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();
 },[pagina,consulta,revision,permitido,vista,alumno,service]);
 const preparar=(f:CandidatoCertificacion)=>prepararDestinoLote(f,destinos[f.id]);
 const visibles=datos.filas.map(preparar);
 const elegibles=visibles.filter(ficha=>ficha.elegible);
 const elegir=(f:CandidatoCertificacion,marcada:boolean)=>setSeleccion(s=>{const n={...s};if(!marcada)delete n[f.id];else if(Object.keys(n).length<50)n[f.id]=f;else toast.error('Máximo 50 fichas por lote.');return n;});
 if(!permitido)return <p>Solo Administración puede revisar y confirmar asociaciones masivas.</p>;
 return <>{consultaAlumno&&tipo==='certificacion'&&<ConsultaAlumnoReporte destino={{alumnoId:consultaAlumno,vista:'certificacion',programaId:'__legado__'}} onCerrar={()=>setConsultaAlumno(null)} onActualizado={()=>setRevision(v=>v+1)}/>}{consultaAlumno&&tipo==='titulacion'&&<RevisionTitulacionLote alumno={consultaAlumno} fichaId={consultaFicha||''} onCerrar={()=>setConsultaAlumno(null)} onActualizado={()=>{const id=consultaFicha;if(id){setSeleccion(s=>{const n={...s};delete n[id];return n;});setDestinos(s=>{const n={...s};delete n[id];return n;});}setConsultaAlumno(null);setRevision(r=>r+1);}}/>}<section className="cert-lote"><header><div><h2>Asociar {tipo==='titulacion'?'titulaciones':'certificaciones'} pendientes</h2><p>Elige el programa y marca cada ficha revisada antes de confirmar el lote. Se conservan documentos, pago, fechas y estados académicos.</p></div><button disabled={saving} onClick={()=>solicitarSalida(onBack)}>Volver a herramientas</button></header>
 <nav aria-label="Tipo de revisión">{[['todos','Todas las pendientes'],['unico','Programa único'],['varios','Varios programas']].map(([id,label])=><button key={id} disabled={saving} aria-pressed={vista===id} onClick={()=>{setVista(id);setPagina(0);}}>{label}</button>)}</nav><form onSubmit={e=>{e.preventDefault();setConsulta(busqueda.trim());setPagina(0);setRevision(v=>v+1);}}><label>Buscar por nombre o matrícula<input aria-keyshortcuts="Control+K Meta+K" value={busqueda} maxLength={100} onChange={e=>setBusqueda(e.target.value)} disabled={saving}/></label><button disabled={loading||saving}>Consultar</button><button type="button" disabled={loading||saving} onClick={()=>setRevision(v=>v+1)}>Actualizar vista previa</button></form>
 <p>Se consideran todos los programas asociados, incluidos los históricos. Elegir una opción no guarda la asociación. Los destinos con otra ficha, incluso archivada, requieren revisión individual.</p>
 {error?<div role="alert"><p>{error}</p><button onClick={()=>setRevision(v=>v+1)}>Reintentar</button></div>:loading?<p role="status">Consultando fichas pendientes…</p>:<><p>{datos.total} fichas pendientes en la búsqueda · {visibles.filter(f=>f.elegible).length} elegibles en esta página.</p><div className="cert-lote-tabla" role="region" aria-label="Fichas pendientes por asociar" tabIndex={0}><table><thead><tr><th scope="col"><SeleccionVisible etiqueta="Marcar como revisadas y seleccionar las disponibles de esta página" disabled={saving}
 visibles={elegibles.map(ficha=>ficha.id)} seleccion={Object.keys(seleccion)} onChange={e=>{
 const marcar=e.target.checked;
 setSeleccion(actual=>{
  const siguiente={...actual};
  for(const ficha of elegibles){
   if(!marcar)delete siguiente[ficha.id];
   else if(Object.keys(siguiente).length<50)siguiente[ficha.id]=ficha;
  }
  return siguiente;
 });
 }}/></th><th scope="col">Alumno</th><th scope="col">Destino de la asociación</th><th scope="col">Pago y trámite</th><th scope="col">Revisión</th></tr></thead><tbody>{visibles.map(f=><tr key={f.id}><td><input type="checkbox" aria-label={`Marcar revisada y seleccionar ${f.nombre}`} disabled={!f.elegible||saving} checked={Boolean(seleccion[f.id])} onChange={e=>elegir(f,e.target.checked)}/></td><td>{f.nombre}<small>{f.matricula||'Sin matrícula'}</small></td><td><ProgramaDestinoLote ficha={f} value={f.programaId||''} disabled={saving} onChange={id=>{setDestinos(d=>({...d,[f.id]:id}));elegir(f,false);}}/></td><td>{f.pago}<small>{f.tramite}</small></td><td>{seleccion[f.id]?'Revisada y seleccionada':f.elegible?'Marca la casilla después de revisar':f.motivo}<small><button disabled={saving} onClick={()=>{setConsultaFicha(f.id);setConsultaAlumno(f.alumnoId);}}>Revisar ficha</button></small></td></tr>)}{!datos.filas.length&&<tr><td colSpan={5}>No hay fichas pendientes para esta búsqueda.</td></tr>}</tbody></table></div><nav aria-label="Paginación de fichas pendientes"><button type="button" disabled={!pagina||saving} onClick={()=>setPagina(p=>p-1)}>Anterior</button><span>Página {pagina+1} de {Math.max(1,Math.ceil(datos.total/25))}</span><button disabled={(pagina+1)*25>=datos.total||saving} onClick={()=>setPagina(p=>p+1)}>Siguiente</button></nav></>}
 <ResumenCertificacionesLote filas={filas} motivo={motivo} saving={saving} bloqueado={loading||Boolean(error)} onQuitar={f=>elegir(f,false)} onLimpiar={()=>{setSeleccion({});setDestinos({});}} onMotivo={setMotivo} onRevisar={()=>setConfirmar(true)}/>

 <ModalConfirmacion isOpen={confirmar} title={`Confirmar asociación de ${tipo==='titulacion'?'titulaciones':'certificaciones'}`}  type="info" wide busy={saving} confirmText="Asociar fichas revisadas" onCancel={()=>setConfirmar(false)} message={<div><p>Se asociarán {filas.length} fichas a estos programas. No se sobrescriben fichas ni se cambian los estados del alumno. Si algún caso cambió, se rechazará todo el lote.</p><ul>{filas.map(f=><li key={f.id}>{f.nombre} · {f.matricula} → {f.programa}</li>)}</ul><p>Respaldo: {motivo}</p></div>} onConfirm={async()=>{setSaving(true);try{const n=await service.asociar(filas,motivo);setSeleccion({});setDestinos({});setMotivo('');setConfirmar(false);setPagina(0);setRevision(v=>v+1);toast.success(`${n} fichas asociadas.`);}finally{setSaving(false);}}}/>
 </section></>;
}
