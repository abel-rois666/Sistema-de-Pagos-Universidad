import { Check } from 'lucide-react';

export default function PasosAsistente({ paso, etapas }: {
  paso: number;
  etapas: readonly string[];
}) {
  return <ol className="ui-pasos" aria-label="Pasos del asistente">
    {etapas.map((etapa, indice) => {
      const numero = indice + 1;
      const completado = numero < paso;
      return <li key={etapa} aria-current={numero === paso ? 'step' : undefined}
        data-completado={completado || undefined}>
        <span className="ui-paso-numero" aria-hidden="true">
          {completado ? <Check size={15} /> : numero}
        </span>
        <span><span className="sr-only">{`Paso ${numero} de ${etapas.length}. `}</span>{etapa}
          {completado && <span className="sr-only"> · Completado</span>}
        </span>
      </li>;
    })}
  </ol>;
}
