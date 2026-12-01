import type { Ref } from 'react';
import type { CicloEscolar } from '../../types';
import SelectorCicloModulo from '../ui/SelectorCicloModulo';

interface Props {
  ciclos: readonly CicloEscolar[];
  cicloId: string;
  onChange: (id: string) => void;
  desdePlan: boolean;
  referenciaPlan?: string;
  error?: string;
  disabled?: boolean;
  ref?: Ref<HTMLDivElement>;
}

export default function ContextoCicloRecibo({ ciclos, cicloId, onChange, desdePlan,
  referenciaPlan, error, disabled, ref }: Props) {
  return <div ref={ref} className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/40">
    <SelectorCicloModulo ciclos={ciclos} cicloId={cicloId} label="Ciclo del recibo"
      disabled={disabled || desdePlan} onChange={onChange} className="w-full sm:max-w-sm" />
    {desdePlan ? <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
      {referenciaPlan ? `Ciclo heredado del plan ${referenciaPlan}.` : 'Consultando el ciclo del plan…'}
      {' '}Los conceptos de este cobro se registran en ese ciclo.
    </p> : <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
      Elige el ciclo al que corresponde el cobro. Los conceptos independientes se guardan sin aplicarse a un plan.
    </p>}
    {error && <p role="alert" className="mt-2 text-sm font-semibold text-amber-800 dark:text-amber-300">{error}</p>}
  </div>;
}
