import { formatearCreditos, fuentesResultado, situacionHistorial } from '../../utils/presentacionHistorial';
import { esExtraordinario } from '../../calificaciones/captura';
export const notaHistorial=(valor:unknown)=>valor===null||valor===undefined?'—':Number(valor)===-555?'NP':String(valor);

export default function DetalleMateriaHistorial({item,minimo,especialidad,onConsultarRecursamiento}:{
  item:any;minimo:number;especialidad:boolean;onConsultarRecursamiento?: (origenId: string, cicloId: string) => void;
}) {
  const fuentes=fuentesResultado(item);
  const origen = item.ordinario;
  const extraordinarios = (item.extras || []).filter((r: any) => esExtraordinario(r.tipo_evaluacion) &&
    (!r.inscripcion_origen_id || r.inscripcion_origen_id === origen?.id));
  const puedeConsultarRecursamiento = origen?.id && origen?.ciclo_id && !item.acreditada &&
    (origen.calificacion_final === -555 || extraordinarios.some((r: any) => r.calificacion_final === -555)
      || extraordinarios.filter((r: any) => r.calificacion_final != null && r.calificacion_final >= 0 && r.calificacion_final < minimo).length >= 2);
  return <>
    <p><strong>{situacionHistorial(item,minimo)}</strong> · {formatearCreditos(item.asignatura?.creditos)} créditos. Cada evaluación conserva su propio ciclo.</p>
    {fuentes.length>0&&<p>Resultado mostrado: {fuentes.map(f=>`${f.tipo.replaceAll('_',' ')} (${f.ciclo})`).join(' / ')}.</p>}
    <div className="historial-intentos">{(item.registros||[]).map((r:any,i:number)=><dl key={r.id||i} aria-label={`Intento ${i+1}`}>
      <div><dt>Evaluación</dt><dd>{(r.tipo_evaluacion||'ORDINARIO').replaceAll('_',' ')}</dd></div><div><dt>Ciclo</dt><dd>{r.ciclo?.nombre||r.ciclo_legado||'Sin ciclo'}</dd></div>
      <div><dt>{especialidad?'Evaluación final':'P1 / P2 / P3'}</dt><dd>{especialidad?notaHistorial(r.parcial_1):[r.parcial_1,r.parcial_2,r.parcial_3].map(notaHistorial).join(' / ')}</dd></div>
      <div><dt>Promedio calculado</dt><dd>{notaHistorial(r.promedio_calculado)}</dd></div><div><dt>Final registrada</dt><dd>{notaHistorial(r.calificacion_final)}</dd></div>
    </dl>)}</div>
    {onConsultarRecursamiento && puedeConsultarRecursamiento && (
      <button type="button" className="ui-boton ui-boton-secundario mt-3"
        onClick={() => onConsultarRecursamiento(origen.id, origen.ciclo_id)}>Consultar recursamiento</button>
    )}
  </>;
}
