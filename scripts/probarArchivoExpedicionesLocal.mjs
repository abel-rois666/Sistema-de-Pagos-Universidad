import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';

const bin = process.env.POSTGRES_BIN_LOCAL || 'C:/Program Files/PostgreSQL/18/bin';
const puerto = '56530';
const raiz = realpathSync(tmpdir());
const directorio = mkdtempSync(join(raiz, 'codex-prueba-archivo-expediciones-'));
let servidor;

function ejecutar(nombre, args, input) {
  const resultado = spawnSync(join(bin, `${nombre}.exe`), args, {
    input, encoding: 'utf8', windowsHide: true, timeout: 45000,
    env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
  });
  if (resultado.error || resultado.status !== 0) throw resultado.error || new Error(resultado.stderr || resultado.stdout);
  return resultado.stdout.trim();
}

function sql(consulta) {
  return ejecutar('psql', ['-qXAt', '-w', '-v', 'ON_ERROR_STOP=1',
    `host=127.0.0.1 hostaddr=127.0.0.1 port=${puerto} user=postgres dbname=postgres connect_timeout=3 sslmode=disable`,
    '-f', '-'], consulta);
}

const uuid = numero => `00000000-0000-0000-0000-${String(numero).padStart(12, '0')}`;
const codigo = numero => `97d176ed-f890-46ac-873f-0f397c42802${numero}`;
const actor = numero => `set role authenticated; set "request.jwt.claim.sub" = '${uuid(numero)}';`;
const reserva = (token, programa = 11) => `select reservar_archivo_expedicion('${token}','${uuid(programa)}');`;
const emitir = (token, programa = 11) => `select vigente from emitir_documento_academico_archivado(
  '${token}','${uuid(21)}','${uuid(programa)}','ESTANDAR','CO-001',(now() at time zone 'America/Mexico_City')::date);`;
const permiso = (token, programa = 11) => `select autorizar_reimpresion_expedicion('${token}','${uuid(programa)}');`;
const validar = token => `set role anon; select row_to_json(r) from validar_expedicion_academica('${token}') r;`;
const bucket = 'expediciones-academicas';

try {
  ejecutar('initdb', ['-D', directorio, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale', '--no-sync']);
  const log = openSync(join(directorio, 'postgres.log'), 'w');
  try {
    servidor = spawn(join(bin, 'postgres.exe'), ['-D', directorio, '-h', '127.0.0.1', '-p', puerto], {
      windowsHide: true, stdio: ['ignore', log, log],
    });
    await once(servidor, 'spawn');
  } finally { closeSync(log); }
  let disponible = false;
  for (let intento = 0; intento < 25 && servidor.exitCode === null && !disponible; intento++) {
    try {
      ejecutar('pg_isready', ['-h', '127.0.0.1', '-p', puerto, '-t', '1']);
      disponible = true;
    } catch { await esperar(350); }
  }
  assert.ok(disponible, 'PostgreSQL local no inició.');
  assert.equal(realpathSync(sql('show data_directory;')), realpathSync(directorio), 'El puerto debe corresponder al clúster ficticio.');
  sql(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    create table public.usuarios(auth_id uuid primary key, activo boolean, rol text);
    insert into public.usuarios values
      ('${uuid(1)}',true,'COORDINADOR CONTROL ESCOLAR'),
      ('${uuid(2)}',false,'ADMINISTRADOR'),
      ('${uuid(3)}',true,'ALUMNO');
    create table public.alumnos(id uuid primary key, nombre_completo text, matricula text);
    insert into public.alumnos values ('${uuid(21)}','Estudiante ficticio','CUOM-001'), ('${uuid(22)}','Otro estudiante','CUOM-002');
    create table public.carreras(id uuid primary key, nombre text);
    insert into public.carreras values ('${uuid(41)}','Pedagogía'), ('${uuid(42)}','Administración');
    create table public.planes_estudio(id uuid primary key, carrera_id uuid);
    insert into public.planes_estudio values ('${uuid(31)}','${uuid(41)}'), ('${uuid(32)}','${uuid(42)}');
    create table public.alumno_programas(id uuid primary key, alumno_id uuid, estatus text, plan_id uuid);
    insert into public.alumno_programas values
      ('${uuid(11)}','${uuid(21)}','CURSANDO','${uuid(31)}'), ('${uuid(12)}','${uuid(22)}','EGRESADO','${uuid(32)}');
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text not null, name text not null, primary key (bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
    create policy otra_politica on storage.objects for all to anon, authenticated using (true) with check (true);
  `);
  for (const ruta of [
    'supabase/migrations/20261208120000_expediciones_documentos_academicos.sql',
    'supabase/migrations/20261209120000_archivo_temporal_expediciones_academicas.sql',
    'supabase/migrations/20261209130000_verificacion_publica_protegida.sql',
  ]) sql(readFileSync(ruta, 'utf8'));

  const archivado = codigo(4), anterior = codigo(5), abandonado = codigo(6);
  assert.equal(sql(`select public from storage.buckets where id = '${bucket}';`), 'f');
  assert.equal(sql(actor(1) + reserva(archivado)), 'f');
  assert.throws(() => sql(actor(3) + reserva(codigo(7))), /no puede archivar/);
  assert.throws(() => sql(actor(2) + reserva(codigo(7))), /no puede archivar/);
  assert.throws(() => sql(actor(1) + reserva(archivado, 12)), /reserva ya no está disponible/);
  assert.throws(() => sql(actor(1) + emitir(archivado)), /PDF todavía no está archivado/);
  assert.equal(sql(validar(archivado)), '');
  assert.throws(() => sql(actor(1) + `insert into storage.objects values ('${bucket}','${archivado}.pdf');`), /row-level security/);
  // En esta base ficticia, insertar la fila simula una subida confirmada por la API de Storage.
  sql(`set role service_role; insert into storage.objects values ('${bucket}','${archivado}.pdf');`);
  assert.equal(sql(actor(1) + 'select count(*) from storage.objects;'), '0');
  assert.equal(sql('set role anon; select count(*) from storage.objects;'), '0');
  assert.equal(sql(actor(1) + emitir(archivado)), 't');
  assert.equal(sql(actor(1) + reserva(archivado)), 't');
  const vigenciaArchivo = sql(`select vence_en from archivos_expediciones_academicas where codigo = '${archivado}';`);
  assert.equal(sql(`select extract(epoch from vence_en-archivado_en) = 2592000
    from archivos_expediciones_academicas where codigo = '${archivado}';`), 't');
  assert.equal(sql(actor(1) + emitir(archivado)), 't');
  assert.equal(sql(`select vence_en from archivos_expediciones_academicas where codigo = '${archivado}';`), vigenciaArchivo);
  assert.equal(sql(`select count(*) from documentos_academicos_emitidos where codigo = '${archivado}';`), '1');
  assert.equal(sql(actor(1) + permiso(archivado)), 't');
  assert.equal(sql(actor(1) + permiso(archivado, 12)), 'f');
  assert.equal(sql(actor(3) + permiso(archivado)), 'f');
  assert.throws(() => sql('set role anon; ' + permiso(archivado)), /permission denied/);
  assert.throws(() => sql(actor(1) + 'select * from tomar_archivos_expedicion_vencidos();'), /permission denied/);
  assert.equal(sql(actor(1) + `select archivo_hasta from listar_expediciones_con_archivo('${uuid(11)}',1);`), vigenciaArchivo);
  sql(actor(1) + `select * from emitir_documento_academico('${anterior}','${uuid(21)}','${uuid(11)}',
    'ESTANDAR',null,(now() at time zone 'America/Mexico_City')::date);`);
  assert.throws(() => sql(actor(1) + reserva(anterior)), /reserva ya no está disponible/);
  assert.equal(sql(actor(1) + `select archivo_hasta is null from listar_expediciones_con_archivo('${uuid(11)}',1)
    where codigo = '${anterior}';`), 't');
  sql(actor(1) + reserva(abandonado));
  sql(`update archivos_expediciones_academicas set vence_en = now() - interval '1 second' where codigo in ('${archivado}','${abandonado}');`);
  assert.equal(sql(actor(1) + permiso(archivado)), 'f');
  const lote = sql('set role service_role; select codigo from tomar_archivos_expedicion_vencidos();');
  assert.deepEqual(new Set(lote.split(/\r?\n/)), new Set([archivado, abandonado]));
  const confirmar = `set role service_role; select confirmar_purga_archivos_expedicion(
    array['${archivado}'::uuid,'${abandonado}'::uuid]);`;
  assert.equal(sql(confirmar), '1', 'Una reserva sin PDF se puede retirar. Un objeto aún presente se conserva para reintento.');
  // La eliminación SQL simula en este clúster desechable el resultado de la API de Storage.
  sql(`set role service_role; delete from storage.objects where bucket_id = '${bucket}' and name = '${archivado}.pdf';`);
  assert.equal(sql(confirmar), '1');
  assert.equal(sql(confirmar), '0');
  assert.equal(sql('select count(*) from archivos_expediciones_academicas;'), '0');
  assert.deepEqual(Object.keys(JSON.parse(sql(validar(archivado)))).sort(), ['fecha_expedicion', 'folio', 'tipo', 'vigente']);
  assert.equal(JSON.parse(sql(validar(archivado))).vigente, true);
  sql(actor(1) + `select revocar_expedicion_academica('${archivado}','${uuid(11)}','Motivo ficticio');`);
  assert.equal(JSON.parse(sql(validar(archivado))).vigente, false);
  assert.throws(() => sql(actor(1) + reserva(archivado)), /reserva ya no está disponible/);

  sql(`
    create schema vault;
    create table vault.decrypted_secrets(name text primary key, decrypted_secret text);
    insert into vault.decrypted_secrets values
      ('expediciones_proyecto_url','https://ensayoficticio.supabase.co'),
      ('expediciones_cron_secret',repeat('x',32));
    create schema cron;
    create table cron.job(name text primary key, horario text, comando text);
    create function cron.schedule(p_nombre text, p_horario text, p_comando text)
      returns integer language sql as $$
        insert into cron.job values (p_nombre,p_horario,p_comando)
        on conflict (name) do update set horario = excluded.horario, comando = excluded.comando returning 1;
      $$;
    create schema net;
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
      returns boolean language sql as $$
        select url = 'https://ensayoficticio.supabase.co/functions/v1/archivos-expediciones'
          and headers->>'x-expediciones-cron' = repeat('x',32)
          and body->>'accion' = 'depurar' and timeout_milliseconds = 90000;
      $$;
  `);
  const programador = readFileSync('supabase/operaciones/programar_depuracion_expediciones.sql', 'utf8');
  sql(programador);
  sql(programador);
  assert.equal(sql('select count(*) from cron.job;'), '1');
  assert.equal(sql('select horario from cron.job;'), '30 9 * * *');
  const comando = sql('select comando from cron.job;');
  assert.ok(!comando.includes('x'.repeat(32)));
  assert.equal(sql(comando), 't');

  const publicable = codigo(8);
  sql(actor(1) + reserva(publicable));
  sql(`set role service_role; insert into storage.objects values ('${bucket}','${publicable}.pdf');`);
  const identidad = { nombre_completo: 'Estudiante ficticio', matricula: 'CUOM-001', licenciatura: 'Pedagogía' };
  const emitirPublicable = datos => `select vigente from emitir_documento_academico_publicable(
    '${publicable}','${uuid(21)}','${uuid(11)}','ESTANDAR','FOLIO-MANUAL',
    (now() at time zone 'America/Mexico_City')::date,'${JSON.stringify(datos)}'::jsonb);`;
  const consultaProtegida = token => `select row_to_json(r) from consultar_expedicion_academica_protegida('${token}') r;`;
  assert.throws(() => sql(actor(1) + emitirPublicable({ ...identidad, licenciatura: 'Otra carrera' })), /datos del alumno o del programa cambiaron/);
  assert.equal(sql(validar(publicable)), '', 'Un cotejo fallido revierte la expedición.');
  assert.equal(sql(actor(1) + emitirPublicable(identidad)), 't');
  sql(`update public.alumnos set nombre_completo = 'Nombre posterior' where id = '${uuid(21)}';`);
  assert.equal(sql(actor(1) + emitirPublicable(identidad)), 't');
  const nuevo = JSON.parse(sql('set role service_role; ' + consultaProtegida(publicable)));
  assert.deepEqual(Object.keys(nuevo).sort(), ['fecha_expedicion', 'folio', 'licenciatura', 'matricula', 'nombre_completo', 'tipo', 'vigente']);
  assert.deepEqual({ nombre_completo: nuevo.nombre_completo, matricula: nuevo.matricula, licenciatura: nuevo.licenciatura }, identidad);
  assert.equal(nuevo.folio, 'FOLIO-MANUAL');
  const previo = JSON.parse(sql('set role service_role; ' + consultaProtegida(anterior)));
  assert.equal(previo.vigente, true);
  assert.equal(previo.nombre_completo, null);
  assert.throws(() => sql('set role anon; ' + consultaProtegida(publicable)), /permission denied/);
  assert.throws(() => sql(actor(1) + consultaProtegida(publicable)), /permission denied/);
  assert.throws(() => sql(actor(1) + 'select * from documentos_academicos_identificacion;'), /permission denied/);
  assert.deepEqual(Object.keys(JSON.parse(sql(validar(publicable)))).sort(), ['fecha_expedicion', 'folio', 'tipo', 'vigente']);
  sql(readFileSync('supabase/operaciones/cerrar_consulta_directa_expediciones.sql', 'utf8'));
  assert.throws(() => sql(validar(publicable)), /permission denied/);
  assert.throws(() => sql(actor(1) + `select * from validar_expedicion_academica('${publicable}');`), /permission denied/);
  assert.deepEqual(JSON.parse(sql('set role service_role; ' + consultaProtegida(publicable))), nuevo);
  console.log('Archivo temporal y verificación protegida comprobados en PostgreSQL local con Storage simulado.');
} finally {
  if (servidor?.pid && servidor.exitCode === null) {
    const fin = once(servidor, 'exit');
    try { ejecutar('pg_ctl', ['-D', directorio, '-w', '-t', '10', '-m', 'fast', 'stop']); }
    catch { servidor.kill(); }
    await fin;
  }
  const destino = realpathSync(directorio);
  if (dirname(destino) === raiz && relative(raiz, destino).startsWith('codex-prueba-archivo-expediciones-')) {
    rmSync(destino, { recursive: true, force: true, maxRetries: 3 });
  }
}
