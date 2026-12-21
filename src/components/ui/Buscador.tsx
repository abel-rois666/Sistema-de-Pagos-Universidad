import { useId, useRef } from 'react';
import { Loader2, Search, X } from 'lucide-react';

export default function Buscador({ etiqueta, placeholder, valor, onChange, className = '', disabled = false, consultando = false }: {
  etiqueta: string;
  placeholder: string;
  valor: string;
  onChange: (valor: string) => void;
  className?: string;
  disabled?: boolean;
  consultando?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  return <div className={`ui-buscador ${className}`}>
    <label htmlFor={id}>{etiqueta}</label>
    <div className="ui-buscador-control" data-disabled={disabled || undefined}>
      {consultando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
      <input id={id} ref={input} value={valor} placeholder={placeholder} disabled={disabled}
        aria-keyshortcuts="Control+K Meta+K"
        aria-busy={consultando}
        onChange={evento => onChange(evento.target.value)} />
      {valor && <button type="button" aria-label="Limpiar búsqueda" disabled={disabled} onClick={() => {
        onChange('');
        input.current?.focus();
      }}>
        <X size={16} aria-hidden="true" />
      </button>}
    </div>
  </div>;
}
