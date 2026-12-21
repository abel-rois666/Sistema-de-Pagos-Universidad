import type { MetricasHorario, PropuestaHorario } from '../../horarios/evaluacionHorario';
import { NOMBRES_DIAS, horaTexto, type SesionHorario } from '../../horarios/types';
import { esVacante } from '../../horarios/vacantes';

const indicadores: { clave: keyof MetricasHorario; etiqueta: string; unidad?: string }[] = [
  { clave: 'vacantes', etiqueta: 'Vacantes' },
  { clave: 'jornadasCortasGrupo', etiqueta: 'Jornadas cortas de grupos' },
  { clave: 'huecosGrupo', etiqueta: 'Huecos de grupos', unidad: ' h' },
  { clave: 'jornadasCortasDocente', etiqueta: 'Jornadas cortas docentes' },
  { clave: 'huecosDocente', etiqueta: 'Huecos docentes', unidad: ' h' },
  { clave: 'materiasNoPreferidas', etiqueta: 'Materias no preferidas' },
  { clave: 'maxHorasDocente', etiqueta: 'Carga docente máxima', unidad: ' h' },
  { clave: 'reasignaciones', etiqueta: 'Reasignaciones' },
];

function horasPorMateria(sesiones: SesionHorario[]) {
  const porMateria = new Map<string, Set<string>>();
  for (const sesion of sesiones) {
    const horas = porMateria.get(sesion.cargaId) || new Set<string>();
    for (let hora = sesion.inicio; hora < sesion.fin; hora++) horas.add(`${sesion.dia}:${hora}:${sesion.medio || 'PRESENCIAL'}`);
    porMateria.set(sesion.cargaId, horas);
  }
  return porMateria;
}

export default function DiferenciasPropuestasHorario({ recomendada, alternativa }: {
  recomendada: PropuestaHorario;
  alternativa: PropuestaHorario;
}) {
  const diferencias = indicadores.filter(({ clave }) => recomendada.metricas[clave] !== alternativa.metricas[clave]);
  const horasBase = horasPorMateria(recomendada.sesiones);
  const horasAlternativa = horasPorMateria(alternativa.sesiones);
  const cargasBase = new Map(recomendada.entrada.cargas.map(carga => [carga.id, carga]));
  const codigos = new Map(alternativa.entrada.grupos.map(grupo => [grupo.id, grupo.codigo]));
  const cambios = alternativa.entrada.cargas.flatMap(carga => {
    const base = cargasBase.get(carga.id);
    const anteriores = horasBase.get(carga.id);
    const nuevas = horasAlternativa.get(carga.id);
    const cambiaHoras = (anteriores?.size || 0) !== (nuevas?.size || 0)
      || [...(anteriores || [])].some(hora => !nuevas?.has(hora));
    const cambiaDocente = base?.docenteId !== carga.docenteId;
    return cambiaHoras || cambiaDocente ? [{ carga, base, cambiaHoras, cambiaDocente }] : [];
  });
  const docente = (propuesta: PropuestaHorario, id?: string | null) => esVacante(id)
    ? 'Vacante' : propuesta.entrada.docentes.find(item => item.id === id)?.nombre || 'Sin docente';
  const sesiones = (propuesta: PropuestaHorario, id: string) => propuesta.sesiones.filter(item => item.cargaId === id)
    .sort((a, b) => a.dia - b.dia || a.inicio - b.inicio)
    .map(item => `${NOMBRES_DIAS[item.dia]} ${horaTexto(item.inicio)}–${horaTexto(item.fin)}${item.medio === 'EN_LINEA' ? ' en línea' : ''}`)
    .join(' · ') || 'Sin sesiones';

  return <section aria-label="Diferencias entre propuestas" className="mt-4 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-3 sm:p-4">
    <h4 className="font-bold">Qué cambia en la alternativa</h4>
    {diferencias.length ? <>
      <p className="mt-1 text-xs ui-texto-secundario">Recomendada → Alternativa</p>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">
      {diferencias.map(({ clave, etiqueta, unidad = '' }) => {
        const base = recomendada.metricas[clave];
        const valor = alternativa.metricas[clave];
        const delta = valor - base;
        return <div key={clave} className="rounded-lg bg-[var(--ui-suave)] px-3 py-2 text-sm">
          <dt className="font-semibold">{etiqueta}</dt>
          <dd className="ui-texto-secundario">{base}{unidad} → {valor}{unidad} · {Math.abs(delta)}{unidad} {delta > 0 ? 'más' : 'menos'}</dd>
        </div>;
      })}
      </dl>
    </> : <p className="mt-1 text-sm ui-texto-secundario">Las dos propuestas tienen los mismos indicadores de calidad.</p>}
    {cambios.length > 0 && <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold">Ver cambios por materia ({cambios.length})</summary>
      <ul className="mt-2 max-h-72 space-y-3 overflow-y-auto">
        {cambios.map(({ carga, base, cambiaHoras, cambiaDocente }) => <li key={carga.id}
          className="rounded-lg border border-[var(--ui-borde)] p-3">
          <p className="font-semibold">{codigos.get(carga.grupoId)} · {carga.asignatura}</p>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {[{ titulo: 'Recomendada', propuesta: recomendada, id: base?.docenteId },
              { titulo: 'Alternativa', propuesta: alternativa, id: carga.docenteId }].map(item => <div key={item.titulo}>
              <p className="text-xs font-semibold">{item.titulo}</p>
              {cambiaDocente && <p className="ui-texto-secundario">{docente(item.propuesta, item.id)}</p>}
              {cambiaHoras && <p className="ui-texto-secundario">{sesiones(item.propuesta, carga.id)}</p>}
            </div>)}
          </div>
        </li>)}
      </ul>
    </details>}
  </section>;
}
