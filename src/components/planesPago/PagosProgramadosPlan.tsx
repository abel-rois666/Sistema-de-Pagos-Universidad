import { useEffect, useId, useRef } from 'react';
import { Plus } from 'lucide-react';
import type { PaymentPlan } from '../../types';
import SelectorBusqueda from '../ui/SelectorBusqueda';

// El guardado de planes escribe hasta la posición 15. Las posiciones históricas siguen visibles.
export const MAX_PAGOS_EDITABLES = 15;
const POSICIONES = Array.from({ length: 18 }, (_, indice) => indice + 1);

export function fechaParaCampo(fecha?: string) {
  if (!fecha) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha;
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(fecha)) return '';
  const [dia, mes, anio] = fecha.split('/');
  return `${anio}-${mes}-${dia}`;
}

export function ultimaPosicionOcupada(plan: Partial<PaymentPlan>) {
  return POSICIONES.reduce((ultima, numero) => {
    const importe = plan[`cantidad_${numero}` as keyof PaymentPlan];
    return plan[`concepto_${numero}` as keyof PaymentPlan] || plan[`fecha_${numero}` as keyof PaymentPlan] || importe
      ? numero : ultima;
  }, 0);
}

export function totalPagosProgramados(plan: Partial<PaymentPlan>) {
  return POSICIONES.reduce((total, numero) => {
    const concepto = plan[`concepto_${numero}` as keyof PaymentPlan];
    const importe = Number(plan[`cantidad_${numero}` as keyof PaymentPlan]);
    return typeof concepto === 'string' && concepto.trim() && Number.isFinite(importe) ? total + importe : total;
  }, 0);
}

interface Props {
  plan: Partial<PaymentPlan>;
  conceptos: string[];
  filas: number;
  onCambio: (cambio: Partial<PaymentPlan>) => void;
  onAgregar: () => void;
}

export default function PagosProgramadosPlan({ plan, conceptos, filas, onCambio, onAgregar }: Props) {
  const id = useId();
  const enfocarFila = useRef(false);
  const ultimaOcupada = ultimaPosicionOcupada(plan);
  const opciones = [{ value: '', label: 'Sin concepto' }, ...conceptos.map(concepto => ({ value: concepto, label: concepto }))];
  useEffect(() => {
    if (!enfocarFila.current) return;
    enfocarFila.current = false;
    document.getElementById(`${id}-${filas}-concepto`)?.focus();
  }, [filas, id]);

  return <section aria-labelledby={id} className="plan-pago-seccion">
    <div className="ui-cabecera-seccion items-center">
      <h3 id={id} className="ui-seccion">Pagos programados</h3>
      {filas < MAX_PAGOS_EDITABLES && <button type="button" className="ui-boton ui-boton-secundario" onClick={() => {
        enfocarFila.current = true;
        onAgregar();
      }}>
        <Plus size={16} aria-hidden="true" /> Añadir pago
      </button>}
    </div>
    {filas === 0 && <p className="ui-texto-secundario text-sm">Puedes programar los pagos ahora o después de crear el plan.</p>}
    {ultimaOcupada > MAX_PAGOS_EDITABLES && <p className="ui-texto-secundario text-sm">
      Los pagos 16 en adelante se muestran para consulta.
    </p>}
    <div className="grid gap-2">
      {POSICIONES.slice(0, Math.max(filas, ultimaOcupada)).map(numero => {
        const concepto = (plan[`concepto_${numero}` as keyof PaymentPlan] as string) || '';
        const fecha = plan[`fecha_${numero}` as keyof PaymentPlan] as string | undefined;
        const importe = plan[`cantidad_${numero}` as keyof PaymentPlan] as number | undefined;
        const historico = numero > MAX_PAGOS_EDITABLES;
        const idPago = `${id}-${numero}`;

        return <div key={numero} role="group" aria-labelledby={`${idPago}-titulo`} className="plan-pago-fila plan-pago-fila-programada">
          <p id={`${idPago}-titulo`} className="plan-pago-numero"><span className="sr-only">Pago </span>{numero}</p>
          <div className="plan-pago-concepto plan-pago-campo">
            <label htmlFor={`${idPago}-concepto`}>Concepto</label>
            <SelectorBusqueda id={`${idPago}-concepto`} value={concepto} etiqueta={`Concepto del pago ${numero}`}
              opciones={concepto && !conceptos.includes(concepto) ? [...opciones, { value: concepto, label: concepto }] : opciones}
              disabled={historico} onChange={valor => onCambio({ [`concepto_${numero}`]: valor })} />
          </div>
          <div className="plan-pago-fecha plan-pago-campo">
            <label htmlFor={`${idPago}-fecha`}>Fecha límite</label>
            <input id={`${idPago}-fecha`} aria-label={`Fecha límite del pago ${numero}`} type="date" className="ui-campo w-full"
              value={fechaParaCampo(fecha)} readOnly={historico}
              onChange={e => onCambio({ [`fecha_${numero}`]: e.target.value || undefined })} />
          </div>
          <div className="plan-pago-campo">
            <label htmlFor={`${idPago}-importe`}>Importe ($)</label>
            <input id={`${idPago}-importe`} aria-label={`Importe del pago ${numero}`} type="number" inputMode="decimal"
              step="0.01" className="ui-campo w-full text-right tabular-nums" value={importe ?? ''} readOnly={historico}
              onChange={e => onCambio({ [`cantidad_${numero}`]: e.target.value === '' ? undefined : e.target.valueAsNumber })} />
          </div>
        </div>;
      })}
    </div>
  </section>;
}
