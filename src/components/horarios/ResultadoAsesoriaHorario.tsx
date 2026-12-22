import type { PropuestaHorario } from '../../horarios/evaluacionHorario';
import { medirConCriteriosHorario, mismasSesionesYAsignaciones } from '../../horarios/diagnosticoAsesoriaHorario';
import type { ConfiguracionHorario, EntradaHorario, SesionHorario } from '../../horarios/types';
import { esVacante } from '../../horarios/vacantes';

const campos = [
  ['vacantes', 'Vacantes', ''],
  ['jornadasCortasGrupo', 'Jornadas cortas de grupos', ''],
  ['huecosGrupo', 'Huecos de grupos', ' h'],
  ['jornadasCortasDocente', 'Jornadas cortas docentes', ''],
  ['huecosDocente', 'Huecos docentes', ' h'],
] as const;
const limites = [
  ['minHorasGrupo', 'Mínimo diario de grupos'],
  ['minHorasDocente', 'Mínimo diario de docentes'],
  ['maxHuecoGrupo', 'Hueco máximo de grupos'],
  ['maxHuecoDocente', 'Hueco máximo de docentes'],
] as const;

export default function ResultadoAsesoriaHorario({ propuesta, criterios, base, entradaOriginal }: {
  propuesta: PropuestaHorario;
  criterios: ConfiguracionHorario;
  base?: { entrada: EntradaHorario; sesiones: SesionHorario[] };
  entradaOriginal: EntradaHorario;
}) {
  const originales = medirConCriteriosHorario(propuesta.entrada, propuesta.sesiones, criterios);
  const actuales = base && medirConCriteriosHorario(base.entrada, base.sesiones, criterios);
  const cambios = limites.flatMap(([clave, titulo]) => {
    const antes = criterios[clave] ?? 2;
    const despues = propuesta.entrada.configuracion[clave] ?? 2;
    return antes === despues ? [] : [{ titulo, antes, despues }];
  });
  const mismosBloques = base && mismasSesionesYAsignaciones(base, propuesta);
  const diferenciasDeMedicion = campos.filter(([clave]) => originales[clave] !== propuesta.metricas[clave]);
  const referencia = base?.entrada || entradaOriginal;
  const asignaciones = new Map(referencia.cargas.map(carga => [carga.id, carga.docenteId]));
  const docentes = new Map([...referencia.docentes, ...propuesta.entrada.docentes].map(docente => [docente.id, docente.nombre]));
  const grupos = new Map(propuesta.entrada.grupos.map(grupo => [grupo.id, grupo.codigo]));
  const nombreDocente = (id?: string | null) => esVacante(id) ? 'Vacante' : (id && docentes.get(id)) || 'Sin docente';
  const cambiosDocentes = propuesta.entrada.cargas.flatMap(carga => {
    const antes = asignaciones.get(carga.id) || null;
    const despues = carga.docenteId || null;
    return antes !== despues ? [{
      id: carga.id, materia: carga.asignatura, grupo: grupos.get(carga.grupoId),
      antes: nombreDocente(antes), despues: nombreDocente(despues),
    }] : [];
  });

  return <div className="mt-3 space-y-2 text-xs">
    {mismosBloques && <p className="rounded-lg bg-[var(--ui-suave)] px-3 py-2 font-semibold">
      {cambios.length ? 'Mismas sesiones y asignaciones. Cambian los límites de evaluación.' : 'Mismas sesiones y asignaciones que el borrador actual.'}
    </p>}
    {cambios.length > 0 && <div className="rounded-lg bg-[var(--ui-aviso-fondo)] px-3 py-2 text-[var(--ui-aviso-texto)]">
      <p className="font-bold">Cambios de límites en este ensayo</p>
      <ul className="mt-1 space-y-1">{cambios.map(({ titulo, antes, despues }) => <li key={titulo}>{titulo} · {antes} h → {despues} h</li>)}</ul>
    </div>}
    <div className="rounded-lg bg-[var(--ui-suave)] px-3 py-2">
      <p className="font-bold">Con los criterios originales</p>
      <p className="ui-texto-secundario">{actuales ? 'Borrador actual → resultado del ensayo con los mismos límites' : 'Resultado del ensayo con los límites vigentes antes de probarlo'}</p>
      <dl className="mt-2 space-y-1">
        {campos.map(([clave, titulo, unidad]) => <div key={clave} className="flex flex-wrap justify-between gap-x-3">
          <dt>{titulo}</dt>
          <dd>{actuales && `${actuales[clave]}${unidad} → `}<strong>{originales[clave]}{unidad}</strong></dd>
        </div>)}
      </dl>
      {cambios.length > 0 && diferenciasDeMedicion.length > 0 && <ul className="mt-2 border-t border-[var(--ui-borde)] pt-2 ui-texto-secundario">
        {diferenciasDeMedicion.map(([clave, titulo, unidad]) =>
          <li key={clave}>{titulo} con los límites del ensayo · {propuesta.metricas[clave]}{unidad}</li>)}
      </ul>}
    </div>
    {originales.vacantes > 0 && <p className="font-semibold text-[var(--ui-aviso-texto)]">Las vacantes impiden publicar.</p>}
    {cambiosDocentes.length > 0 && <details className="rounded-lg border border-[var(--ui-borde)] px-3 py-2">
      <summary className="cursor-pointer font-semibold">Cambios de asignación ({cambiosDocentes.length})</summary>
      <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto">
        {cambiosDocentes.map(item => <li key={item.id}>
          <p className="font-semibold">{item.grupo} · {item.materia}</p>
          <p className="ui-texto-secundario">{item.antes} → {item.despues}</p>
        </li>)}
      </ul>
    </details>}
  </div>;
}
