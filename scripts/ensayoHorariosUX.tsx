import React from 'react';
import { createRoot } from 'react-dom/client';
import { useAtajoBuscadores } from '../src/hooks/useAtajoBuscadores';
import '../src/index.css';

const parametros = new URLSearchParams(location.search);
document.documentElement.classList.toggle('dark', parametros.has('oscuro'));
const ciclo = { id: 'ciclo-ensayo', nombre: '2027-1', tipo_periodo: 'Semestral', fecha_inicio: '2027-01-11', fecha_termino: '2027-06-26' };
const grupos = ['PED-1A', 'PED-3A', 'PED-5A'].map((codigo_grupo, i) => ({
  id: `grupo-${i}`, ciclo_id: ciclo.id, plan_id: 'pedagogia', codigo_grupo,
  grado: 1 + i * 2, turno: 'MATUTINO', estatus: 'activo', aula: String(101 + i), sede: 'Plantel Central',
}));
const docentes = ['Ana Torres', 'Luis Mendoza', 'María Soto'].map((nombre_completo, i) => ({
  id: `docente-${i}`, nombre_completo, estatus: 'activo',
}));
const materias = ['Didáctica general', 'Teoría educativa', 'Evaluación del aprendizaje'];
const tablas = {
  ciclos_escolares: [ciclo],
  grupos,
  docentes,
  planes_estudio: [{ id: 'pedagogia', nombre: 'Pedagogía 2027', clave_legado: 'PED', modalidad: 'ESCOLARIZADA', carrera: { nombre: 'Pedagogía' } }],
  docente_configuraciones_horario: docentes.map((docente, i) => ({
    docente_id: docente.id, ciclo_id: ciclo.id, disponibilidad: [{ dia: i + 1, inicio: 7, fin: 11 }],
    plan_ids: ['pedagogia'], asignatura_ids_preferidas: [`materia-${i}`], grupo_ids_restringidos: [],
  })),
  docentes_grupos_asignaturas: grupos.map((grupo, i) => ({
    id: `carga-${i}`, grupo_id: grupo.id, asignatura_id: `materia-${i}`,
    docente_id: i === 1 && parametros.has('pendientes') ? null : docentes[i].id,
    asignaturas: { id: `materia-${i}`, nombre: materias[i], clave_legado: `PED-10${i + 1}`,
      horas_semanales: i === 2 && parametros.has('pendientes') ? null : 2, plan_id: 'pedagogia' },
  })),
  horarios_versiones: parametros.has('publicado') ? [{ id: 'horario-ensayo', ciclo_id: ciclo.id, version: 2 }] : [],
  horarios_cargas: grupos.map((grupo, i) => ({
    id: `publicada-${i}`, horario_id: 'horario-ensayo', grupo_id: grupo.id, grupo_codigo: grupo.codigo_grupo,
    grupo_turno: grupo.turno, asignatura_id: `materia-${i}`, asignatura_nombre: materias[i],
    docente_id: docentes[i].id, docente_nombre: docentes[i].nombre_completo,
    horas_totales: 2, horas_presenciales: 2, horas_asincronas: 0, max_bloque: 2, aula: grupo.aula, sede: grupo.sede,
  })),
  horarios_sesiones: grupos.map((grupo, i) => ({
    horario_id: 'horario-ensayo', carga_id: `publicada-${i}`, grupo_id: grupo.id, docente_id: docentes[i].id,
    dia_semana: i + 1, hora_inicio: 7, hora_fin: 9, aula: grupo.aula, sede: grupo.sede,
  })),
};

// Todas las solicitudes se resuelven con datos ficticios y las escrituras se rechazan.
window.fetch = async (entrada, opciones) => {
  const solicitud = new Request(entrada, opciones);
  const tabla = new URL(solicitud.url).pathname.split('/').at(-1) || '';
  if (solicitud.method !== 'GET') return Response.json({ message: 'Vista previa de solo lectura.' }, { status: 403 });
  const filas = tablas[tabla as keyof typeof tablas] || [];
  return Response.json(solicitud.headers.get('Accept')?.includes('vnd.pgrst.object') ? filas[0] ?? null : filas);
};

const { useAppStore } = await import('../src/store/useAppStore');
const { default: HorariosAcademicos } = await import('../src/components/horarios/HorariosAcademicos');
useAppStore.setState({ activeCicloId: ciclo.id, ciclos: [ciclo] as ReturnType<typeof useAppStore.getState>['ciclos'] });
function EnsayoHorarios() {
  useAtajoBuscadores();
  return <HorariosAcademicos/>;
}
createRoot(document.getElementById('root')!).render(<EnsayoHorarios/>);
