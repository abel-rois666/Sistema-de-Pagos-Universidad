import { CampoConAyuda } from '../ui/AyudaContextual';
import { AYUDAS_INSCRIPCIONES as ayuda } from '../../inscripciones/ayudas';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Lock, LockOpen, X } from 'lucide-react';
import DatoInformativo from '../ui/DatoInformativo';
import ProponerFechaInscripcion from './ProponerFechaInscripcion';
import CampoSugeridoInscripcion from './CampoSugeridoInscripcion';
import ModalConfirmacion from '../ui/ModalConfirmacion';
import type { CandidatoInscripcion, CapturaInscripcion } from '../../inscripciones/types';
import { capturaInicial, estadoBloqueoPrimerIngreso, normalizarOrigenInscripcion, sincronizarPrimerIngreso, validarCapturaInscripcion } from '../../inscripciones/dominio';
import { normalizarReferenciaHistorial } from '../../inscripciones/historial';
import type { CicloEscolar } from '../../types';
import SelectorCicloModulo from '../ui/SelectorCicloModulo';

type DatosComunes=Omit<CapturaInscripcion,'estado'|'tipo_ingreso'>&{estado:CapturaInscripcion['estado']|'';tipo_ingreso:CapturaInscripcion['tipo_ingreso']|''};
type FilaPreparada={candidato:CandidatoInscripcion;captura:CapturaInscripcion};
export default function EditorInscripcion({filas,ciclo,cicloId,ciclos=[],capturasIniciales,soloPreparacion=false,permitirFechaPropuesta=false,ingresoUnicoActivo=false,onClose,onGuardar,onPreparar}:{filas:CandidatoInscripcion[];ciclo:string;cicloId?:string;ciclos?:CicloEscolar[];capturasIniciales?:Record<string,CapturaInscripcion>;soloPreparacion?:boolean;permitirFechaPropuesta?:boolean;ingresoUnicoActivo?:boolean;onClose:()=>void;onGuardar:(v:FilaPreparada[])=>Promise<void>;onPreparar?:(v:FilaPreparada[])=>Promise<void>}) {
  const lote=filas.length>1;
  const ingresoFicha=lote?undefined:filas[0].ingreso_programa;
  const fechaPrevia=lote?'':(ingresoFicha?.fecha||filas[0].inscripcion?.fecha_primer_ingreso||'');
  const tieneIngresoPrevio=Boolean(fechaPrevia);
  const acreditadoEnFicha=Boolean(ingresoFicha?.revision&&ingresoFicha?.fecha);
  const [fechasAplicadas,setFechasAplicadas]=useState<Record<string,Pick<CapturaInscripcion,'desde'|'fecha_primer_ingreso'|'ciclo_origen_id'|'referencia'>>>({});
  const [datos,setDatos]=useState<DatosComunes>(()=>{
    if(lote)return {estado:'',tipo_ingreso:'',desde:'',hasta:'',grado_personal:'',fecha_primer_ingreso:'',evidencia:'',motivo:'',admitir_historico:false};
    const inicial=capturasIniciales?.[filas[0].alumno_programa_id]||capturaInicial(filas[0]);
    return sincronizarPrimerIngreso(inicial,false,Boolean(ingresoFicha?.fecha||filas[0].inscripcion?.fecha_primer_ingreso));
  });
  const [primerIngresoDesbloqueado,setPrimerIngresoDesbloqueado]=useState(false);
  const [fechaPropuestaIngreso,setFechaPropuestaIngreso]=useState('');
  const [dirty,setDirty]=useState(Boolean(capturasIniciales)),[busy,setBusy]=useState(false),[confirmar,setConfirmar]=useState(false),[salir,setSalir]=useState(false);
  const [accion,setAccion]=useState<'CONFIRMAR'|'PREPARAR'>('CONFIRMAR'),[revisionManual,setRevisionManual]=useState(false);
  const destino=ciclos.find(c=>c.id===cicloId);
  const origenes=ciclos.filter(c=>c.id!==cicloId&&c.fecha_inicio&&destino?.fecha_inicio&&c.fecha_inicio<destino.fecha_inicio&&c.tipo_periodo?.trim().toUpperCase()===destino.tipo_periodo?.trim().toUpperCase());
  const {
    fechaProtegida,
    tieneFechaProtegida,
    sincronizadoConCiclo,
    bloqueado: primerIngresoBloqueado,
    mostrarBoton: mostrarBotonBloqueo,
  }=estadoBloqueoPrimerIngreso({
    lote,
    tipoIngreso: datos.tipo_ingreso,
    fechaPrevia,
    fechaPropuesta: fechaPropuestaIngreso,
    desbloqueado: primerIngresoDesbloqueado,
  });
  const cambioIngresoAcreditado=!lote&&acreditadoEnFicha&&primerIngresoDesbloqueado&&datos.fecha_primer_ingreso!==ingresoFicha?.fecha;
  const actualizar=(v:Partial<DatosComunes>)=>{
    setDirty(true);
    setDatos(d=>{
      const siguiente={...d,...v};
      if(lote)return siguiente;
      const sync=sincronizarPrimerIngreso(siguiente as CapturaInscripcion,primerIngresoDesbloqueado,tieneFechaProtegida);
      return {...siguiente,fecha_primer_ingreso:sync.fecha_primer_ingreso};
    });
  };
  const alternarBloqueoPrimerIngreso=()=>{
    setDirty(true);
    if(primerIngresoDesbloqueado){
      setPrimerIngresoDesbloqueado(false);
      setDatos(d=>{
        if(tieneFechaProtegida)return {...d,fecha_primer_ingreso:fechaProtegida};
        const sync=sincronizarPrimerIngreso(d as CapturaInscripcion,false,false);
        return {...d,fecha_primer_ingreso:sync.fecha_primer_ingreso};
      });
    }else{
      setPrimerIngresoDesbloqueado(true);
    }
  };
  const preparadas=useMemo(()=>filas.map(c=>{
    const base={...(capturasIniciales?.[c.alumno_programa_id]||capturaInicial(c)),...fechasAplicadas[c.alumno_programa_id]};
    let captura:CapturaInscripcion=lote?{...base,...Object.fromEntries(Object.entries(datos).filter(([k,v])=>k==='admitir_historico'||v!=='')),estado:datos.estado||base.estado,tipo_ingreso:datos.tipo_ingreso||base.tipo_ingreso}:datos as CapturaInscripcion;
    if(lote&&captura.tipo_ingreso==='PRIMER_INGRESO'&&!captura.fecha_primer_ingreso&&captura.desde){
      captura={...captura,fecha_primer_ingreso:captura.desde};
    }
    const normalizada=normalizarReferenciaHistorial(normalizarOrigenInscripcion(captura));
    if(!lote&&acreditadoEnFicha&&primerIngresoDesbloqueado&&normalizada.fecha_primer_ingreso!==ingresoFicha?.fecha){
      normalizada.actualizar_ingreso_programa=true;
      normalizada.ingreso_revision=ingresoFicha?.revision;
    }
    if(revisionManual)delete normalizada.referencia;
    return {candidato:c,captura:normalizada};
  }),[filas,datos,lote,capturasIniciales,revisionManual,fechasAplicadas,acreditadoEnFicha,primerIngresoDesbloqueado,ingresoFicha]);
  const errores=[
    ...preparadas.flatMap(({candidato,captura})=>validarCapturaInscripcion(candidato,captura,cicloId).map(x=>`${candidato.matricula}: ${x}`)),
    ...(cambioIngresoAcreditado&&!ingresoUnicoActivo?[`${filas[0].matricula}: Para cambiar una fecha ya acreditada en la ficha desde aquí, instala la actualización de ingreso único en Supabase o edítala desde Trayectoria en la ficha.`]:[]),
  ];
  useEffect(()=>{if(!dirty)return;const handler=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[dirty]);
  return <div className="ic-modal" role="dialog" aria-modal="true" aria-labelledby="ic-editor-titulo"><section className="ic-dialog ic-editor-dialog">
    <header><div><small>CONTROL ESCOLAR / {ciclo}</small><h2 id="ic-editor-titulo">{lote?`Preparar ${filas.length} inscripciones`:filas[0].nombre}</h2><p>{lote?'Los campos comunes vacíos conservan los valores de cada fila.':`${filas[0].matricula} · ${filas[0].programa}`}</p></div><button aria-label="Cerrar edición" disabled={busy} onClick={()=>dirty?setSalir(true):onClose()}><X size={20}/></button></header>
    <div className="ic-body">
      {(soloPreparacion||lote)&&<p className="ic-nota">{soloPreparacion?'Preparación guardada: revísala aquí y confírmala desde Preparaciones guardadas.':'Modo lote: los campos vacíos conservan el valor individual de cada alumno.'}</p>}
      {!lote&&filas[0].inscripcion&&<p className="ic-registro-actual">Registro guardado: grado {filas[0].inscripcion.grado_personal} · desde {filas[0].inscripcion.desde} · revisión {filas[0].inscripcion.revision}</p>}
      <DatoInformativo className="ic-destino" etiqueta="Ciclo de inscripción (destino)" ayuda={ayuda.destino}
        valor={<><CalendarDays size={19} aria-hidden="true"/><strong>{ciclo}</strong><span className="ic-contexto-fijo">Seleccionado en la lista</span></>}/>
      <fieldset disabled={busy} className="ic-editor-fieldset" aria-label="Datos de la inscripción">
        <div className="ic-grid ic-editor-grid">
          <CampoConAyuda etiqueta="Estado de esta inscripción" ayuda={ayuda.estado}><select value={datos.estado} onChange={e=>actualizar({estado:e.target.value as DatosComunes['estado']})}>{lote&&<option value="">Conservar por alumno; nuevas: confirmada</option>}<option value="CONFIRMADA">Inscripción confirmada</option><option value="BAJA">Baja desde el día posterior al último inscrito</option><option value="CANCELADA">Anular inscripción registrada por error</option></select></CampoConAyuda>
          <CampoConAyuda etiqueta="Tipo de ingreso" ayuda={ayuda.ingreso}><select value={datos.tipo_ingreso} onChange={e=>actualizar({tipo_ingreso:e.target.value as DatosComunes['tipo_ingreso']})}>{lote&&<option value="">Conservar por alumno; nuevas: pendiente</option>}<option value="PRIMER_INGRESO">Primer ingreso a este programa</option><option value="REINGRESO">Reingreso al mismo programa</option><option value="DESCONOCIDO">Pendiente de acreditar</option></select></CampoConAyuda>
          <CampoConAyuda etiqueta={lote?'Fecha de inscripción en este ciclo':'Fecha de inscripción en este ciclo *'} ayuda={ayuda.desde}><input type="date" value={datos.desde} onChange={e=>actualizar({desde:e.target.value})}/>{preparadas.some(f=>f.captura.referencia?.aplicar_desde)&&<small className="ic-fecha-inferida">{lote?`${preparadas.filter(f=>f.captura.referencia?.aplicar_desde).length} propuestas individuales aplicadas; consulta sus fechas en la revisión antes de guardar.`:"Fecha propuesta revisada: inicio histórico revisado con calificaciones; es aproximada."}</small>}</CampoConAyuda>
          <CampoConAyuda etiqueta={lote?'Grado en el ciclo de destino':'Grado en el ciclo de destino *'} ayuda={ayuda.grado}><input value={datos.grado_personal} onChange={e=>actualizar({grado_personal:e.target.value})}/></CampoConAyuda>
          <CampoSugeridoInscripcion campo="evidencia" valor={datos.evidencia} lote={lote} onChange={evidencia=>actualizar({evidencia})} onInteractuar={()=>setDirty(true)}/>
          <CampoSugeridoInscripcion campo="motivo" valor={datos.motivo} lote={lote} onChange={motivo=>actualizar({motivo})} onInteractuar={()=>setDirty(true)}/>
          <CampoConAyuda etiqueta={datos.estado==='BAJA'?'Último día inscrito *':'Último día inscrito (opcional)'} ayuda={ayuda.hasta}><input type="date" value={datos.hasta} onChange={e=>actualizar({hasta:e.target.value})}/>{datos.estado==='BAJA'&&<small className="ic-req-contextual">Obligatorio para registrar la baja.</small>}</CampoConAyuda>
        </div>
        <section className="ic-bloque-antecedentes" aria-label="Antecedentes del programa">
          <div className="ic-bloque-antecedentes-cabecera">
            <h3>Antecedentes del programa</h3>
            <ProponerFechaInscripcion filas={datos.ciclo_origen_id==='__NINGUNO__'?preparadas.map(f=>({...f,captura:{...f.captura,ciclo_origen_id:'__NINGUNO__'}})):preparadas} destino={destino} habilitado={permitirFechaPropuesta} ocupado={busy||revisionManual} onAplicar={nuevas=>{
              setDirty(true);
              if(lote)setFechasAplicadas(prev=>({...prev,...Object.fromEntries(Object.entries(nuevas).map(([id,v])=>[id,{desde:v.desde,fecha_primer_ingreso:v.fecha_primer_ingreso,ciclo_origen_id:v.ciclo_origen_id,referencia:v.referencia}]))}));
              else {
                const v=nuevas[filas[0].alumno_programa_id];
                if(v){
                  const siguientePropuesta=v.fecha_primer_ingreso||'';
                  if(siguientePropuesta){
                    setFechaPropuestaIngreso(siguientePropuesta);
                    setPrimerIngresoDesbloqueado(false);
                  }
                  setDatos(d=>{
                    const siguiente={...d,desde:v.desde,fecha_primer_ingreso:v.fecha_primer_ingreso,ciclo_origen_id:v.ciclo_origen_id,referencia:v.referencia};
                    const sync=sincronizarPrimerIngreso(siguiente as CapturaInscripcion,siguientePropuesta?false:primerIngresoDesbloqueado,Boolean(fechaPrevia||siguientePropuesta));
                    return {...siguiente,fecha_primer_ingreso:sync.fecha_primer_ingreso};
                  });
                }
              }
            }}/>
          </div>
          <div className="ic-grid ic-editor-grid">
            <CampoConAyuda etiqueta={datos.tipo_ingreso==='PRIMER_INGRESO'&&!(!lote&&filas[0].ingreso_programa?.ciclo_id===cicloId&&['DOCUMENTADA','APROXIMADA'].includes(filas[0].ingreso_programa.calidad))?'Primer ingreso a este programa *':'Primer ingreso a este programa (opcional)'} ayuda={ayuda.primero}>
              <div className={mostrarBotonBloqueo?'ic-campo-bloqueable':undefined}>
                <input type="date" value={datos.fecha_primer_ingreso} disabled={primerIngresoBloqueado} onChange={e=>actualizar({fecha_primer_ingreso:e.target.value})}/>
                {mostrarBotonBloqueo&&<button type="button" className="ic-desbloquear-btn" onClick={alternarBloqueoPrimerIngreso} aria-label={primerIngresoBloqueado?'Desbloquear fecha de primer ingreso':'Bloquear fecha de primer ingreso'}>{primerIngresoBloqueado?<><LockOpen size={14} aria-hidden="true"/>Desbloquear</>:<><Lock size={14} aria-hidden="true"/>Bloquear</>}</button>}
              </div>
              {sincronizadoConCiclo&&<small className="ic-req-contextual">Sincronizado con la fecha de inscripción de este ciclo.</small>}
              {!sincronizadoConCiclo&&primerIngresoBloqueado&&tieneIngresoPrevio&&<small>Fecha ya registrada (bloqueada para evitar cambios accidentales).</small>}
              {!sincronizadoConCiclo&&primerIngresoBloqueado&&!tieneIngresoPrevio&&Boolean(fechaPropuestaIngreso)&&<small>Fecha propuesta desde calificaciones (bloqueada para evitar cambios accidentales).</small>}
              {cambioIngresoAcreditado&&ingresoUnicoActivo&&<small className="ic-req-contextual">Al guardar se actualizará el registro único del programa con bitácora.</small>}
            </CampoConAyuda>
            {datos.tipo_ingreso!=='PRIMER_INGRESO'&&onPreparar&&<div className="ic-origen"><div className="ic-origen-acciones"><SelectorCicloModulo className="ic-origen-selector" ciclos={origenes} cicloId={datos.ciclo_origen_id==='__NINGUNO__'?'':datos.ciclo_origen_id||''} onChange={id=>actualizar({ciclo_origen_id:id})} label="Ciclo anterior de origen" ayuda={ayuda.origen}/><button type="button" onClick={()=>actualizar({ciclo_origen_id:'__NINGUNO__'})}>Sin ciclo de origen</button></div></div>}
          </div>
        </section>
        {filas.some(c=>c.historico)&&<label className="ic-check"><input type="checkbox" checked={datos.admitir_historico} onChange={e=>actualizar({admitir_historico:e.target.checked})}/>Revisé los programas históricos o no cursables y su documentación. Esta captura no cambia su situación institucional actual.</label>}
      </fieldset>
      {preparadas.some(f=>f.captura.referencia)||revisionManual?<label className="ic-check"><input type="checkbox" checked={revisionManual} onChange={e=>{setRevisionManual(e.target.checked);setDirty(true);}}/>Revisar estos valores como captura manual con evidencia, sin atribuirlos a la inferencia.</label>:null}
      {lote&&<><h3>Revisión antes de guardar</h3><p>{filas.filter(c=>c.inscripcion).length} inscripciones existentes se actualizarán; {filas.filter(c=>!c.inscripcion).length} serán nuevas.</p>
      <div className="ic-scroll"><table><thead><tr><th>Alumno / programa</th><th>Ciclo de origen</th><th>Grado</th><th>Vigencia</th><th>Situación / ingreso</th></tr></thead><tbody>{preparadas.map(({candidato:c,captura:v})=><tr key={c.alumno_programa_id}><td>{c.nombre}<small>{c.matricula} · {c.programa}</small>{c.inscripcion&&<small>Actualmente confirmado: grado {c.inscripcion.grado_personal}, desde {c.inscripcion.desde}, revisión {c.inscripcion.revision}. Compara estos datos con la propuesta.</small>}</td><td>{ciclos.find(c=>c.id===v.ciclo_origen_id)?.nombre||'Sin origen'}{v.referencia?.aplicar_origen&&<small>Último ciclo anterior con calificaciones (revisado).</small>}<small>{ciclos.find(c=>c.id===v.ciclo_origen_id)?.tipo_periodo}</small></td><td>{v.grado_personal||'Pendiente'}</td><td>{v.desde||'Pendiente'} / {v.hasta||'sin término'}{v.referencia?.aplicar_desde&&<small>Propuesta revisada: inicio histórico con calificaciones; fecha aproximada.</small>}{v.referencia?.fecha_desde_propuesta&&!v.referencia.aplicar_desde&&<small>Fecha revisada manualmente; propuesta inicial {v.referencia.fecha_desde_propuesta}.</small>}</td><td>{v.estado}<small>{v.tipo_ingreso}</small></td></tr>)}</tbody></table></div></>}
      {errores.length>0&&<div className="ic-aviso" role="status"><strong>Para habilitar el guardado:</strong><ul>{errores.slice(0,10).map((e,n)=><li key={n}>{e}</li>)}</ul>{errores.length>10&&<p>{errores.length-10} requisitos adicionales en las filas seleccionadas.</p>}</div>}
    </div><footer><button disabled={busy} onClick={()=>dirty?setSalir(true):onClose()}>Cancelar</button>{onPreparar&&<button disabled={busy||errores.length>0||filas.length>500} onClick={()=>{setAccion('PREPARAR');setConfirmar(true);}}>Guardar preparación pendiente</button>}{!soloPreparacion&&<button className="ic-primario" disabled={busy||errores.length>0||filas.length>500} onClick={()=>{setAccion('CONFIRMAR');setConfirmar(true);}}>{busy?'Guardando…':'Confirmar inscripción ahora'}</button>}</footer>
    <ModalConfirmacion isOpen={salir} title="Descartar preparación de inscripciones" message="Se descartarán los datos capturados en este formulario. Las inscripciones guardadas se conservan." onCancel={()=>setSalir(false)} onConfirm={onClose}/>
    <ModalConfirmacion isOpen={confirmar} title={accion==='PREPARAR'?'Guardar preparación pendiente':'Confirmar inscripciones del ciclo'} message={accion==='PREPARAR'?`Se guardarán ${filas.length} preparaciones de ${ciclo} con origen, grado y fecha efectiva. Seguirán pendientes: aún no acreditan matrícula ni cambian el grado general. Podrás revisarlas, confirmarlas o cancelarlas después.`:`Se guardarán ${filas.length} inscripciones del ciclo ${ciclo}, incluyendo las modificaciones de fechas y situaciones que aparecen en la revisión. Se conservará una bitácora. Ningún alumno se asignará a un grupo ni se crearán planes de pago. Un conflicto de revisión revierte todo el lote.`} confirmText={accion==='PREPARAR'?'Guardar preparación':'Guardar inscripciones'} onCancel={()=>setConfirmar(false)} onConfirm={async()=>{setConfirmar(false);setBusy(true);try{await (accion==='PREPARAR'?onPreparar!:onGuardar)(preparadas);}finally{setBusy(false);}}}/>
  </section></div>;
}


