import { useId } from 'react';
import type { useFirmanteEscolar } from '../../hooks/useFirmanteEscolar';

interface Props {
  control: ReturnType<typeof useFirmanteEscolar>;
  disabled?: boolean;
  onChange?: () => void;
}

export default function SelectorFirmanteEscolar({ control, disabled, onChange }: Props) {
  const id = useId();
  const { opciones, firmante, cargando, error, seleccionar, reintentar } = control;
  const ayuda = cargando ? 'Consultando firmantes…' : error ? 'No se pudo consultar la lista de firmantes autorizados.'
    : opciones.length === 0 ? 'No hay firmantes activos con nombre y cargo. Revisa su configuración en Recursos Humanos.'
    : !firmante ? 'Elige quién firmará este documento.' : '';

  return <div className="grid min-w-0 gap-1.5 text-[var(--ui-texto)]">
    <label htmlFor={id} className="text-sm font-semibold">Firmante autorizado</label>
    <select id={id} className="ui-campo w-full min-w-0 truncate" value={firmante?.id || ''}
      disabled={disabled || cargando || error || !opciones.length} aria-describedby={ayuda ? `${id}-ayuda` : undefined}
      onChange={evento => {
        seleccionar(evento.currentTarget.value);
        onChange?.();
      }}>
      <option value="" disabled>{cargando ? 'Consultando firmantes…' : 'Selecciona un firmante'}</option>
      {opciones.map(opcion => <option key={opcion.id} value={opcion.id}>{opcion.nombre} · {opcion.cargo}</option>)}
    </select>
    {ayuda && <div id={`${id}-ayuda`} role={error ? 'alert' : 'status'} className="ui-texto-secundario grid gap-1.5 text-xs">
      <span>{ayuda}</span>
      {error && <button type="button" className="ui-boton ui-boton-secundario justify-self-start"
        disabled={disabled} onClick={reintentar}>Reintentar consulta</button>}
    </div>}
  </div>;
}
