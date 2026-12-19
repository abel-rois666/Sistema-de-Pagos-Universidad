import { CampoConAyuda } from '../ui/AyudaContextual';
import { AYUDAS_INSCRIPCIONES as ayuda } from '../../inscripciones/ayudas';
import { OPCIONES_MOTIVO_INSCRIPCION, OPCIONES_RESPALDO_INSCRIPCION } from '../../inscripciones/dominio';

/** Selectores directos para respaldo y motivo de la inscripción. */
export default function CampoSugeridoInscripcion({
  campo,
  valor,
  lote,
  onChange,
  onInteractuar,
}: {
  campo: 'evidencia' | 'motivo';
  valor: string;
  lote: boolean;
  onChange: (texto: string) => void;
  onInteractuar?: () => void;
}) {
  const respaldo = campo === 'evidencia';
  const etiqueta = respaldo
    ? (lote ? 'Documento que respalda la inscripción' : 'Documento que respalda la inscripción *')
    : 'Motivo de confirmación o corrección *';
  const opciones: readonly string[] = respaldo ? OPCIONES_RESPALDO_INSCRIPCION : OPCIONES_MOTIVO_INSCRIPCION;
  const valorLimpio = valor.trim();
  const esPersonalizado = Boolean(valorLimpio) && !opciones.includes(valor);
  const opcionInicial = lote
    ? (respaldo ? 'Conservar respaldo de cada alumno' : 'Selecciona el motivo para el lote')
    : (respaldo ? 'Selecciona el respaldo' : 'Selecciona el motivo');

  return (
    <CampoConAyuda etiqueta={etiqueta} ayuda={ayuda[campo]}>
      <select
        value={valor}
        onChange={e => {
          onChange(e.target.value);
          onInteractuar?.();
        }}
      >
        <option value="">{opcionInicial}</option>
        {esPersonalizado && <option value={valor}>{valor} (guardado)</option>}
        {opciones.map(opcion => (
          <option key={opcion} value={opcion}>{opcion}</option>
        ))}
      </select>
    </CampoConAyuda>
  );
}
