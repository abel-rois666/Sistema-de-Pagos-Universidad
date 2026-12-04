import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERVALO_REFRESCO_FOCO_MS,
  SELECT_DETALLES_PLAN_FINANCIERO,
  SELECT_VINCULOS_PLAN,
  debeRefrescarPlanPorEvento,
  debeRefrescarPorFoco,
  mapearVinculosPlan,
} from '../src/finanzas/vinculosPlan';
import {
  SELECT_RECIBO_COLUMNAS,
  SELECT_RECIBO_DETALLE_COLUMNAS,
  interpretarBusquedaRecibo,
  resolverFiltroAlumnosBusqueda,
} from '../src/recibos/filtrosRecibos';
import {
  COLUMNAS_LISTADO_PERFIL_EXTENDIDO,
  SELECT_ALUMNO_DETALLE_COMPLETO,
  SELECT_ALUMNO_GES,
  SELECT_ALUMNO_OPERATIVO,
  SELECT_ALUMNO_PERFIL_LISTADO,
  combinarPerfilExtendidoAlumnos,
  requierePerfilExtendidoListado,
} from '../src/alumnos/proyeccionesAlumno';
import type { Alumno } from '../src/types';

test('interpretarBusquedaRecibo clasifica fechas, folios, años y nombres correctamente', () => {
  assert.deepEqual(interpretarBusquedaRecibo('   '), { tipo: 'vacio' });
  assert.deepEqual(interpretarBusquedaRecibo('2026-11-14'), { tipo: 'fecha', fecha: '2026-11-14' });
  assert.deepEqual(interpretarBusquedaRecibo('14/11/2026'), { tipo: 'fecha', fecha: '2026-11-14' });
  assert.deepEqual(interpretarBusquedaRecibo('2026-02'), {
    tipo: 'rango_fecha',
    desde: '2026-02-01',
    hasta: '2026-02-28',
  });
  assert.deepEqual(interpretarBusquedaRecibo('1042'), { tipo: 'folio', folio: 1042 });
  assert.deepEqual(interpretarBusquedaRecibo('2026'), {
    tipo: 'folio_o_anio',
    folio: 2026,
    desde: '2026-01-01',
    hasta: '2026-12-31',
  });
  assert.deepEqual(interpretarBusquedaRecibo('Sofía Pérez'), { tipo: 'nombre', texto: 'Sofía Pérez' });
});

test('resolverFiltroAlumnosBusqueda evita red en coincidencias vacías y acota tamaño de IN', () => {
  const catalogo = [
    { id: 'alu-1', nombre_completo: 'SOFÍA RAMÍREZ LÓPEZ' },
    { id: 'alu-2', nombre_completo: 'CARLOS PÉREZ GÓMEZ' },
  ];

  assert.deepEqual(
    resolverFiltroAlumnosBusqueda(interpretarBusquedaRecibo('sofia ramirez'), catalogo),
    { modo: 'ids', ids: ['alu-1'] },
  );

  assert.deepEqual(
    resolverFiltroAlumnosBusqueda(interpretarBusquedaRecibo('inexistente'), catalogo),
    { modo: 'vacio' },
  );

  const catalogoGrande = Array.from({ length: 130 }, (_, idx) => ({
    id: `alu-${idx}`,
    nombre_completo: `MARIA LOPEZ ${idx}`,
  }));
  assert.deepEqual(
    resolverFiltroAlumnosBusqueda(interpretarBusquedaRecibo('maria'), catalogoGrande),
    { modo: 'ilike', patron: 'maria' },
  );
});

test('mapearVinculosPlan agrupa solo recibos ACTIVOS desde respuesta embebida', () => {
  const resultado = mapearVinculosPlan([
    { indice_concepto: 1, importe: 1500, detalle: { recibo: { folio: 2010, estatus: 'ACTIVO' } } },
    { indice_concepto: 1, importe: 500, detalle: [{ recibo: [{ folio: 2011, estatus: 'ACTIVO' }] }] },
    { indice_concepto: 2, importe: 900, detalle: { recibo: { folio: 2012, estatus: 'CANCELADO' } } },
    { indice_concepto: 3, importe: 700, detalle: null },
  ]);

  assert.deepEqual(resultado, {
    1: [
      { folio: '2010', importe: 1500 },
      { folio: '2011', importe: 500 },
    ],
  });
});

test('debeRefrescarPlanPorEvento ignora cambios Realtime de otros planes', () => {
  const visible = 'plan-visible-1';
  assert.equal(
    debeRefrescarPlanPorEvento({ table: 'planes_pago', new: { id: 'otro-plan' } }, visible),
    null,
  );
  assert.equal(
    debeRefrescarPlanPorEvento({ table: 'planes_pago', new: { id: visible } }, visible),
    visible,
  );
  assert.equal(
    debeRefrescarPlanPorEvento({ table: 'planes_pago_detalles', new: { plan_id: 'otro-plan' } }, visible),
    null,
  );
  assert.equal(
    debeRefrescarPlanPorEvento({ table: 'planes_pago_vinculos_recibo', old: { plan_id: visible } }, visible),
    visible,
  );
});

test('debeRefrescarPorFoco aplica enfriamiento mínimo entre recargas por foco', () => {
  const base = 1_000_000;
  assert.equal(debeRefrescarPorFoco(base, base + 5_000), false);
  assert.equal(debeRefrescarPorFoco(base, base + INTERVALO_REFRESCO_FOCO_MS - 1), false);
  assert.equal(debeRefrescarPorFoco(base, base + INTERVALO_REFRESCO_FOCO_MS), true);
});

test('proyecciones explícitas de recibos, vínculos y alumnos no usan comodín *', () => {
  for (const proyeccion of [
    SELECT_DETALLES_PLAN_FINANCIERO,
    SELECT_VINCULOS_PLAN,
    SELECT_RECIBO_COLUMNAS,
    SELECT_RECIBO_DETALLE_COLUMNAS,
    SELECT_ALUMNO_OPERATIVO,
    SELECT_ALUMNO_PERFIL_LISTADO,
    SELECT_ALUMNO_DETALLE_COMPLETO,
    SELECT_ALUMNO_GES,
  ]) {
    assert.equal(proyeccion.includes('*'), false, `Proyección no debe contener '*': ${proyeccion}`);
  }

  for (const columnaPesada of [
    'domicilio',
    'escuela_procedencia',
    'medio_conocimiento_escuela',
    'discapacidad',
    'lengua_indigena',
    'observaciones_rechazo',
    'crm_lead_id',
  ]) {
    assert.equal(
      SELECT_ALUMNO_OPERATIVO.split(', ').includes(columnaPesada),
      false,
      `SELECT_ALUMNO_OPERATIVO no debe incluir ${columnaPesada}`,
    );
  }
});

test('requierePerfilExtendidoListado detecta solo columnas demográficas opcionales', () => {
  assert.equal(requierePerfilExtendidoListado(['email', 'grado', 'pagoTitulacion', 'certificacion']), false);
  for (const col of COLUMNAS_LISTADO_PERFIL_EXTENDIDO) {
    assert.equal(requierePerfilExtendidoListado(['email', col]), true);
  }
});

test('combinarPerfilExtendidoAlumnos fusiona datos personales por id sin perder columnas operativas', () => {
  const base = [
    { id: 'a1', nombre_completo: 'ANA PÉREZ', licenciatura: 'DERECHO', grado_actual: '4', turno: 'MATUTINO', estatus: 'ACTIVO' },
    { id: 'a2', nombre_completo: 'LUIS GÓMEZ', licenciatura: 'ADMINISTRACIÓN', grado_actual: '2', turno: 'VESPERTINO', estatus: 'ACTIVO' },
  ] as Alumno[];
  const combinados = combinarPerfilExtendidoAlumnos(base, [
    { id: 'a1', domicilio: 'CALLE 1', fecha_nacimiento: '2003-05-10', sexo: 'M' },
  ]);

  assert.equal(combinados.length, 2);
  assert.equal(combinados[0].nombre_completo, 'ANA PÉREZ');
  assert.equal(combinados[0].domicilio, 'CALLE 1');
  assert.equal(combinados[0].fecha_nacimiento, '2003-05-10');
  assert.equal(combinados[1].domicilio, undefined);
});
