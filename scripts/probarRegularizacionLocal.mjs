import { closeSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const postgres = process.env.POSTGRES_BIN_LOCAL || 'C:/Program Files/PostgreSQL/18/bin';
const puerto = 55476;
const raiz = realpathSync(tmpdir());
const directorio = mkdtempSync(join(raiz, 'codex-regularizacion-'));
let servidor;

function ejecutar(nombre, args, input) {
  const resultado = spawnSync(join(postgres, `${nombre}.exe`), args, {
    input, encoding: 'utf8', windowsHide: true, maxBuffer: 2e6, timeout: 45000,
    env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
  });
  if (resultado.error) throw resultado.error;
  if (resultado.status !== 0) throw new Error(resultado.stderr || resultado.stdout);
  if (resultado.stderr) process.stderr.write(resultado.stderr);
  return resultado.stdout;
}

function sql(base, texto) {
  return ejecutar('psql', ['-X', '-w', '-At', '-v', 'ON_ERROR_STOP=1',
    `host=127.0.0.1 hostaddr=127.0.0.1 port=${puerto} user=postgres dbname=${base} connect_timeout=5 sslmode=disable`,
    '-f', '-'], texto);
}

function leer(ruta) {
  return readFileSync(ruta, 'utf8');
}

const schema = leer('db_schema.sql');
function tabla(nombre) {
  const inicio = schema.indexOf(`CREATE TABLE IF NOT EXISTS public.${nombre} (`);
  const final = schema.indexOf('\n);', inicio);
  if (inicio < 0 || final < 0) throw new Error(`Falta la tabla ${nombre} en el esquema de referencia.`);
  return schema.slice(inicio, final + 3);
}

try {
  ejecutar('initdb', ['-D', directorio, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale', '--no-sync']);
  const archivoLog = join(directorio, 'server.log');
  const log = openSync(archivoLog, 'w');
  try {
    servidor = spawn(join(postgres,'postgres.exe'), ['-D', directorio, '-h', '127.0.0.1', '-p', String(puerto)], {
      windowsHide: true, stdio: ['ignore', log, log],
    });
    await once(servidor, 'spawn');
  } finally {
    closeSync(log);
  }
  let disponible = false;
  for (let intento = 0; intento < 25 && servidor.exitCode === null; intento++) {
    const r = spawnSync(join(postgres,'pg_isready.exe'), ['-h','127.0.0.1','-p',String(puerto),'-t','1'], {
      windowsHide: true, timeout: 2000, stdio: 'ignore',
    });
    if (r.status === 0) {
      disponible = true;
      break;
    }
    await setTimeout(350);
  }
  if (!disponible) throw new Error(`PostgreSQL local no inició.\n${leer(archivoLog)}`);
  const configurado = sql('postgres', 'show data_directory;').trim();
  if (realpathSync(configurado) !== realpathSync(directorio)) throw new Error('El puerto no corresponde al servidor ficticio recién creado.');
  sql('postgres', 'create database ensayo_titulacion;');
  sql('ensayo_titulacion', leer('scripts/tests/requisitosTitulacion.base.local.sql').replaceAll('55449', String(puerto)));
  sql('ensayo_titulacion', `
    create role service_role;
    create table docentes(id uuid primary key);
    alter table alumnos add column grado_actual text, add column turno text, add column estatus text,
      add column kardex_sincronizado boolean, add column kardex_sincronizado_at timestamptz;
    alter table usuarios add column docente_id uuid;
    alter table alumno_programas add column es_vigente boolean, add column fecha_inscripcion date,
      alter column id set default gen_random_uuid(), add unique (alumno_id,plan_id);
    alter table ciclos_escolares add column fecha_inicio date, add column fecha_termino date;
    alter table planes_estudio add column nombre text, add column clave_legado text;
    alter table asignaturas add column clave_legado text;
    drop table inscripciones_academicas;
    ${tabla('grupos')}
    ${tabla('docentes_grupos_asignaturas')}
    ${tabla('alumnos_grupos')}
    create unique index on alumnos_grupos(alumno_id,grupo_id,asignatura_id);
    ${tabla('inscripciones_academicas')}
    alter table inscripciones_academicas add constraint inscripciones_academicas_alumno_asignatura_ciclo_key
      unique (alumno_id,asignatura_id,ciclo_id);
    create table operaciones_academicas_auditoria(actor uuid, operacion text, entidad_id uuid, antes jsonb, despues jsonb);
    create function get_my_rol() returns text language sql stable as $$select rol from usuarios where auth_id=auth.uid()$$;
    create function academico_usuario_activo_v1() returns boolean language sql stable as
      $$select exists(select 1 from usuarios where auth_id=auth.uid() and activo)$$;
  `);
  const base = leer('supabase/migrations/20261110100000_titulacion_por_programa.sql');
  const inicio = base.indexOf('create function public.titulacion_guardar_v1(');
  const fin = base.indexOf('to authenticated;',base.indexOf('grant execute on function public.titulacion_guardar_v1(',inicio)) + 'to authenticated;'.length;
  if (inicio < 0 || fin <= inicio) throw new Error('Falta la definición base de Titulación.');
  for (const texto of [
    base.slice(inicio, fin),
    leer('supabase/migrations/20261118150000_requisitos_titulacion_por_programa.sql'),
    leer('supabase/migrations/20261201120000_intentos_calificaciones.sql'),
    leer('supabase/migrations/20261201121000_captura_ordinaria_con_intentos.sql'),
    leer('supabase/migrations/20261201122000_importar_kardex_con_intentos.sql'),
    leer('supabase/migrations/20261201123000_titulacion_ingles_asignado.sql'),
    leer('supabase/migrations/20261201124000_regularizacion_aislar_intentos_por_ciclo.sql'),
    leer('supabase/migrations/20261201125000_regularizacion_omitir_extraordinarios_vacios.sql'),
    leer('supabase/migrations/20261201130000_regularizacion_ciclo_extraordinario.sql'),
    leer('supabase/migrations/20261202100000_titulacion_ingles_carga_individual.sql'),
    leer('supabase/migrations/20261215120000_titulacion_folios_factura_alfanumericos.sql'),
    leer('scripts/tests/regularizacionAcademica.casos.local.sql'),
  ]) sql('ensayo_titulacion', texto);
  console.log('Ensayo de regularización, importación e Inglés aprobado con datos ficticios.');
} finally {
  if (servidor?.pid && servidor.exitCode === null) {
    const salida = once(servidor, 'exit');
    try {
      ejecutar('pg_ctl', ['-D', directorio, '-w', '-t', '10', '-m', 'fast', 'stop']);
    } catch {
      servidor.kill();
    }
    await salida;
  }
  const destino = realpathSync(directorio);
  if (dirname(destino) === raiz && relative(raiz, destino).startsWith('codex-regularizacion-')) {
    rmSync(destino, { recursive: true, force: true, maxRetries: 3 });
  }
}
