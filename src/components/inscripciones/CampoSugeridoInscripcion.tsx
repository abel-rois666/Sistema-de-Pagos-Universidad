import { CampoConAyuda } from '../ui/AyudaContextual';
import { AYUDAS_INSCRIPCIONES as ayuda } from '../../inscripciones/ayudas';
import { OPCIONES_MOTIVO_INGRESO_PROGRAMA, OPCIONES_MOTIVO_INSCRIPCION, OPCIONES_RESPALDO_INSCRIPCION } from '../../inscripciones/dominio';

/** Selectores directos para respaldo y motivo de la inscripción o del ingreso al programa. */
export default function CampoSugeridoInscripcion({
  campo,
  valor,
  lote,
  contexto = 'inscripcion',
  onChange,
  onInteractuar,
}: {
  campo: 'evidencia' | 'motivo';
  valor: string;
  lote: boolean;
  contexto?: 'inscripcion' | 'ingreso';
  onChange: (texto: string) => void;
  onInteractuar?: () => void;
}) {
  const respaldo = campo === 'evidencia';
  const esIngreso = contexto === 'ingreso';
  const etiqueta = esIngreso
    ? (respaldo ? 'Documento o antecedente revisado *' : 'Motivo del registro o corrección *')
    : respaldo
      ? (lote ? 'Documento que respalda la inscripción' : 'Documento que respalda la inscripción *')
      : 'Motivo de confirmación o corrección *';
  const textoAyuda = esIngreso
    ? (respaldo
      ? 'Selecciona el documento o antecedente revisado que respalda el ingreso al programa.'
      : 'Selecciona el motivo por el que se acredita o corrige el ingreso al programa.')
    : ayuda[campo];
  const opciones: readonly string[] = respaldo
    ? OPCIONES_RESPALDO_INSCRIPCION
    : (esIngreso ? OPCIONES_MOTIVO_INGRESO_PROGRAMA : OPCIONES_MOTIVO_INSCRIPCION);
  const valorLimpio = valor.trim();
  const esPersonalizado = Boolean(valorLimpio) && !opciones.includes(valor);
  const opcionInicial = esIngreso
    ? (respaldo ? 'Selecciona el documento o antecedente' : 'Selecciona el motivo')
    : lote
      ? (respaldo ? 'Conservar respaldo de cada alumno' : 'Selecciona el motivo para el lote')
      : (respaldo ? 'Selecciona el respaldo' : 'Selecciona el motivo');

  return (
    <CampoConAyuda etiqueta={etiqueta} ayuda={textoAyuda}>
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
