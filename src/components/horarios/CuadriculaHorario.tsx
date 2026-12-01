import { encabezadosDias, OPCIONES_PRESENTACION_PREDETERMINADAS, tablaMateriasHorario,
  type OpcionesPresentacionHorario, type SeccionCuadriculaHorario, type VistaHorario } from '../../horarios/cuadricula';

interface Props { secciones: SeccionCuadriculaHorario[]; tipo: VistaHorario['tipo']; opciones?: OpcionesPresentacionHorario }

export default function CuadriculaHorario({ secciones, tipo,
  opciones = OPCIONES_PRESENTACION_PREDETERMINADAS }: Props) {
  if (!secciones.length) return <p className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500 dark:border-[var(--ui-borde-control)] dark:text-slate-400">
    Selecciona al menos un {tipo === 'grupos' ? 'grupo' : 'docente o licenciatura con vacantes'} para mostrar el horario.
  </p>;

  return <div className="space-y-6">{secciones.map(seccion => {
    const detalle = tablaMateriasHorario(seccion, tipo, opciones);
    const mixto = tipo === 'grupos' && seccion.turno === 'MIXTO';
    return <article key={seccion.id}
    className="min-w-0 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-3 text-[var(--ui-texto)] sm:p-6">
    <header className="mb-5 space-y-1 text-center">
      {seccion.encabezado.map((linea, indice) => <p key={`${seccion.id}-${indice}`}
        className={indice === 0 ? 'text-base font-bold uppercase sm:text-lg' : 'text-xs font-medium uppercase sm:text-sm'}>
        {linea}
      </p>)}
    </header>
    <div role="region" aria-label={`Horario de ${seccion.titulo}`} tabIndex={0} className="max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--ui-foco)]">
      <table className={`w-full table-fixed border-collapse text-center text-[11px] sm:text-xs ${mixto ? 'min-w-[360px]' : 'min-w-[680px]'}`}>
        {mixto && <colgroup><col style={{ width: '104px' }}/><col/></colgroup>}
        <thead><tr>{encabezadosDias(seccion.dias).map(encabezado => <th scope="col" key={encabezado}
          className="border border-[var(--ui-borde-control)] bg-[var(--ui-elevado)] px-2 py-2 font-bold">{encabezado}</th>)}</tr></thead>
        <tbody>{seccion.filas.map((fila, indice) => <tr key={`${seccion.id}-${seccion.horas[indice]}`}>
          {fila.map((celda, columna) => <td key={columna}
            className={`h-12 whitespace-pre-line border border-[var(--ui-borde)] px-2 py-1 align-middle ${columna === 0
              ? 'w-28 font-semibold' : seccion.noDisponibles[indice]?.[columna - 1]
                ? 'bg-[var(--ui-seleccion)] text-[var(--ui-texto)]' : celda === 'HORA LIBRE' ? 'bg-[var(--ui-suave)] text-[var(--ui-secundario)]' : ''}`}
            aria-label={columna > 0 && seccion.noDisponibles[indice]?.[columna - 1] ? 'Docente no disponible' : undefined}>
            {celda}
          </td>)}
        </tr>)}</tbody>
        {tipo === 'docentes' && <tfoot><tr><th scope="row" className="border border-[var(--ui-borde-control)] bg-[var(--ui-elevado)] px-2 py-2">HORAS POR DÍA</th>
          {seccion.totalesDiarios.map((total, indice) => <td key={seccion.dias[indice]}
            className="border border-[var(--ui-borde-control)] bg-[var(--ui-suave)] px-2 py-2 font-semibold">{total}</td>)}
        </tr></tfoot>}
      </table>
    </div>
    <div role="region" aria-label={`Materias de ${seccion.titulo}`} tabIndex={0} className="mt-6 max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--ui-foco)]">
      <h3 className="mb-2 text-center text-sm font-bold">{tipo === 'grupos' ? 'Materias y docentes' : 'Materias y grupos'}</h3>
      <table className="w-full min-w-[560px] border-collapse text-center text-[11px] sm:text-xs">
        <thead><tr>{detalle.encabezado.map(encabezado => <th scope="col" key={encabezado}
          className="border border-[var(--ui-borde-control)] bg-[var(--ui-elevado)] px-2 py-2 font-bold">{encabezado}</th>)}</tr></thead>
        <tbody>{detalle.filas.map((materia, indice) => <tr key={`${seccion.id}-materia-${indice}`}>
          {materia.map((dato, columna) => <td key={columna} className="border border-[var(--ui-borde)] px-2 py-2">{dato}</td>)}
        </tr>)}</tbody>
        {tipo === 'docentes' && <tfoot><tr><th scope="row" className="border border-[var(--ui-borde-control)] bg-[var(--ui-elevado)] px-2 py-2">TOTAL</th>
          <td className="border border-[var(--ui-borde-control)] bg-[var(--ui-suave)] px-2 py-2 font-bold">{seccion.totalesDiarios.reduce((a, b) => a + b, 0)}</td>
          <td colSpan={2} className="border border-[var(--ui-borde-control)] bg-[var(--ui-suave)]" /></tr></tfoot>}
      </table>
    </div>
    {opciones.mostrarAsincronas && seccion.asincronas.length > 0 && <div role="region" aria-label={`Trabajo asíncrono de ${seccion.titulo}`} tabIndex={0} className="mt-5 max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--ui-foco)]">
      <h4 className="mb-2 text-sm font-bold">Trabajo asíncrono sin horario fijo</h4>
      <table className="w-full min-w-[420px] border-collapse text-center text-[11px] sm:text-xs">
        <thead><tr>{(tipo === 'grupos' ? ['MATERIA', 'HORAS / SEMANA']
          : ['MATERIA', 'HORAS / SEMANA', 'GRUPO']).map(encabezado => <th scope="col" key={encabezado}
          className="border border-[var(--ui-borde-control)] bg-[var(--ui-elevado)] px-2 py-2 font-bold">{encabezado}</th>)}</tr></thead>
        <tbody>{seccion.asincronas.map((fila, indice) => <tr key={`${seccion.id}-asincrona-${indice}`}>
          {fila.map((dato, columna) => <td key={columna} className="border border-[var(--ui-borde)] px-2 py-2">{dato}</td>)}
        </tr>)}</tbody>
      </table>
    </div>}
  </article>; })}</div>;
}
