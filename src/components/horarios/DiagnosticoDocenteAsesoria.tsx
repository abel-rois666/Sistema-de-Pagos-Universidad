import type { diagnosticarElegibilidadHorario } from '../../horarios/diagnosticoAsesoriaHorario';

export default function DiagnosticoDocenteAsesoria({ diagnostico, onAmpliar, puedeLiberar, onLiberar, bloqueado }: {
  diagnostico: ReturnType<typeof diagnosticarElegibilidadHorario>;
  onAmpliar?: () => void;
  puedeLiberar: (item: ReturnType<typeof diagnosticarElegibilidadHorario>[number]) => boolean;
  onLiberar: (id: string) => void;
  bloqueado: boolean;
}) {
  return <section aria-labelledby="diagnostico-docente-asesoria" className="space-y-2 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-suave)] p-4">
    <h4 id="diagnostico-docente-asesoria" className="font-bold">Diagnóstico de elegibilidad docente</h4>
    {onAmpliar && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-3">
      <p className="text-sm ui-texto-secundario">La búsqueda inicial alcanzó su límite. Puedes probar más combinaciones con las mismas restricciones.</p>
      <button type="button" disabled={bloqueado} onClick={onAmpliar} className="ui-boton ui-boton-secundario">
        Probar búsqueda ampliada
      </button>
    </div>}
    {!diagnostico.length ? <p className="text-sm ui-texto-secundario">Sin pendientes de elegibilidad en esta revisión.</p>
      : <details className="text-sm">
        <summary className="cursor-pointer font-semibold">{diagnostico.length} {diagnostico.length === 1 ? 'materia por revisar' : 'materias por revisar'}</summary>
        <p className="mt-2 text-xs ui-texto-secundario">Se revisa cada materia por separado. El motor comprueba si las asignaciones pueden combinarse sin conflictos.</p>
        <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto">
          {diagnostico.map(item => <li key={item.id} className="rounded-lg border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-3">
            <p className="font-semibold">{item.grupo} · {item.materia}</p>
            {item.fijoEnConflicto && <p className="ui-texto-secundario">Docente fijo con conflicto.</p>}
            {item.sinElegibles ? <p className="text-[var(--ui-aviso-texto)]">Sin docentes elegibles. Revisa el plan habilitado, el grupo, la disponibilidad y el cupo semanal.</p>
              : item.requierePreferencia ? <p className="ui-texto-secundario">Solo hay docentes sin preferencia por esta materia.</p>
                : <p className="ui-texto-secundario">{item.alternativas} {item.alternativas === 1 ? 'posible reemplazo' : 'posibles reemplazos'} · {item.preferidas} con preferencia por la materia.</p>}
            {puedeLiberar(item) && <button type="button" disabled={bloqueado} onClick={() => onLiberar(item.id)}
              aria-label={`Probar liberar la asignación de ${item.materia} en ${item.grupo}`}
              className="ui-boton ui-boton-secundario mt-2">Probar liberar esta asignación</button>}
          </li>)}
        </ul>
      </details>}
  </section>;
}
