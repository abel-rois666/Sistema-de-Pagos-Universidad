import { useId, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  cambiarMedioSeleccionado, MEDIO_NO_ESPECIFICO, MEDIOS_CONOCIMIENTO_ESCUELA, type MedioConocimientoEscuela,
} from '../../utils/medioConocimientoEscuela';

interface Props {
  seleccion: readonly MedioConocimientoEscuela[];
  onChange?: (seleccion: MedioConocimientoEscuela[]) => void;
}

export default function MediosConocimientoEscuela({ seleccion, onChange }: Props) {
  const id = useId();
  const elegidas = MEDIOS_CONOCIMIENTO_ESCUELA.filter(opcion => seleccion.includes(opcion.value));
  const primera = elegidas[0]?.label;
  const noEspecifico = seleccion.includes(MEDIO_NO_ESPECIFICO);

  function cerrarConEscape(evento: KeyboardEvent<HTMLDetailsElement>) {
    if (evento.key !== 'Escape' || !evento.currentTarget.open) return;
    evento.stopPropagation();
    evento.currentTarget.open = false;
    evento.currentTarget.querySelector('summary')?.focus();
  }

  return (
    <div className="min-w-0 sm:col-span-2">
      <p id={id} className="mb-1 text-sm font-semibold ui-texto-secundario">
        ¿Cómo se enteró de la escuela?{onChange && <span className="ml-1 font-normal ui-texto-tenue">(opcional)</span>}
      </p>
      {!onChange && elegidas.length < 2 ? (
        <p className="min-h-[34px] break-words px-1 py-1.5 text-sm [color:var(--ui-texto)]">
          {primera ?? <span className="ui-texto-tenue italic">Sin dato</span>}
        </p>
      ) : (
        <details className="group/medios relative" onKeyDown={cerrarConEscape}>
          <summary
            className="ui-campo flex w-full cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden"
            aria-labelledby={`${id} ${id}-resumen`}
          >
            <span id={`${id}-resumen`} className="flex min-w-0 flex-1 items-center gap-2">
              <span className={primera ? 'min-w-0 truncate' : 'ui-texto-tenue'}>{primera ?? 'Selecciona una o más opciones'}</span>
              {elegidas.length > 1 && <span className="shrink-0 ui-texto-secundario">+ {elegidas.length - 1} más</span>}
            </span>
            <ChevronDown aria-hidden="true" size={16} className="shrink-0 ui-texto-secundario group-open/medios:rotate-180" />
          </summary>
          {onChange ? (
            <fieldset
              className="mt-2 max-h-56 min-w-0 overflow-y-auto rounded-lg border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-1"
              aria-describedby={noEspecifico ? `${id}-exclusiva` : undefined}
            >
              <legend className="sr-only">Medios por los que conoció la escuela</legend>
              {noEspecifico && <p id={`${id}-exclusiva`} className="px-3 py-1.5 text-xs ui-texto-secundario">
                Desmarca «No especificó» para elegir otros medios.
              </p>}
              {MEDIOS_CONOCIMIENTO_ESCUELA.map(({ value, label }) => (
                <label key={value} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm [color:var(--ui-texto)] hover:bg-[var(--ui-suave)] has-[:disabled]:cursor-default has-[:disabled]:[color:var(--ui-tenue)]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[var(--ui-accion)]"
                    checked={seleccion.includes(value)}
                    disabled={noEspecifico && value !== MEDIO_NO_ESPECIFICO}
                    onChange={evento => onChange(cambiarMedioSeleccionado(seleccion, value, evento.target.checked))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
          ) : (
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-lg border border-[var(--ui-borde)] bg-[var(--ui-superficie)] px-3 py-2 text-sm [color:var(--ui-texto)]">
              {elegidas.map(({ value, label }) => <li key={value}>{label}</li>)}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}
