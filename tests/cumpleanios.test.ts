import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularDiasRestantes,
  calcularFechaCelebracion,
  deduplicarPorPersona,
  esAnioBisiesto,
  extraerFechaNacimientoCurp,
  filtrarRegistrosPorRol,
  formatearEtiquetaDiasCumpleanios,
  formatearFechaCumpleaniosTabla,
  generarOpcionesAniosCumpleanios,
  ordenarRegistrosCumpleanios,
} from '../src/cumpleanios/fechas';
import { renderizarPlantilla, validarPlantillaMensaje } from '../src/cumpleanios/plantillas';
import {
  construirCallbackEnvioTelegram,
  esAlcanceTelegramValido,
  filtrarRegistrosPorAlcanceTelegram,
  puedeConfirmarEnvioEnAlcanceTelegram,
  tieneVistaPreviaDiseno,
} from '../src/cumpleanios/telegram';
import { construirEnlaceWhatsApp, normalizarTelefonoMx } from '../src/cumpleanios/whatsapp';
import type { RegistroCumpleanios } from '../src/cumpleanios/types';

function crearRegistro(parcial: Partial<RegistroCumpleanios>): RegistroCumpleanios {
  return {
    persona_origen: 'ALUMNO',
    persona_id: '00000000-0000-4000-8000-000000000001',
    referencia_id: '00000000-0000-4000-8000-000000000001',
    anio: 2026,
    nombre_completo: 'Ana Pérez',
    subtitulo: 'Derecho',
    clave: 'A001',
    es_doble_funcion: false,
    fecha_nacimiento: '2000-05-10',
    fecha_fuente: 'REGISTRO',
    fecha_celebracion: '2026-05-10',
    mes_celebracion: 5,
    dia_celebracion: 10,
    dias_restantes: 3,
    dias_inhabiles: [],
    telefono: '5512345678',
    whatsapp_telefono: '5512345678',
    email: 'ana@cuom.edu.mx',
    curp: 'PEAA000510HDFRRL01',
    diseno: null,
    entregado_anual: false,
    envio: {
      estado: 'PENDIENTE',
      fecha_programada: null,
      enviado_en: null,
      origen_confirmacion: null,
      actor_telegram: null,
      mensaje_final: null,
      notas: null,
    },
    no_felicitar: false,
    motivo_no_felicitar: null,
    ...parcial,
  };
}

test('regla de 29 de febrero distingue años bisiestos y no bisiestos', () => {
  assert.equal(esAnioBisiesto(2024), true);
  assert.equal(esAnioBisiesto(2026), false);
  assert.equal(calcularFechaCelebracion('2000-02-29', 2024, '28_FEB'), '2024-02-29');
  assert.equal(calcularFechaCelebracion('2000-02-29', 2026, '28_FEB'), '2026-02-28');
  assert.equal(calcularFechaCelebracion('2000-02-29', 2026, '1_MAR'), '2026-03-01');
});

test('calcularDiasRestantes cruza correctamente diciembre hacia enero', () => {
  assert.equal(calcularDiasRestantes('1995-12-28', '2026-12-28'), 0);
  assert.equal(calcularDiasRestantes('1995-01-03', '2026-12-29'), 5);
  assert.equal(calcularDiasRestantes('1995-01-01', '2026-12-31'), 1);
});

test('extraerFechaNacimientoCurp valida formato y fecha real de calendario', () => {
  assert.equal(extraerFechaNacimientoCurp('GOMA880415HDFRRL09', 2026), '1988-04-15');
  assert.equal(extraerFechaNacimientoCurp('PEAA040229MDFRRL01', 2026), '2004-02-29');
  assert.equal(extraerFechaNacimientoCurp('PEAA050229MDFRRL01', 2026), null);
  assert.equal(extraerFechaNacimientoCurp('INVALIDA', 2026), null);
});

test('deduplicarPorPersona conserva una sola fila DOCENTE cuando existe doble función', () => {
  const personaId = '00000000-0000-4000-8000-000000000099';
  const resultado = deduplicarPorPersona([
    crearRegistro({ persona_origen: 'ADMINISTRATIVO', persona_id: personaId, nombre_completo: 'Carlos Ruiz' }),
    crearRegistro({ persona_origen: 'DOCENTE', persona_id: personaId, nombre_completo: 'Carlos Ruiz' }),
  ]);
  assert.equal(resultado.length, 1);
  assert.equal(resultado[0].persona_origen, 'DOCENTE');
  assert.equal(resultado[0].es_doble_funcion, true);
});

test('matriz exacta de permisos de los 5 roles y privacidad estricta de STAFF COMUNICACION', () => {
  const padron = [
    crearRegistro({ persona_origen: 'ALUMNO', persona_id: '00000000-0000-4000-8000-000000000001' }),
    crearRegistro({ persona_origen: 'DOCENTE', persona_id: '00000000-0000-4000-8000-000000000002', es_doble_funcion: true }),
    crearRegistro({ persona_origen: 'ADMINISTRATIVO', persona_id: '00000000-0000-4000-8000-000000000003', es_doble_funcion: false }),
    crearRegistro({ persona_origen: 'ADMINISTRATIVO', persona_id: '00000000-0000-4000-8000-000000000004', es_doble_funcion: true }),
  ];

  assert.equal(filtrarRegistrosPorRol(padron, 'ADMINISTRADOR').length, 4);

  const rh = filtrarRegistrosPorRol(padron, 'COORDINADOR RECURSOS HUMANOS');
  assert.deepEqual(rh.map(r => r.persona_id), ['00000000-0000-4000-8000-000000000003']);

  const escolar = filtrarRegistrosPorRol(padron, 'COORDINADOR CONTROL ESCOLAR');
  assert.deepEqual(escolar.map(r => r.persona_origen), ['ALUMNO']);

  const academico = filtrarRegistrosPorRol(padron, 'COORDINADOR ACADEMICO');
  assert.deepEqual(academico.map(r => r.persona_origen), ['DOCENTE']);
  assert.deepEqual(academico.map(r => r.persona_id), ['00000000-0000-4000-8000-000000000002']);

  const comunicacion = filtrarRegistrosPorRol(padron, 'STAFF COMUNICACION');
  assert.equal(comunicacion.length, 4);
  for (const r of comunicacion) {
    assert.equal(r.telefono, null);
    assert.equal(r.whatsapp_telefono, null);
    assert.equal(r.email, null);
    assert.equal(r.curp, null);
    assert.equal(r.envio, null);
    assert.equal(r.motivo_no_felicitar, null);
  }
});

test('validación y renderizado de plantillas aceptan solo variables institucionales', () => {
  assert.equal(validarPlantillaMensaje('¡Feliz cumpleaños, {nombre}! ({subtitulo})'), null);
  assert.ok(validarPlantillaMensaje('Corto'));
  assert.ok(validarPlantillaMensaje('Hola {telefono}, feliz día'));
  assert.equal(
    renderizarPlantilla('¡Feliz {fecha}, {nombre} ({subtitulo})!', {
      nombre_completo: 'María López',
      subtitulo: 'Psicología',
      clave: 'M01',
      fecha_celebracion: '2026-12-22',
    }),
    '¡Feliz 22 dic, María López (Psicología)!',
  );
});

test('normalización y enlace wa.me admiten formatos MX estándar y rechazan inválidos', () => {
  assert.equal(normalizarTelefonoMx('(55) 1234-5678'), '5512345678');
  assert.equal(normalizarTelefonoMx('+52 5512345678'), '5512345678');
  assert.equal(normalizarTelefonoMx('5215512345678'), '5512345678');
  assert.equal(normalizarTelefonoMx('12345'), null);
  assert.equal(
    construirEnlaceWhatsApp('55 1234 5678', '¡Feliz cumpleaños!'),
    'https://wa.me/525512345678?text=%C2%A1Feliz%20cumplea%C3%B1os!',
  );
  assert.equal(construirEnlaceWhatsApp('999', 'Hola'), null);
});

test('alcance DOCENTES en Telegram filtra exclusivamente docentes (incluye doble función) y excluye alumnos y administrativos', () => {
  const padron = [
    crearRegistro({ persona_origen: 'ALUMNO', persona_id: '00000000-0000-4000-8000-000000000011' }),
    crearRegistro({ persona_origen: 'DOCENTE', persona_id: '00000000-0000-4000-8000-000000000012', es_doble_funcion: false }),
    crearRegistro({ persona_origen: 'DOCENTE', persona_id: '00000000-0000-4000-8000-000000000013', es_doble_funcion: true }),
    crearRegistro({ persona_origen: 'ADMINISTRATIVO', persona_id: '00000000-0000-4000-8000-000000000014', es_doble_funcion: false }),
  ];

  assert.equal(esAlcanceTelegramValido('DOCENTES'), true);
  assert.equal(esAlcanceTelegramValido('CONTROL_ESCOLAR'), true);
  assert.equal(esAlcanceTelegramValido('ESCOLAR'), false);

  const soloDocentes = filtrarRegistrosPorAlcanceTelegram(padron, 'DOCENTES');
  assert.deepEqual(
    soloDocentes.map(r => r.persona_id),
    ['00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000013'],
  );

  // Matriz estricta de confirmación por alcance
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('DOCENTES', true, 'DOCENTE'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('DOCENTES', true, 'ALUMNO'), false);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('DOCENTES', true, 'ADMINISTRATIVO'), false);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('DOCENTES', false, 'DOCENTE'), false);

  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('CONTROL_ESCOLAR', true, 'ALUMNO'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('CONTROL_ESCOLAR', true, 'DOCENTE'), false);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('CONTROL_ESCOLAR', true, 'ADMINISTRATIVO'), false);

  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('RH', true, 'ADMINISTRATIVO'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('RH', true, 'DOCENTE'), false);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('RH', true, 'ALUMNO'), false);

  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('ACADEMICO', true, 'DOCENTE'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('ACADEMICO', true, 'ALUMNO'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('ACADEMICO', true, 'ADMINISTRATIVO'), false);

  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('ADMIN', true, 'ALUMNO'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('ADMIN', true, 'DOCENTE'), true);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('ADMIN', true, 'ADMINISTRATIVO'), true);

  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('COMUNICACION', true, 'ALUMNO'), false);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('COMUNICACION', true, 'DOCENTE'), false);
  assert.equal(puedeConfirmarEnvioEnAlcanceTelegram('COMUNICACION', true, 'ADMINISTRATIVO'), false);
});

test('callback_data de Telegram cumple formato y límite estricto de 64 bytes UTF-8', () => {
  const uuid = '00000000-0000-4000-8000-000000000099';
  const regex = /^env:(ALUMNO|DOCENTE|ADMINISTRATIVO):([0-9a-f-]{36}):(\d{4})$/;
  for (const origen of ['ALUMNO', 'DOCENTE', 'ADMINISTRATIVO'] as const) {
    const cb = construirCallbackEnvioTelegram(origen, uuid, 2026);
    assert.match(cb, regex);
    assert.ok(Buffer.byteLength(cb, 'utf8') <= 64, `${origen} excede 64 bytes: ${cb.length}`);
  }
  assert.equal(Buffer.byteLength(construirCallbackEnvioTelegram('ADMINISTRATIVO', uuid, 2026), 'utf8'), 60);
});

test('tieneVistaPreviaDiseno reconoce diseños alojados solo en Google Drive o legados en Storage', () => {
  assert.equal(tieneVistaPreviaDiseno(null), false);
  assert.equal(tieneVistaPreviaDiseno({ drive_file_id: null, storage_path: null }), false);
  assert.equal(tieneVistaPreviaDiseno({ drive_file_id: '1AbCdEfGhIjKlMnOpQrSt', storage_path: null }), true);
  assert.equal(tieneVistaPreviaDiseno({ drive_file_id: null, storage_path: '2026/ALUMNO/id.png' }), true);
});

test('formatearEtiquetaDiasCumpleanios distingue hoy, próximos, ayer y fechas pasadas (incl. años previos)', () => {
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(null), { texto: 'Sin fecha', tono: 'neutra' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(0), { texto: 'Hoy', tono: 'ok' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(1), { texto: 'En 1 día', tono: 'alerta' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(7), { texto: 'En 7 días', tono: 'alerta' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(20), { texto: 'En 20 días', tono: 'secundario' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(-1), { texto: 'Ayer', tono: 'neutra' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(-28), { texto: 'Hace 28 días', tono: 'secundario' });
  assert.deepEqual(formatearEtiquetaDiasCumpleanios(-393), { texto: 'Hace 393 días', tono: 'secundario' });
});

test('formatearFechaCumpleaniosTabla agrega el año solo cuando difiere del año actual', () => {
  assert.equal(formatearFechaCumpleaniosTabla(null, 2026, 2026), 'Sin fecha');
  assert.equal(formatearFechaCumpleaniosTabla('2026-12-29', 2026, 2026), '29 dic');
  assert.equal(formatearFechaCumpleaniosTabla('2025-12-01', 2025, 2026), '1 dic 2025');
  assert.equal(formatearFechaCumpleaniosTabla('2027-01-02', 2027, 2026), '2 ene 2027');
});

test('generarOpcionesAniosCumpleanios devuelve rango acotado descendente e incluye año seleccionado', () => {
  assert.deepEqual(generarOpcionesAniosCumpleanios(2026), [2027, 2026, 2025, 2024]);
  assert.deepEqual(generarOpcionesAniosCumpleanios(2026, 2022), [2027, 2026, 2025, 2024, 2022]);
  assert.deepEqual(generarOpcionesAniosCumpleanios(2026, 2026), [2027, 2026, 2025, 2024]);
});

test('ordenarRegistrosCumpleanios ordena cronológicamente cuando todos ya pasaron y soporta clic asc/desc', () => {
  const soloPasados = [
    crearRegistro({ nombre_completo: 'Jessica', fecha_celebracion: '2026-12-26', dias_restantes: -3 }),
    crearRegistro({ nombre_completo: 'Roberto', fecha_celebracion: '2026-12-10', dias_restantes: -19 }),
    crearRegistro({ nombre_completo: 'Berenice', fecha_celebracion: '2026-12-24', dias_restantes: -5 }),
    crearRegistro({ nombre_completo: 'Aline', fecha_celebracion: '2026-12-23', dias_restantes: -6 }),
  ];
  assert.deepEqual(
    ordenarRegistrosCumpleanios(soloPasados, 'inteligente').map(r => r.nombre_completo),
    ['Roberto', 'Aline', 'Berenice', 'Jessica'],
  );

  const mixto = [
    crearRegistro({ nombre_completo: 'Ayer', fecha_celebracion: '2026-12-28', dias_restantes: -1 }),
    crearRegistro({ nombre_completo: 'SinFecha', fecha_celebracion: null, dias_restantes: null }),
    crearRegistro({ nombre_completo: 'Inicio', fecha_celebracion: '2026-12-01', dias_restantes: -28 }),
    crearRegistro({ nombre_completo: 'Mañana', fecha_celebracion: '2026-12-30', dias_restantes: 1 }),
    crearRegistro({ nombre_completo: 'Hoy', fecha_celebracion: '2026-12-29', dias_restantes: 0 }),
  ];
  assert.deepEqual(
    ordenarRegistrosCumpleanios(mixto, 'inteligente').map(r => r.nombre_completo),
    ['Hoy', 'Mañana', 'Ayer', 'Inicio', 'SinFecha'],
  );
  assert.deepEqual(
    ordenarRegistrosCumpleanios(mixto, 'fecha_asc').map(r => r.nombre_completo),
    ['Inicio', 'Ayer', 'Hoy', 'Mañana', 'SinFecha'],
  );
  assert.deepEqual(
    ordenarRegistrosCumpleanios(mixto, 'fecha_desc').map(r => r.nombre_completo),
    ['Mañana', 'Hoy', 'Ayer', 'Inicio', 'SinFecha'],
  );
});
