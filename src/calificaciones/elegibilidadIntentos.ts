const NO_PRESENTO = -555;

type NotaFinal = number | null | undefined;

interface ResultadosMateria {
  finalOrdinaria: NotaFinal;
  extraordinarios: readonly [NotaFinal?, NotaFinal?];
  minimaAprobatoria: number;
  tieneRecursamiento: boolean;
}

interface ElegibilidadIntentos {
  siguienteExtraordinario: 1 | 2 | null;
  permiteRecursamiento: boolean;
  motivoExtraordinario: string | null;
  motivoRecursamiento: string | null;
}

function esReprobatoria(nota: NotaFinal, minima: number): boolean {
  return typeof nota === 'number' && (nota === NO_PRESENTO || (nota >= 0 && nota < minima));
}

/** Evalúa los resultados guardados de una misma inscripción ordinaria. */
export function evaluarIntentos({ finalOrdinaria, extraordinarios, minimaAprobatoria, tieneRecursamiento }: ResultadosMateria): ElegibilidadIntentos {
  const [primero, segundo] = extraordinarios;
  const tieneAprobacion = [finalOrdinaria, primero, segundo].some(nota =>
    typeof nota === 'number' && nota >= minimaAprobatoria && nota <= 10,
  );
  const impedimento = tieneAprobacion ? 'La materia ya está acreditada.'
    : tieneRecursamiento ? 'Ya existe un recursamiento para esta inscripción.'
    : finalOrdinaria == null ? 'Guarda la calificación final ordinaria para consultar las opciones.'
    : null;

  if (impedimento) return {
    siguienteExtraordinario: null,
    permiteRecursamiento: false,
    motivoExtraordinario: impedimento,
    motivoRecursamiento: impedimento,
  };

  const permiteRecursamiento = [finalOrdinaria, primero, segundo].includes(NO_PRESENTO) ||
    (esReprobatoria(primero, minimaAprobatoria) && esReprobatoria(segundo, minimaAprobatoria));

  let siguienteExtraordinario: 1 | 2 | null = null;
  let motivoExtraordinario: string | null = null;
  if (segundo != null) {
    motivoExtraordinario = 'Ya se registraron los dos extraordinarios.';
  } else if (primero != null && esReprobatoria(primero, minimaAprobatoria)) {
    siguienteExtraordinario = 2;
  } else if (primero == null && (finalOrdinaria === NO_PRESENTO || (finalOrdinaria === 5 && esReprobatoria(finalOrdinaria, minimaAprobatoria)))) {
    siguienteExtraordinario = 1;
  } else {
    motivoExtraordinario = 'El primer extraordinario requiere 5 reprobatorio o NP en la final ordinaria.';
  }

  return {
    siguienteExtraordinario,
    permiteRecursamiento,
    motivoExtraordinario,
    motivoRecursamiento: permiteRecursamiento ? null : 'El recursamiento requiere dos extraordinarios reprobados o un NP en la final ordinaria o extraordinaria.',
  };
}
