import { useId, useRef, useState } from 'react';
import OpcionProgramaExportacion from './OpcionProgramaExportacion';
import { etiquetaProgramaExportacion, type ProgramaMostrado } from './SeleccionProgramasExportacion';

const RESULTADOS_POR_PAGINA = 6;

interface ProgramaResultado {
  id?: string;
  plan_id: string;
  planes_estudio?: ProgramaMostrado | null;
}

interface AlumnoResultado {
  id: string;
  nombre_completo: string;
  matricula?: string | null;
  alumno_programas?: ProgramaResultado[] | null;
}

interface Props {
  alumnos: AlumnoResultado[];
  mostrarSinPlan?: boolean;
  estado: (alumno: AlumnoResultado, programa: ProgramaResultado) => 'seleccionado' | 'preparando' | 'disponible';
  onCambiarSeleccion: (alumno: AlumnoResultado, programa: ProgramaResultado) => void;
}

export default function ResultadosProgramasExportacion({
  alumnos, mostrarSinPlan = false, estado, onCambiarSeleccion,
}: Props) {
  const [pagina, setPagina] = useState(1);
  const tituloId = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const resultados = alumnos.flatMap(alumno => {
    const programas = alumno.alumno_programas ?? [];
    if (!programas.length) return mostrarSinPlan ? [{ alumno, programa: null, clave: alumno.id }] : [];
    return programas.map((programa, indice) => ({
      alumno,
      programa,
      clave: alumno.id + '-' + indice,
    }));
  });

  if (!resultados.length) return null;

  const totalPaginas = Math.ceil(resultados.length / RESULTADOS_POR_PAGINA);
  const paginaActual = Math.min(pagina, totalPaginas);
  const desde = (paginaActual - 1) * RESULTADOS_POR_PAGINA;
  const hasta = Math.min(desde + RESULTADOS_POR_PAGINA, resultados.length);

  function cambiarPagina(nuevaPagina: number) {
    setPagina(nuevaPagina);
    tituloRef.current?.focus({ preventScroll: true });
    tituloRef.current?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <section aria-labelledby={tituloId} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 ref={tituloRef} id={tituloId} tabIndex={-1}
          className="ui-seccion [color:var(--ui-texto)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-foco)]">
          Resultados de búsqueda
        </h2>
        <p className="ui-texto-secundario text-sm" role="status">
          {resultados.length === 1 ? '1 resultado' : `${desde + 1}–${hasta} de ${resultados.length} resultados`}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {resultados.slice(desde, hasta).map(({ alumno, programa, clave }) => {
          if (programa) {
            const estadoActual = estado(alumno, programa);
            return (
              <OpcionProgramaExportacion
                key={clave}
                nombre={alumno.nombre_completo}
                matricula={alumno.matricula}
                programa={etiquetaProgramaExportacion(programa.planes_estudio)}
                seleccionado={estadoActual === 'seleccionado'}
                preparando={estadoActual === 'preparando'}
                onCambiarSeleccion={() => onCambiarSeleccion(alumno, programa)}
              />
            );
          }
          return (
            <div key={clave} className="min-w-0 break-words rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-suave)] p-3.5">
              <p className="font-semibold [color:var(--ui-texto)]">{alumno.nombre_completo}</p>
              <p className="ui-texto-secundario text-sm">Matrícula {alumno.matricula || 'sin registrar'}</p>
              <p className="ui-estado-aviso mt-2 w-fit rounded-full px-2.5 py-1 text-xs font-semibold">Sin plan asignado</p>
            </div>
          );
        })}
      </div>

      {totalPaginas > 1 && (
        <nav className="ui-paginacion" aria-label="Páginas de resultados de búsqueda">
          <button type="button" className="ui-boton ui-boton-secundario"
            disabled={paginaActual === 1} onClick={() => cambiarPagina(paginaActual - 1)}>
            Anterior
          </button>
          <span>Página {paginaActual} de {totalPaginas}</span>
          <button type="button" className="ui-boton ui-boton-secundario"
            disabled={paginaActual === totalPaginas} onClick={() => cambiarPagina(paginaActual + 1)}>
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}
