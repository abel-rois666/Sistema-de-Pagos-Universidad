import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Search, X, GraduationCap, BookOpen, Wallet, Briefcase } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { TareaArea } from './navegacion';
import { AREAS_INICIO, tareasInicio, areaPreferidaInicio } from './inicioCatalogo';
import { ROL_COORDINACION_ACADEMICA } from './capacidades';
import { NOMBRE_APLICACION } from './identidad';
import PanelFuncionesInicio from './PanelFuncionesInicio';
import './inicioArea.css';

const iconos = { escolar: GraduationCap, academico: BookOpen, finanzas: Wallet, rh: Briefcase };

export default function InicioArea({ area }: { area?: TareaArea['area'] }) {
  const rol = useAppStore(s => s.currentUser?.rol);
  const tituloAplicacion = useAppStore(s => s.appConfig?.title) || NOMBRE_APLICACION;
  const id = useId();
  const [busqueda, setBusqueda] = useState('');
  const [elegida, setElegida] = useState<TareaArea['area'] | null>(area || null);
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const enfocar = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey) ||
          event.key.toLowerCase() !== 'k' || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      entrada.current?.focus();
      entrada.current?.select();
    };

    window.addEventListener('keydown', enfocar);
    return () => window.removeEventListener('keydown', enfocar);
  }, []);

  const disponibles = AREAS_INICIO.filter(a => (!area || a.id === area) && tareasInicio(rol, a.id).length > 0);
  const activa = disponibles.find(a => a.id === (elegida || areaPreferidaInicio(rol))) || disponibles[0];
  const buscando = Boolean(busqueda.trim());
  const resultados = tareasInicio(rol, area, busqueda);
  const mostrar = buscando
    ? disponibles.filter(a => resultados.some(t => t.area === a.id))
    : activa ? [activa] : [];
  const titulo = area ? AREAS_INICIO.find(a => a.id === area)?.titulo : tituloAplicacion;

  const limpiarBusqueda = () => {
    setBusqueda('');
    entrada.current?.focus();
  };

  return (
    <section className="inicio-directorio paleta-dashboard">
      <header className="inicio-cabecera">
        <h1>{titulo}</h1>
        <div className="inicio-busqueda">
          <label htmlFor={id}>Buscar una tarea</label>
          <div>
            <Search size={20} aria-hidden="true" />
            <input
              ref={entrada}
              id={id}
              type="search"
              aria-keyshortcuts="Control+k Meta+k"
              placeholder={area === 'rh' ? 'Personal, evaluaciones o planes de acción…' : 'Alumnos, boletas, recibos, docentes…'}
              value={busqueda}
              onChange={event => setBusqueda(event.target.value)}
            />
            {busqueda && <button type="button" aria-label="Limpiar búsqueda" onClick={limpiarBusqueda}><X size={17} aria-hidden="true" /></button>}
            <kbd aria-hidden="true">{typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? '⌘ + K' : 'Ctrl + K'}</kbd>
          </div>
        </div>
      </header>

      {!area && disponibles.length > 1 && (
        <>
          <h2 className="inicio-rotulo-areas" id={`${id}-areas`}>Áreas de trabajo</h2>
          <nav className="inicio-areas" aria-labelledby={`${id}-areas`}>
            {disponibles.map(a => {
              const Icono = iconos[a.id];
              return (
                <button
                  type="button"
                  key={a.id}
                  aria-pressed={!buscando && activa?.id === a.id}
                  aria-controls={`${id}-funciones`}
                  onClick={() => {
                    setElegida(a.id);
                    setBusqueda('');
                    setAmpliada(null);
                  }}
                >
                  <span className="inicio-area-icono"><Icono size={20} aria-hidden="true" /></span>
                  <strong>{a.titulo}</strong>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              );
            })}
          </nav>
        </>
      )}

      <div id={`${id}-funciones`} className="inicio-resultados">
        <p className={buscando || !activa ? 'inicio-conteo' : 'sr-only'} role="status">
          {buscando
            ? `${resultados.length} ${resultados.length === 1 ? 'función encontrada' : 'funciones encontradas'}`
            : activa?.titulo || 'No hay funciones disponibles para este perfil.'}
        </p>
        {mostrar.map(a => (
          <PanelFuncionesInicio
            key={a.id}
            area={a}
            descripcion={rol === ROL_COORDINACION_ACADEMICA && a.id === 'escolar'
              ? 'Alumnos, planes de estudio, horarios y seguimiento académico.'
              : a.descripcion}
            tareas={buscando ? resultados.filter(t => t.area === a.id) : tareasInicio(rol, a.id)}
            buscando={buscando}
            ampliada={ampliada === a.id}
            onAlternar={() => setAmpliada(valor => valor === a.id ? null : a.id)}
            id={`${id}-${a.id}`}
          />
        ))}
        {buscando && !resultados.length && (
          <div className="inicio-vacio">
            <h2>Sin coincidencias</h2>
            <p>Prueba con el nombre de una tarea o del área a la que pertenece.</p>
            <button type="button" onClick={limpiarBusqueda}>Ver funciones disponibles</button>
          </div>
        )}
      </div>
    </section>
  );
}
