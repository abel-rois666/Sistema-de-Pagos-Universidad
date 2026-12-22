import assert from 'node:assert/strict';
import test from 'node:test';
import { construirEnsayoLiberacionLocal, construirEnsayoMinimosCombinados, construirEscenarioAsesoriaHorario, crearContextoAsesoriaHorario,
  type EstadoAsesoriaHorario } from '../src/horarios/asesoriaIA.ts';
import { diagnosticarElegibilidadHorario, medirConCriteriosHorario,
  mismasSesionesYAsignaciones } from '../src/horarios/diagnosticoAsesoriaHorario.ts';
import type { EntradaHorario, SesionHorario } from '../src/horarios/types.ts';
import { optimizarHorarioManual } from '../src/horarios/optimizacionHorario.ts';
import { asignarDocentesYGenerar } from '../src/horarios/asignacionAutomatica.ts';

const entrada: EntradaHorario = {
  grupos: [{ id: 'grupo-uuid-privado', codigo: '5A-MAT', cicloId: 'ciclo-privado',
    planId: 'plan-privado', turno: 'MATUTINO' }],
  docentes: [{ id: 'docente-uuid-privado', nombre: 'DOCENTE NOMBRE PRIVADO', activo: true,
    disponibilidad: [], planes: ['plan-privado'], asignaturasPreferidas: [], gruposRestringidos: [] }],
  cargas: [{ id: 'carga-uuid-privada', grupoId: 'grupo-uuid-privado',
    asignaturaId: 'materia-privada', asignatura: 'MATERIA NOMBRE PRIVADO',
    horasTotales: 3, horasPresenciales: 3, horasAsincronas: 0, docenteId: 'docente-uuid-privado' }],
  configuracion: { maxHuecoGrupo: 2, maxHuecoDocente: 1, minHorasGrupo: 2, minHorasDocente: 2 },
};
const estado: EstadoAsesoriaHorario = {
  modo: 'automatico', politica: 'estricto', permitirVacantes: false,
  permitirNoPreferidas: false, cargasFijas: new Set(['carga-uuid-privada']),
  busquedaAmpliadaUsada: false, busquedaExhaustiva: false, generado: false, metricas: null,
};
const incidencias = [
  { codigo: 'BUSQUEDA_AGOTADA', mensaje: 'Docente DOCENTE NOMBRE PRIVADO', cargaId: 'carga-uuid-privada' },
  { codigo: 'JORNADA_CORTA_GRUPO', mensaje: 'Grupo 5A-MAT con una hora', grupoId: 'grupo-uuid-privado' },
];

test('el resumen para Groq no incluye nombres, UUID ni mensajes de incidencias', () => {
  const contexto = crearContextoAsesoriaHorario(entrada, incidencias, estado);
  const enviado = JSON.stringify(contexto.solicitud);
  assert.doesNotMatch(enviado, /PRIVADO|privad|5A-MAT|docente-uuid|grupo-uuid/);
  assert.deepEqual(contexto.solicitud.resumen.incidencias, [
    { codigo: 'BUSQUEDA_AGOTADA', cargaRef: 'c1' },
    { codigo: 'JORNADA_CORTA_GRUPO', cargaRef: null },
  ]);
  assert.ok(contexto.solicitud.acciones.includes('liberar:c1'));
  assert.ok(contexto.solicitud.acciones.includes('min_grupo_1'));
});

test('solo se aplican acciones permitidas sobre una copia local del escenario', () => {
  const contexto = crearContextoAsesoriaHorario(entrada, incidencias, estado);
  assert.equal(construirEscenarioAsesoriaHorario(entrada, estado, contexto, 'liberar:c9'), null);
  const liberar = construirEscenarioAsesoriaHorario(entrada, estado, contexto, 'liberar:c1');
  assert.ok(liberar);
  assert.deepEqual(liberar.cargasFijas, []);
  assert.equal(estado.cargasFijas.has('carga-uuid-privada'), true);
  const minimo = construirEscenarioAsesoriaHorario(entrada, estado, contexto, 'min_grupo_1');
  assert.equal(minimo?.entrada.configuracion.minHorasGrupo, 1);
  assert.equal(minimo?.entrada.configuracion.minHorasDocente, 2);
  assert.equal(entrada.configuracion.minHorasGrupo, 2);
  assert.equal(minimo?.entrada.cargas[0].docenteId, 'docente-uuid-privado');
});

test('el modo manual no ofrece vacantes automáticas ni liberar docentes fijos', () => {
  const contexto = crearContextoAsesoriaHorario(entrada, incidencias, { ...estado, modo: 'manual' });
  assert.equal(contexto.solicitud.acciones.some(accion => accion.startsWith('liberar:')), false);
  assert.equal(contexto.solicitud.acciones.includes('permitir_vacantes'), false);
  assert.equal(contexto.solicitud.acciones.includes('permitir_no_preferidas'), false);
});

test('el diagnóstico distingue un fijo en conflicto, un reemplazo sin preferencia y la falta de candidatos', () => {
  const datos = structuredClone(entrada);
  const carga = datos.cargas[0];
  datos.docentes.push({ ...datos.docentes[0], id: 'reemplazo',
    disponibilidad: [{ dia: 1, inicio: 7, fin: 10 }] });
  const [fijo] = diagnosticarElegibilidadHorario(datos, estado, []);
  assert.equal(fijo.fijoEnConflicto, true);
  assert.equal(fijo.alternativas, 1);
  assert.equal(fijo.preferidas, 0);
  datos.cargas[0] = { ...carga, docenteId: null };
  assert.equal(diagnosticarElegibilidadHorario(datos, estado, [])[0].requierePreferencia, true);
  datos.docentes[1].maxHorasSemanales = 2;
  assert.equal(diagnosticarElegibilidadHorario(datos, estado, [])[0].sinElegibles, true);
});

test('reducir el mínimo diario no mejora la medición con los criterios originales si las horas son iguales', () => {
  const datos = structuredClone(entrada);
  const carga = datos.cargas[0];
  datos.configuracion.minHorasGrupo = 3;
  const sesion: SesionHorario = { cargaId: carga.id, grupoId: carga.grupoId, asignaturaId: carga.asignaturaId,
    docenteId: carga.docenteId!, dia: 1, inicio: 7, fin: 9 };
  const propuesta = {
    entrada: { ...datos, configuracion: { ...datos.configuracion, minHorasGrupo: 1 } },
    sesiones: [{ ...sesion, fin: 8 }, { ...sesion, inicio: 8 }],
  };
  assert.equal(mismasSesionesYAsignaciones({ entrada: datos, sesiones: [sesion] }, propuesta), true);
  assert.equal(medirConCriteriosHorario(propuesta.entrada, propuesta.sesiones, datos.configuracion).jornadasCortasGrupo, 1);
  assert.equal(medirConCriteriosHorario(propuesta.entrada, propuesta.sesiones, propuesta.entrada.configuracion).jornadasCortasGrupo, 0);
  assert.equal(mismasSesionesYAsignaciones({ entrada: datos, sesiones: [sesion] },
    { ...propuesta, sesiones: [{ ...sesion, inicio: 8, fin: 10 }] }), false);
});

test('el ensayo combinado estricto supera los dos mínimos cuando cada ajuste por separado falla', () => {
  const datos = structuredClone(entrada);
  datos.cargas[0].horasTotales = 2;
  datos.cargas[0].horasPresenciales = 2;
  datos.docentes[0].disponibilidad = [{ dia: 1, inicio: 7, fin: 8 }, { dia: 2, inicio: 7, fin: 8 }];
  const manual = { ...estado, modo: 'manual' as const };
  const buscar = (e: EntradaHorario) => optimizarHorarioManual(e, { politica: 'estricto' });
  const inicial = buscar(datos);
  const contexto = crearContextoAsesoriaHorario(datos, inicial.incidencias, manual);
  for (const accion of ['min_grupo_1', 'min_docente_1']) {
    const individual = construirEscenarioAsesoriaHorario(datos, manual, contexto, accion);
    assert.ok(individual);
    assert.equal(buscar(individual.entrada).propuestas.length, 0);
  }
  const combinado = construirEnsayoMinimosCombinados(datos, manual, contexto);
  assert.ok(combinado);
  assert.equal(buscar(combinado.entrada).propuestas[0].metricas.vacantes, 0);
  assert.equal(datos.configuracion.minHorasGrupo, 2);
  assert.equal(datos.configuracion.minHorasDocente, 2);
  assert.equal(construirEnsayoMinimosCombinados(datos, { ...manual, politica: 'flexible' }, contexto), null);
  assert.ok(construirEnsayoMinimosCombinados(datos, manual, {
    ...contexto, solicitud: { ...contexto.solicitud, acciones: ['min_grupo_1'] },
  }));
  assert.equal(construirEnsayoMinimosCombinados(datos, manual, {
    ...contexto, solicitud: { ...contexto.solicitud, acciones: ['ampliar_busqueda'] },
  }), null);
});

test('la liberación local por materia funciona sin referencias de Groq y conserva el borrador', async () => {
  const datos = structuredClone(entrada);
  const carga = datos.cargas[0];
  datos.docentes.push({ ...datos.docentes[0], id: 'reemplazo',
    asignaturasPreferidas: [carga.asignaturaId], disponibilidad: [{ dia: 1, inicio: 7, fin: 10 }] });
  const contexto = crearContextoAsesoriaHorario(datos, [], { ...estado, busquedaExhaustiva: true });
  assert.equal(construirEscenarioAsesoriaHorario(datos, estado, contexto, 'ampliar_busqueda'), null);
  const ensayo = construirEnsayoLiberacionLocal(datos, estado, carga.id);
  assert.ok(ensayo);
  const resultado = await asignarDocentesYGenerar(ensayo.entrada, {
    cargasFijas: new Set(ensayo.cargasFijas), politica: 'estricto',
    permitirNoPreferidas: ensayo.permitirNoPreferidas, permitirVacantes: ensayo.permitirVacantes,
  });
  assert.equal(resultado.propuestas[0].entrada.cargas[0].docenteId, 'reemplazo');
  assert.equal(resultado.propuestas[0].metricas.vacantes, 0);
  assert.equal(carga.docenteId, 'docente-uuid-privado');
  assert.ok(estado.cargasFijas.has(carga.id));
  assert.equal(construirEnsayoLiberacionLocal(datos, { ...estado, modo: 'manual' }, carga.id), null);
});
