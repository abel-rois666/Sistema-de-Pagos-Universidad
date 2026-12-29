import {createRequire} from 'node:module';import {readFile,mkdir} from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULO||'C:/Users/sopor/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const b=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM||'C:/Users/sopor/AppData/Local/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-win64/chrome-headless-shell.exe'}),raiz=path.resolve('.tmp-areas-dist');await mkdir('.tmp-areas-capturas',{recursive:true});const errores=[];
try{for(const rol of ['COORDINADOR RECURSOS HUMANOS','COORDINADOR FINANCIERO','CAJERO'])for(const width of [390,820,1440])for(const dark of [false,true]){
 const p=await b.newPage({viewport:{width,height:1000}});p.on('pageerror',e=>errores.push(e.message));await p.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='ensayo.invalid')return r.abort();const f=path.resolve(raiz,'.'+u.pathname);if(!f.startsWith(raiz+path.sep))return r.abort();try{await r.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html'});}catch{await r.fulfill({status:404,body:''});}});
 await p.goto(`https://ensayo.invalid/scripts/ensayoIniciosAreas.html?rol=${encodeURIComponent(rol)}${dark?'&oscuro':''}`);
 const rh=rol.includes('HUMANOS');await p.getByRole('heading',{name:rh?'Recursos Humanos':'Control Financiero',exact:true,level:1}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('dark')),dark);
 if(width>=640){await p.getByRole('button',{name:'Mantener barra lateral abierta'}).click();await p.waitForFunction(()=>document.querySelector('aside')?.getBoundingClientRect().width>=250);await p.locator('aside').getByRole('link',{name:rh?'Personal administrativo':'Consultar recibos',exact:true}).waitFor();}
 else{await p.getByRole('button',{name:rh?'Recursos Humanos':'Control Financiero',exact:true}).click();await p.getByRole('dialog').waitFor();assert.equal(await p.getByRole('dialog').getByRole('link',{name:/^Inicio/}).count(),0);assert.equal(await p.getByRole('dialog').getByRole('link',{name:rh?'Inicio de Recursos Humanos':'Inicio financiero',exact:true}).count(),0);await p.getByRole('button',{name:'Cerrar menú',exact:true}).click();}
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if(width>=640)assert.equal(await p.locator('aside a[aria-current]').evaluateAll(es=>es.some(e=>e.scrollWidth>e.clientWidth+1)),false);
 await p.waitForFunction(()=>[...document.querySelectorAll('main [style]')].every(e=>Number(getComputedStyle(e).opacity)>=0.99));
 await p.screenshot({path:`.tmp-areas-capturas/${rh?'rh':rol==='CAJERO'?'caja':'financiero'}-${width}-${dark?'oscuro':'claro'}.png`});
 if(rh){await p.getByRole('link',{name:/Evaluaciones y resultados NOM-035/}).last().click();await p.getByRole('navigation',{name:'Opciones NOM-035'}).waitFor();await p.getByRole('button',{name:'Planes de acción',exact:true}).click();await p.getByRole('button',{name:'Volver al inicio',exact:true}).click();await p.getByRole('heading',{name:'Recursos Humanos',exact:true}).first().waitFor();}
 if(rol==='CAJERO'){if(width>=640)assert.equal(await p.locator('aside').getByRole('link',{name:'Pagos y adeudos por alumno',exact:true}).count(),0);}
 await p.close();
}
for(const width of [390,820,1440])for(const dark of [false,true]){
 const p=await b.newPage({viewport:{width,height:1000}});
 p.on('pageerror',e=>errores.push(e.message));
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.hostname!=='ensayo.invalid')return r.abort();
  const f=path.resolve(raiz,'.'+u.pathname);if(!f.startsWith(raiz+path.sep))return r.abort();
  try{await r.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html'});}
  catch{await r.fulfill({status:404,body:''});}
 });
 const url=`https://ensayo.invalid/scripts/ensayoIniciosAreas.html?rol=COORDINADOR%20ACADEMICO${dark?'&oscuro':''}`;
 await p.goto(url);
 const panel=p.getByRole('region',{name:'Control Académico',exact:true});
 await p.getByRole('heading',{name:'Control Académico',exact:true,level:1}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 const principales=[['Gestión de alumnos','/alumnos'],['Horarios','/horarios'],['Calendarios académicos','/calendarios'],['Planes de estudio','/planes-estudio']];
 for(const [nombre,ruta] of principales){const acceso=panel.getByRole('link',{name:new RegExp(`^${nombre}`,'i')});await acceso.waitFor();assert.equal(await acceso.getAttribute('href'),ruta);}
 await panel.getByRole('button',{name:'Mostrar 2 funciones más'}).click();
 for(const nombre of ['Grupos','Calificaciones','Docentes','Reportes Académicos']) await panel.getByRole('link',{name:new RegExp(`^${nombre}`,'i')}).waitFor();
 assert.equal(await p.getByRole('link',{name:/Estadística 911/}).count(),0);
 const busqueda=p.getByRole('searchbox');await busqueda.fill('911');await p.getByText('Sin coincidencias').waitFor();await busqueda.fill('');

 if(width>=640){
  await p.getByRole('button',{name:'Mantener barra lateral abierta'}).click();
  await p.waitForFunction(()=>document.querySelector('aside')?.getBoundingClientRect().width>=250);
  const academico=p.locator('aside').getByRole('link',{name:'Control Académico',exact:true});
  if((await academico.getAttribute('aria-expanded'))!=='true')await academico.click();
  const alumnos=p.locator('aside').getByRole('link',{name:'Gestión de alumnos',exact:true});
  await alumnos.waitFor();
  await p.locator('aside').getByRole('link',{name:'Horarios',exact:true}).waitFor();
  assert.equal(await p.locator('aside').getByRole('link',{name:'Control Escolar',exact:true}).count(),0);
  await alumnos.click();
  await alumnos.and(p.locator('[aria-current="page"]')).waitFor();
 }else{
  await p.getByRole('button',{name:'Control Académico',exact:true}).click();
  const menu=p.getByRole('dialog',{name:'Control Académico'});
  await menu.getByRole('link',{name:'Horarios',exact:true}).waitFor();
  await menu.getByRole('link',{name:'Gestión de alumnos',exact:true}).click();
 }
 await p.getByRole('heading',{name:'Gestión de alumnos',exact:true,level:1}).waitFor();
 assert.equal(await p.getByRole('button',{name:/Nuevo alumno|Herramientas|Acciones de /}).count(),0);
 assert.equal(await p.getByRole('checkbox',{name:/Seleccionar/}).count(),0);
 await p.getByRole('button',{name:'Ver ficha',exact:true}).click();
 await p.getByRole('heading',{name:'Ficha de ensayo: alumno-ficticio'}).waitFor();

 await p.goto(`${url}&ruta=/calendarios`);
 await p.getByRole('button',{name:/Calendario de ensayo/}).click();
 await p.getByRole('heading',{name:'Datos del calendario'}).waitFor();
 await p.getByText('Actividad de ensayo',{exact:true}).waitFor();
 await p.getByText('Programa de ensayo',{exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:/Nuevo calendario|Guardar calendario|Añadir evento|Eliminar Actividad|^Actividad de ensayo/}).count(),0);
 assert.equal(await p.getByRole('textbox',{name:'Nombre',exact:true}).count(),0);
 await p.getByRole('button',{name:'Un mes',exact:true}).click();
 await p.getByRole('button',{name:'Mes siguiente',exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await p.screenshot({path:`.tmp-areas-capturas/calendario-academica-${width}-${dark?'oscuro':'claro'}.png`});

 await p.goto(`${url}&ruta=/control-escolar`);
 await p.getByRole('heading',{name:'Control Académico',exact:true,level:1}).waitFor();

 await p.goto(`${url}&ruta=/estadistica-911`);
 await p.getByRole('heading',{name:'Tu perfil no tiene acceso a esta sección'}).waitFor();
 await p.close();
}
assert.deepEqual(errores,[]);console.log('RH, Coordinación Financiera, Caja y Coordinación Académica: inicio, navegación y consulta escolar en móvil/tableta/escritorio y ambos temas. Sin red real.');}finally{await b.close();}
