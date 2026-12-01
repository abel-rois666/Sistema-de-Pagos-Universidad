import { useId, type ReactNode } from 'react';
import type { PaymentPlan } from '../../types';
import { fechaParaCampo } from './PagosProgramadosPlan';

const tiposPlan = ['Cuatrimestral', 'Semestral', 'Titulación', 'Especialidad Completa', 'Especialidad Cuatrimestral'] as const;

interface Props {
  plan: Partial<PaymentPlan>;
  carreras: string[];
  porcentajesBeca?: string[];
  tiposBeca?: string[];
  observaciones: string[];
  onCambio: (cambio: Partial<PaymentPlan>) => void;
  onTipo: (tipo: PaymentPlan['tipo_plan']) => void;
  editarFecha?: boolean;
  children?: ReactNode;
}

export default function DatosFormularioPlanPago({ plan, carreras, porcentajesBeca, tiposBeca,
  observaciones, onCambio, onTipo, editarFecha, children }: Props) {
  const id = useId();
  const tipo = plan.tipo_plan || 'Cuatrimestral';
  const carrera = plan.licenciatura || '';
  const carreraManual = Boolean(carrera && !carreras.includes(carrera));

  return <section aria-labelledby={id} className="plan-pago-seccion">
    <h3 id={id} className="ui-seccion">Datos del plan</h3>
    <div className="plan-pago-campos">
      {children}
      <div className="plan-pago-campo">
        <label htmlFor={`${id}-tipo`}>Tipo de plan</label>
        <select id={`${id}-tipo`} className="ui-campo w-full" value={tipo}
          onChange={e => onTipo(e.target.value as PaymentPlan['tipo_plan'])}>
          {tiposPlan.map(opcion => <option key={opcion} value={opcion}>{opcion}</option>)}
        </select>
      </div>
      <div className="plan-pago-campo">
        <label htmlFor={`${id}-carrera`}>Programa o licenciatura</label>
        {carreras.length > 0 && <select id={`${id}-carrera`} className="ui-campo w-full" value={carreraManual ? 'OTRA' : carrera}
          onChange={e => onCambio({ licenciatura: e.target.value === 'OTRA' ? ' ' : e.target.value })}>
          <option value="">Selecciona un programa</option>
          {carreras.map(nombre => <option key={nombre} value={nombre}>{nombre}</option>)}
          <option value="OTRA">Escribir nombre</option>
        </select>}
        {(!carreras.length || carreraManual) && <input id={`${id}-${carreras.length ? 'carrera-manual' : 'carrera'}`}
          aria-label={carreras.length ? 'Nombre del programa' : undefined} className="ui-campo w-full" value={carrera === ' ' ? '' : carrera}
          placeholder="Nombre del programa" onChange={e => onCambio({ licenciatura: e.target.value || (carreras.length ? ' ' : '') })} />}
      </div>
      <div className="plan-pago-campo">
        <label htmlFor={`${id}-grado`}>Grado y turno</label>
        <input id={`${id}-grado`} className="ui-campo w-full" value={plan.grado_turno || ''}
          aria-describedby={`${id}-grado-ayuda`} placeholder="Ej. 6TO / MATUTINO"
          onChange={e => onCambio({ grado_turno: e.target.value })} />
        <p id={`${id}-grado-ayuda`} className="ui-texto-secundario text-xs">Si queda vacío, se muestran los datos del alumno.</p>
      </div>
      {editarFecha && <div className="plan-pago-campo">
        <label htmlFor={`${id}-fecha`}>Fecha del plan</label>
        <input id={`${id}-fecha`} type="date" className="ui-campo w-full" value={fechaParaCampo(plan.fecha_plan)}
          onChange={e => onCambio({ fecha_plan: e.target.value })} />
      </div>}
      {tipo !== 'Titulación' && [
        { clave: 'beca_porcentaje', etiqueta: 'Porcentaje de beca', opciones: porcentajesBeca },
        { clave: 'beca_tipo', etiqueta: 'Tipo de beca', opciones: tiposBeca },
      ].map(({ clave, etiqueta, opciones }) => {
        const campo = clave as 'beca_porcentaje' | 'beca_tipo';
        const valor = plan[campo] || '';
        const onChange = (nuevo: string) => onCambio({ [campo]: nuevo });
        const controlId = `${id}-${clave}`;
        return <div key={clave} className="plan-pago-campo">
          <label htmlFor={controlId}>{etiqueta}</label>
          {opciones?.length ? <select id={controlId} className="ui-campo w-full" value={valor} onChange={e => onChange(e.target.value)}>
            {!opciones.includes(valor) && <option value={valor}>{valor || 'Selecciona una opción'}</option>}
            {opciones.map(opcion => <option key={opcion} value={opcion}>{opcion}</option>)}
          </select> : <input id={controlId} className="ui-campo w-full" value={valor} onChange={e => onChange(e.target.value)} />}
        </div>;
      })}
    </div>
    {['Cuatrimestral', 'Semestral'].includes(tipo) && <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">Observaciones del plan</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {observaciones.map(observacion => <label key={observacion} className="flex min-w-0 items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 shrink-0 accent-[var(--ui-accion)]"
            checked={(plan.observaciones || []).includes(observacion)} onChange={e => {
              const seleccion = plan.observaciones || [];
              onCambio({ observaciones: e.target.checked ? [...seleccion, observacion] : seleccion.filter(valor => valor !== observacion) });
            }} />
          <span>{observacion}</span>
        </label>)}
      </div>
    </fieldset>}
  </section>;
}
