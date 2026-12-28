import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULO
    || 'C:/Users/sopor/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright',
);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM
    || 'C:/Users/sopor/AppData/Local/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-win64/chrome-headless-shell.exe',
});

const raiz = path.resolve('.tmp-cumple-dist');
await mkdir('.tmp-cumple-capturas', { recursive: true });
const errores = [];

function contentType(archivo) {
  if (archivo.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (archivo.endsWith('.css')) return 'text/css; charset=utf-8';
  if (archivo.endsWith('.svg')) return 'image/svg+xml';
  if (archivo.endsWith('.png')) return 'image/png';
  if (archivo.endsWith('.jpg') || archivo.endsWith('.jpeg')) return 'image/jpeg';
  if (archivo.endsWith('.woff2')) return 'font/woff2';
  if (archivo.endsWith('.ttf')) return 'font/ttf';
  return 'text/html; charset=utf-8';
}

try {
  for (const ancho of [390, 820, 1440]) {
    for (const oscuro of [false, true]) {
      const page = await browser.newPage({ viewport: { width: ancho, height: 1000 } });
      page.on('pageerror', e => errores.push(`[${ancho}-${oscuro ? 'oscuro' : 'claro'}] ${e.message}`));
      await page.route('**/*', async route => {
        const u = new URL(route.request().url());
        if (u.hostname !== 'ensayo.invalid') return route.abort();
        const file = path.resolve(raiz, '.' + u.pathname);
        if (!file.startsWith(raiz + path.sep)) return route.abort();
        try {
          const body = await readFile(file);
          await route.fulfill({ body, contentType: contentType(file) });
        } catch {
          await route.fulfill({ status: 404, body: '' });
        }
      });

      await page.goto('https://ensayo.invalid/scripts/ensayoCumpleanios.html');
      await page.getByRole('heading', { name: /Ensayo visual aislado/ }).waitFor();

      if (oscuro) {
        await page.getByRole('button', { name: 'Tema oscuro' }).click();
      }

      const selector = page.getByLabel('Perfil de ensayo');

      // 1. ADMINISTRADOR: ve los 3 registros (alumno, docente doble función, administrativo puro)
      await selector.selectOption('ADMINISTRADOR');
      const overflowAdmin = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflowAdmin, false, `Overflow horizontal ADMIN ${ancho} ${oscuro ? 'oscuro' : 'claro'}`);
      if (ancho >= 900) {
        assert.equal(await page.getByRole('columnheader', { name: 'Envío' }).count(), 1);
      }

      // 2. STAFF COMUNICACION: sin botón Felicitar ni columna Envío
      await selector.selectOption('STAFF COMUNICACION');
      assert.equal(await page.getByRole('button', { name: /Felicitar/ }).count(), 0, 'STAFF COMUNICACION no debe ver Felicitar');
      assert.equal(await page.getByRole('columnheader', { name: 'Envío' }).count(), 0, 'STAFF COMUNICACION no debe ver columna Envío');
      const overflowCom = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflowCom, false, `Overflow horizontal COM ${ancho} ${oscuro ? 'oscuro' : 'claro'}`);

      // 3. COORDINADOR RECURSOS HUMANOS: solo administrativo puro (Elena Vargas Soto)
      await selector.selectOption('COORDINADOR RECURSOS HUMANOS');
      const textoRh = await page.locator('main').innerText();
      assert.equal(textoRh.includes('Elena Vargas Soto'), true, 'RH debe ver administrativo puro');
      assert.equal(textoRh.includes('Sofía Martínez Hernández'), false, 'RH no debe ver alumnos');
      assert.equal(textoRh.includes('Dr. Héctor Ramírez Ortega'), false, 'RH no debe ver docente con doble función');

      // Captura final en vista ADMINISTRADOR
      await selector.selectOption('ADMINISTRADOR');
      await page.screenshot({
        path: `.tmp-cumple-capturas/cumple-${ancho}-${oscuro ? 'oscuro' : 'claro'}.png`,
        fullPage: true,
      });
      await page.close();
    }
  }

  assert.equal(errores.length, 0, `Errores de página: ${errores.join(' | ')}`);
  console.log('OK: ensayo visual Cumpleaños verificado en 390/820/1440 px claro y oscuro sin errores ni desbordamiento.');
} finally {
  await browser.close();
}
