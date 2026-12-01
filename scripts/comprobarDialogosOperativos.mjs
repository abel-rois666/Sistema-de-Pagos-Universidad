import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULO || 'playwright');
const paginas = ['ensayoDialogosOperativos', 'ensayoCertificacionLote', 'ensayoCertificacion'];
const resultado = await build({
  define: { 'import.meta.env.VITE_SUPABASE_URL': '"https://ficticio.invalid"', 'import.meta.env.VITE_SUPABASE_ANON_KEY': '"ensayo"' },
  build: { write: false, minify: false, reportCompressedSize: false, target: 'esnext',
    rollupOptions: { input: paginas.map(pagina => `scripts/${pagina}.html`) } },
});
const archivos = new Map([resultado].flat().flatMap(salida => salida.output).map(archivo =>
  [`/${archivo.fileName}`, archivo.type === 'asset' ? archivo.source : archivo.code]));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM, headless: true });

const tipoContenido = ruta => ruta.endsWith('.css') ? 'text/css' : ruta.endsWith('.html') ? 'text/html' : 'application/javascript';
const cargar = (pagina, nombre, consulta = '') => pagina.goto(`https://ensayo.invalid/scripts/${nombre}.html?${consulta}`);
const colorLineal = x => (x /= 255, x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
const luminancia = css => css.match(/[\d.]+/g).slice(0, 3).reduce((total, x, indice) =>
  total + colorLineal(Number(x)) * [.2126, .7152, .0722][indice], 0);
const sinDesborde = async pagina => assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

try {
  for (const ancho of [390, 820, 1440]) for (const oscuro of [false, true]) {
    const pagina = await browser.newPage({ viewport: { width: ancho, height: 900 } });
    pagina.setDefaultTimeout(7000);
    await pagina.route('**/*', async ruta => {
      const url = new URL(ruta.request().url());
      if (url.origin !== 'https://ensayo.invalid') return ruta.abort();
      const archivo = archivos.get(url.pathname);
      return archivo ? ruta.fulfill({ body: archivo, contentType: tipoContenido(url.pathname) }) : ruta.fulfill({ status: 404 });
    });
    const tema = oscuro ? 'oscuro' : '';
    await cargar(pagina, paginas[0], tema);
    for (const nombre of ['Importar asignaturas', 'Importar recibos', 'Gestionar alumnos']) {
      const abrir = pagina.getByRole('button', { name: nombre, exact: true });
      await abrir.click();
      const dialogo = pagina.getByRole('dialog', { name: new RegExp(nombre, 'i') });
      await dialogo.waitFor();
      assert.ok(await dialogo.evaluate(nodo => nodo.contains(document.activeElement)), nombre);
      const cerrar = dialogo.getByRole('button', { name: /^Cerrar/ }).first();
      await cerrar.focus();
      await pagina.keyboard.press('Shift+Tab');
      assert.ok(await dialogo.evaluate(nodo => nodo.contains(document.activeElement)), nombre);
      await sinDesborde(pagina);
      if (nombre !== 'Gestionar alumnos') {
        const recibos = nombre === 'Importar recibos';
        if (recibos) {
          const archivo = dialogo.locator('input[type=file]');
          await archivo.evaluate(nodo => nodo.addEventListener('click', evento => {
            evento.preventDefault();
            nodo.dataset.activado = 'true';
          }, { once: true }));
          await dialogo.getByRole('button', { name: 'Seleccionar archivo CSV' }).press('Enter');
          assert.equal(await archivo.getAttribute('data-activado'), 'true');
          await archivo.setInputFiles({ name: 'ensayo.csv', mimeType: 'text/csv',
            buffer: Buffer.from('NOMBRE DEL ALUMNO,Nº RECIBO\nPERSONA FICTICIA,0001') });
          await dialogo.getByText('PERSONA FICTICIA', { exact: true }).waitFor();
          assert.equal(await dialogo.getByRole('button', { name: /^Importar \d/ }).isDisabled(), true);
        } else {
          await dialogo.locator('input[type=file]').setInputFiles({ name: 'ensayo.csv', mimeType: 'text/csv',
            buffer: Buffer.from('clave,nombre,creditos,clasificacion,periodo\n001,Historia,2,Obligatoria,1') });
          await dialogo.getByRole('region', { name: 'Tabla de asignaturas del archivo' }).waitFor();
          await dialogo.getByRole('cell', { name: '001', exact: true }).waitFor();
        }
        await pagina.waitForFunction(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
        await pagina.keyboard.press('Escape');
        const confirmar = pagina.getByRole('dialog', { name: 'Descartar la importación' });
        await confirmar.getByRole('button', { name: 'Continuar revisando' }).click();
        assert.equal(await dialogo.isVisible(), true);
        await cerrar.click();
        await confirmar.getByRole('button', { name: 'Descartar y salir' }).click();
      } else await pagina.keyboard.press('Escape');
      await dialogo.waitFor({ state: 'hidden' });
      assert.equal(await abrir.evaluate(nodo => document.activeElement === nodo), true, nombre);
    }
    const buscar = pagina.getByRole('textbox', { name: 'Buscar asignaturas' });
    await buscar.fill('ingles');
    await pagina.getByRole('checkbox', { name: /Inglés/ }).check();
    await pagina.getByRole('button', { name: 'Limpiar búsqueda' }).click();
    assert.equal(await buscar.evaluate(nodo => document.activeElement === nodo), true);
    assert.equal(await pagina.getByRole('checkbox', { name: /Historia/ }).isChecked(), true);
    const horario = pagina.getByRole('region', { name: 'Horario de Grupo G1' });
    await horario.focus();
    if (ancho === 390) {
      await pagina.keyboard.press('ArrowRight');
      await pagina.waitForFunction(() => document.activeElement.scrollLeft > 0);
    }
    const colores = await horario.evaluate(nodo => {
      const fondo = getComputedStyle(nodo.closest('article')).backgroundColor;
      return Array.from(nodo.querySelectorAll('th, td')).map(celda => {
        const estilo = getComputedStyle(celda);
        return [estilo.color, estilo.backgroundColor === 'rgba(0, 0, 0, 0)' ? fondo : estilo.backgroundColor];
      });
    });
    for (const [texto, fondo] of colores) {
      const a = luminancia(texto), b = luminancia(fondo);
      assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5, `Horario ${ancho} ${tema}`);
    }
    await sinDesborde(pagina);
    await cargar(pagina, paginas[1]);
    if (oscuro) await pagina.getByRole('button', { name: 'Cambiar tema' }).click();
    const tabla = pagina.getByRole('region', { name: 'Fichas pendientes por asociar' });
    const casilla = tabla.getByRole('checkbox', { name: /seleccionar las disponibles de esta página/i });
    const ficha = tabla.getByRole('checkbox', { name: /FICTICIA 02/ });
    await ficha.check();
    assert.equal(await casilla.evaluate(nodo => nodo.indeterminate), true);
    await pagina.getByRole('button', { name: 'Siguiente' }).click();
    await tabla.getByRole('checkbox', { name: /FICTICIA 27/ }).waitFor();
    await pagina.getByRole('button', { name: 'Anterior' }).click();
    await ficha.waitFor();
    assert.equal(await ficha.isChecked(), true);
    assert.equal(await casilla.evaluate(nodo => nodo.indeterminate), true);
    await casilla.check();
    assert.equal(await casilla.evaluate(nodo => nodo.indeterminate), false);
    await sinDesborde(pagina);
    await cargar(pagina, paginas[2], `asociacion&control-escolar&${tema}`);
    await pagina.getByRole('heading', { name: 'Certificación', exact: true }).waitFor();
    assert.equal(await pagina.locator('[data-editar-certificacion]').count(), 0);
    assert.equal(await pagina.getByRole('button', { name: 'Iniciar registro' }).count(), 0);
    await cargar(pagina, paginas[2], `asociacion&fallo&${tema}`);
    await pagina.getByText('Consulta rechazada (ficticio)', { exact: false }).waitFor();
    await pagina.getByRole('button', { name: 'Restablecer conexión ficticia' }).click();
    await pagina.getByRole('button', { name: 'Reintentar' }).click();
    await pagina.getByRole('heading', { name: 'Certificación', exact: true }).waitFor();
    console.log(`${ancho} px · ${oscuro ? 'oscuro' : 'claro'} · comprobado`);
    await pagina.close();
  }
} finally {
  await browser.close();
}
