// Prueba de punta a punta: el app real en Chromium (tamaño de teléfono) contra el servidor real sobre el emulador.
// Correr: node pruebas/app.test.js   (necesita playwright y Chrome)
'use strict';
const assert = require('assert'), path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const { levantar } = require('./local');
const FOTOS = process.env.FOTOS || path.join(__dirname, 'fotos'); const CAP = process.env.CAPTURAS || '';
let pasos = 0; const paso = t => { pasos++; console.log('  ✓ ' + t); };
const espera = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const { E, srv, url } = await levantar({});
  const ia = { vehiculo: { chapa: 'BFGH921', tipo: 'camioneta', descripcion: 'Toyota Hilux blanca', personas_visibles: 2, confianza: 'alta' }, ci: { tipo_documento: 'cedula_py', numero: '4123456', nombres: 'JUAN CARLOS', apellidos: 'PEREZ GOMEZ', nacimiento: '1990-05-17', vencimiento: '2031-01-01', confianza: 'alta' } };
  E.fetch = (u, o, reg) => { if (/anthropic/.test(u)) { const t = reg.cuerpo.messages[0].content[1].text; return { code: 200, body: { content: [{ type: 'text', text: JSON.stringify(ia[/documento de identidad/.test(t) ? 'ci' : 'vehiculo']) }] } }; } return { code: 200, body: { messages: [{ id: 'wamid.x' }] } }; };
  E.props.ANTHROPIC_API_KEY = 'sk-prueba';
  E.ejecutar('instalar'); const ADMIN = /: ([A-Z0-9-]{14}) ===/.exec(E.logs.join('\n'))[1];
  const nuevo = u => E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: u }).token;
  const P2 = nuevo({ nombre: 'Portero Azotey', rol: 'portero', porton: 'Azotey' });
  const VISOR = nuevo({ nombre: 'Director Ypoti', rol: 'visor', telefono: '0975000111', estancias: ['Ypoti'] });

  const browser = await pw.chromium.launch({ channel: 'chrome', headless: true });
  const errores = [];
  const abrir = async (nombre) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'es-PY', timezoneId: 'America/Asuncion', serviceWorkers: 'block' }); const page = await ctx.newPage(); page.on('pageerror', e => errores.push(nombre + ': ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errores.push(nombre + ' consola: ' + m.text()); }); page.on('dialog', d => d.accept()); return { ctx, page }; };
  const foto = async (page, selector, archivo) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(selector)]); await fc.setFiles(path.join(FOTOS, archivo)); };
  const cap = async (page, nombre) => { if (CAP) await page.screenshot({ path: path.join(CAP, nombre + '.png'), fullPage: true }); };
  const sinDesborde = async (page, donde) => { const d = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); assert(d <= 1, donde + ': la página se desborda a lo ancho (' + d + ' px)'); };
  const sync = page => page.evaluate(() => window.__porteria.sincronizar(true));

  /* --- administrador --- */
  const A = await abrir('admin'); await A.page.goto(url); await A.page.waitForSelector('#tok'); await cap(A.page, '01_ingreso'); await sinDesborde(A.page, 'ingreso');
  await A.page.fill('#tok', 'XXXX-YYYY-ZZZZ'); await A.page.click('#ing-btn'); await A.page.waitForSelector('#ing-error .card'); assert(/inválido/.test(await A.page.textContent('#ing-error')));
  await A.page.fill('#tok', ADMIN.toLowerCase()); await A.page.click('#ing-btn'); await A.page.waitForSelector('#ad-cuenta');
  assert.strictEqual(await A.page.locator('nav [data-tab="porton"]').count(), 0, 'el admin no tiene la pantalla del portón'); assert(/Lucas · Administrador/.test(await A.page.textContent('#cab-quien')));
  await A.page.click('nav [data-tab="mas"]'); await A.page.click('[data-a="ir-usuarios"]'); await A.page.waitForSelector('[data-a="us-editar"]'); await A.page.click('[data-a="us-nuevo"]');
  await A.page.fill('[data-k="nombre"]', 'Portero Arroyito'); await cap(A.page, '02_usuario_nuevo'); await sinDesborde(A.page, 'usuario');
  await A.page.click('button[type=submit]'); await A.page.waitForSelector('.modal .token'); const P1 = (await A.page.textContent('.modal .token')).trim(); assert(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(P1)); await cap(A.page, '03_codigo_generado');
  await A.page.click('.modal [data-a="cerrar-modal"]'); assert(/Portero Arroyito/.test(await A.page.textContent('#vista')));
  await A.page.click('[data-a="volver"]'); await A.page.click('[data-a="ir-chapas"]'); assert(/ZZZZ 999/.test(await A.page.textContent('#vista')));
  await A.page.fill('[data-k="chapa"]', 'obs 123'); await A.page.click('[data-a="ch-tipo"][data-v="observado"]'); await A.page.fill('[data-k="nota"]', 'Sospecha de cuatrerismo'); await A.page.click('form[data-s="ch-guardar"] button[type=submit]');
  await A.page.waitForFunction(() => /OBS 123/.test(document.querySelector('#vista').textContent)); await cap(A.page, '04_chapas'); await sinDesborde(A.page, 'chapas');
  assert.strictEqual(E.tabla('chapas').filter(c => c.chapa === 'OBS123' && c.tipo === 'observado').length, 1);
  await A.page.click('[data-a="volver"]'); await A.page.click('[data-a="ir-parametros"]'); await A.page.waitForSelector('form[data-k="limite_paso_min"]'); assert.strictEqual(await A.page.inputValue('form[data-k="limite_paso_min"] input'), '40'); await cap(A.page, '05_parametros'); await sinDesborde(A.page, 'parametros');
  await A.page.click('[data-a="volver"]'); await A.page.click('[data-a="ir-whatsapp"]'); await A.page.waitForSelector('[data-a="wa-prueba"]'); await sinDesborde(A.page, 'whatsapp');
  paso('administrador: entra con su código, crea un portero (código mostrado una vez), carga una chapa en observación, ve parámetros y WhatsApp');

  /* --- portero de Arroyito: enlace con el código, entrada completa --- */
  const B = await abrir('portero1'); await B.page.goto(url + '#t=' + P1); await B.page.waitForSelector('.modal [data-a="fijar-porton"]'); assert(!/t=/.test(B.page.url()), 'el código se quita de la dirección');
  await B.page.click('.modal [data-p="Arroyito"]'); await B.page.waitForSelector('#pc'); assert(/Arroyito/.test(await B.page.textContent('#cab-porton'))); await cap(B.page, '06_porton'); await sinDesborde(B.page, 'portón');
  await B.page.click('[data-a="p-continuar"]'); assert.strictEqual(await B.page.locator('#pc').count(), 1, 'sin chapa no avanza');
  await foto(B.page, '[data-a="p-foto"]', 'vehiculo.jpg'); await B.page.waitForFunction(() => /La IA leyó BFGH 921/.test(document.querySelector('#pb-ia').textContent)); assert.strictEqual(await B.page.inputValue('#pc'), 'BFGH 921'); await cap(B.page, '07_chapa_leida');
  await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-registrar"]');
  assert.strictEqual(await B.page.inputValue('#f-chapa'), 'BFGH 921'); assert(/La IA leyó/.test(await B.page.textContent('#blk-foto-vehiculo')), 'la foto del portón sigue a la entrada'); assert(await B.page.locator('[data-a="f-tipo"][data-v="camioneta"].on').count() === 1, 'la IA propone el tipo');
  await B.page.click('[data-a="f-registrar"]'); const falta = await B.page.textContent('#f-faltan'); assert(/a dónde va/.test(falta) && /cédula/.test(falta) && /carga/.test(falta) && !/foto del vehículo/.test(falta));
  await B.page.click('[data-a="f-destino"][data-v="Ypoti"]'); await B.page.click('[data-a="f-motivo"][data-v="Proveedor o servicio"]'); await B.page.fill('[data-k="motivo_detalle"]', 'Entrega de sal mineral');
  await foto(B.page, '#blk-foto-ci [data-a="f-foto"]', 'ci.jpg'); await B.page.waitForFunction(() => document.querySelector('#f-ci') && document.querySelector('#f-ci').value === '4123456'); assert.strictEqual(await B.page.inputValue('#f-nombre'), 'Juan Carlos Perez Gomez');
  await B.page.click('[data-a="f-mas"]'); await B.page.click('[data-a="f-mas"]'); assert(/Total: 3 personas/.test(await B.page.textContent('#blk-personas'))); assert(/ven 2 personas/.test(await B.page.textContent('#blk-personas')), 'avisa que en la foto se ve otra cantidad');
  await B.page.click('[data-a="f-carga"][data-v="si"]'); await B.page.fill('[data-k="carga_detalle"]', '40 bolsas'); await cap(B.page, '08_entrada'); await sinDesborde(B.page, 'entrada');
  await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); assert(/ENTRADA REGISTRADA/.test(await B.page.textContent('.okscreen'))); await cap(B.page, '09_entrada_ok');
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); let v = E.tabla('vivo'); assert.strictEqual(v.length, 1);
  assert(v[0].chapa === 'BFGH921' && v[0].destino === 'Ypoti' && v[0].personas === '3' && v[0].carga === 'si' && v[0].conductor_ci === '4123456' && v[0].entrada_porton === 'Arroyito' && v[0].foto_vehiculo && v[0].foto_ci && /^data:image\/jpeg/.test(v[0].mini) && v[0].chapa_ia === 'BFGH921' && v[0].entrada_por === 'Portero Arroyito');
  assert.strictEqual(Array.from(E.archivos.values()).filter(a => /_vehiculo\.jpg$/.test(a.nombre || '')).length, 1, 'la foto se sube una sola vez');
  assert.deepStrictEqual(E.tabla('whatsapp').map(w => w.para), ['Director Ypoti']);
  await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc'); assert(/BFGH 921/.test(await B.page.textContent('#pb-ult')));
  paso('portero: entra por el enlace, la IA lee chapa y cédula, valida lo que falta, registra la entrada y avisa al director');

  /* --- portero de Azotey: salida con personas que no coinciden --- */
  E.avanzar(95 * 60000);
  const C = await abrir('portero2'); await C.page.goto(url); await C.page.fill('#tok', P2); await C.page.click('#ing-btn'); await C.page.waitForSelector('#pc'); assert(/Azotey/.test(await C.page.textContent('#cab-porton')), 'toma el portón habitual del usuario');
  await C.page.fill('#pc', 'bfg'); await C.page.waitForSelector('#pb-sug [data-a="abrir-salida"]'); await cap(C.page, '10_sugerencia_salida'); await C.page.click('#pb-sug [data-a="abrir-salida"]');
  await C.page.waitForSelector('[data-a="s-registrar"]'); const sal = await C.page.textContent('#vista');
  assert(/01 h 3\d min \d\d s/.test(sal), 'muestra el tiempo adentro con horas, minutos y segundos: ' + sal.slice(0, 200)); assert(/Entraron\s*3 personas/.test(sal) && /Juan Carlos Perez Gomez/.test(sal) && /CI 4123456/.test(sal) && /Con carga: 40 bolsas/.test(sal) && /Proveedor o servicio · Entrega de sal mineral/.test(sal) && /Ypoti/.test(sal));
  await C.page.waitForFunction(() => { const i = document.querySelector('img[data-foto]'); return i && i.naturalWidth > 400; }); const t1 = await C.page.textContent('.reloj .t'); await espera(1200); assert.notStrictEqual(await C.page.textContent('.reloj .t'), t1, 'el reloj corre');
  await C.page.click('[data-a="s-registrar"]'); assert(/cuántas personas salen/.test(await C.page.textContent('#s-faltan')));
  await C.page.click('[data-a="s-mas"]'); await C.page.click('[data-a="s-mas"]'); assert(/Entraron 3 y salen 2/.test(await C.page.textContent('#blk-sal'))); await C.page.check('[data-k="baul"]'); await C.page.fill('[data-i="s-obs"]', 'Uno se quedó trabajando'); await cap(C.page, '11_salida'); await sinDesborde(C.page, 'salida');
  await C.page.click('[data-a="s-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); assert(/SALIDA REGISTRADA/.test(await C.page.textContent('.okscreen'))); await cap(C.page, '12_salida_ok');
  await C.page.waitForFunction(() => window.__porteria.cola.length === 0); v = E.tabla('vivo')[0]; assert(v.estado === 'salio' && v.salida_porton === 'Azotey' && v.personas_salida === '2' && v.alertas === 'personas_no_coinciden' && v.revisado === 'baul' && v.minutos === '95' && v.salida_obs === 'Uno se quedó trabajando');
  assert(E.tabla('whatsapp').some(w => w.evento === 'novedad' && /entraron 3, salen 2/.test(w.vars)));
  await C.page.click('[data-a="ok-listo"]');
  paso('otro portón: sugiere al que está adentro, muestra tiempo, foto, personas y motivo; marca que las personas no coinciden');

  /* --- de paso: alerta a los 40 minutos --- */
  await B.page.fill('#pc', 'PAS404'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-registrar"]');
  await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]', 'vehiculo.jpg'); await B.page.waitForFunction(() => /La IA leyó/.test(document.querySelector('#blk-foto-vehiculo').textContent));
  assert(/La IA leyó BFGH 921 y está escrito PAS 404/.test((await B.page.textContent('#blk-chapa')).replace(/\s+/g, ' ')), 'avisa cuando lo escrito no coincide con lo leído'); assert.strictEqual(await B.page.inputValue('#f-chapa'), 'PAS 404', 'no pisa lo que escribió el portero');
  await B.page.click('[data-a="f-destino"][data-v="De paso"]'); assert(/40 minutos/.test(await B.page.textContent('#blk-destino'))); assert.strictEqual(await B.page.locator('[data-a="f-motivo"]').count(), 0);
  await B.page.check('[data-a="f-sindoc"]'); assert.strictEqual(await B.page.locator('#blk-foto-ci').count(), 0); await B.page.click('[data-a="f-carga"][data-v="no"]'); await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); assert(/Tiene hasta las/.test(await B.page.textContent('.okscreen')));
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); await B.page.click('[data-a="ok-listo"]');
  assert.strictEqual(E.tabla('whatsapp').filter(w => w.evento === 'ingreso').length, 1, 'de paso no avisa al entrar');
  E.avanzar(41 * 60000); E.ejecutar('tic'); assert.deepStrictEqual(E.tabla('whatsapp').filter(w => w.evento === 'alerta_paso').map(w => w.para), ['Director Ypoti']);
  await sync(C.page); await C.page.waitForSelector('#pb-alertas .card.bad'); assert(/pasó los 40 minutos/.test(await C.page.textContent('#pb-alertas'))); assert.strictEqual((await C.page.textContent('nav .badge')).trim(), '1'); await cap(C.page, '13_alerta_paso');
  await C.page.click('[data-a="ver-alertas"]'); await C.page.waitForSelector('#ad-lista .mov.alerta'); assert(/De paso con demora/.test(await C.page.textContent('#ad-lista'))); await cap(C.page, '14_adentro_alerta'); await sinDesborde(C.page, 'adentro');
  await C.page.click('#ad-lista .mov'); await C.page.waitForSelector('.reloj.tarde'); assert(/Entró solo de paso y lleva 4\d min/.test(await C.page.textContent('#vista'))); assert(/pasó el límite hace/.test(await C.page.textContent('.reloj .u'))); await cap(C.page, '15_detalle_alerta');
  await C.page.click('[data-a="abrir-salida"]'); await C.page.waitForSelector('[data-a="s-registrar"]'); await C.page.click('[data-a="s-mas"]'); await C.page.click('[data-a="s-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); assert(/superó el límite/.test(await C.page.textContent('#vista'))); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'PAS404')[0].alertas, 'sin_documento,paso_demora');
  paso('de paso: sin aviso al entrar; a los 41 minutos alerta en el app (cartel, contador, reloj en rojo) y WhatsApp; la salida queda marcada');

  /* --- patrón: pasa solo --- */
  await sync(B.page); await B.page.click('nav [data-tab="porton"]'); await B.page.waitForSelector('#pc'); const nfAntes = E.fetches.length;
  await B.page.type('#pc', 'zzzz 999', { delay: 30 }); await B.page.waitForSelector('.okscreen', { timeout: 5000 }); const pat = await B.page.textContent('.okscreen'); assert(/PATRÓN/.test(pat) && /ABRIR EL PORTÓN/.test(pat) && /Entrada registrada/.test(pat) && /ZZZZ 999/.test(pat)); await cap(B.page, '16_patron');
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); v = E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999'); assert(v.length === 1 && v[0].patron === 'si' && v[0].estado === 'adentro'); assert.strictEqual(E.fetches.length, nfAntes, 'el patrón no dispara IA ni WhatsApp');
  await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc'); await B.page.evaluate(() => { /* el mismo patrón, 30 s después */ }); 
  await sync(C.page); await C.page.click('nav [data-tab="porton"]'); await C.page.fill('#pc', 'ZZZZ999'); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('.okscreen'); assert(/Salida registrada/.test(await C.page.textContent('.okscreen')));
  await C.page.waitForFunction(() => window.__porteria.cola.length === 0); assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999')[0].estado, 'salio');
  await C.page.click('[data-a="patron-corregir"]'); await C.page.waitForFunction(() => /Entrada registrada/.test(document.querySelector('.okscreen').textContent)); assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999' && x.estado === 'adentro').length, 1); await C.page.click('[data-a="ok-listo"]');
  paso('patrón: al escribir la chapa abre solo, alterna entrada y salida entre portones, y el portero puede corregir el sentido');

  /* --- chapa en observación y vehículo conocido --- */
  await B.page.fill('#pc', 'OBS123'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('#blk-hist .card.bad'); assert(/Chapa en observación/.test(await B.page.textContent('#blk-hist')) && /cuatrerismo/.test(await B.page.textContent('#blk-hist'))); await cap(B.page, '17_observada');
  await B.page.click('[data-a="volver"]'); await B.page.waitForSelector('#pc');
  await B.page.fill('#pc', 'BFGH921'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-usar-hist"]'); assert(/Ya vino 1 vez/.test(await B.page.textContent('#blk-hist')));
  await B.page.click('[data-a="f-usar-hist"]'); assert.strictEqual(await B.page.inputValue('#f-ci'), '4123456'); assert.strictEqual(await B.page.inputValue('#f-nombre'), 'Juan Carlos Perez Gomez'); await cap(B.page, '18_conocido');
  await B.page.click('[data-a="volver"]'); await B.page.waitForSelector('#pc');
  paso('chapa en observación avisa en rojo; el vehículo conocido muestra sus visitas y trae los datos del conductor');

  /* --- sin señal: bicicleta sin chapa, queda pendiente y se manda sola --- */
  await B.ctx.setOffline(true); await B.page.click('[data-a="p-sin-entrada"]'); await B.page.waitForSelector('[data-a="f-registrar"]'); assert.strictEqual(await B.page.locator('#f-chapa').count(), 0);
  await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]', 'vehiculo.jpg'); await B.page.waitForFunction(() => /Foto guardada/.test(document.querySelector('#blk-foto-vehiculo').textContent));
  await B.page.click('[data-a="f-tipo"][data-v="bicicleta"]'); await B.page.click('[data-a="f-destino"][data-v="Guayevi"]'); await B.page.click('[data-a="f-motivo"][data-v="Trabajo"]'); await B.page.check('[data-a="f-sindoc"]'); await B.page.fill('#f-nombre', 'Ramón de la bici'); await B.page.click('[data-a="f-carga"][data-v="no"]');
  await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); assert(/Sin señal/.test(await B.page.textContent('.okscreen'))); await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc');
  assert(/1 pendiente/.test(await B.page.textContent('#net'))); assert(/Sin enviar/.test(await B.page.textContent('#pb-ult'))); assert.strictEqual(E.tabla('vivo').filter(x => x.tipo === 'bicicleta').length, 0); await cap(B.page, '19_sin_senal');
  await B.page.reload().catch(() => {}); 
  await B.ctx.setOffline(false); await B.page.goto(url); await B.page.waitForSelector('#pc'); await B.page.waitForFunction(() => window.__porteria.cola.length === 0, null, { timeout: 15000 });
  v = E.tabla('vivo').filter(x => x.tipo === 'bicicleta'); assert(v.length === 1 && v[0].sin_chapa === 'si' && v[0].destino === 'Guayevi' && v[0].foto_vehiculo && v[0].conductor_nombre === 'Ramón de la bici' && v[0].alertas === 'sin_documento'); assert(/En línea/.test(await B.page.textContent('#net')));
  await sync(C.page); await C.page.click('[data-a="p-sin-salida"]'); await C.page.waitForSelector('[data-a="abrir-salida"]'); assert(/Bicicleta sin chapa/.test(await C.page.textContent('#vista'))); await cap(C.page, '20_sale_sin_chapa'); await C.page.click('[data-a="volver"]');
  paso('sin señal: el registro queda en el teléfono (aun cerrando el app) y se envía solo al volver la conexión');

  /* --- salida sin entrada --- */
  await C.page.fill('#pc', 'FAN999'); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('[data-a="f-era-salida"]'); await C.page.click('[data-a="f-era-salida"]'); await C.page.waitForSelector('[data-a="ss-registrar"]');
  await C.page.click('[data-a="ss-mas"]'); await C.page.fill('[data-i="ss-obs"]', 'Dice que entró anoche'); await C.page.click('[data-a="ss-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'FAN999')[0].alertas, 'salida_sin_entrada');
  paso('salida sin entrada: se registra marcada y avisa');

  /* --- visualizador --- */
  const idY = E.tabla('movimientos_' + new Date().getFullYear()).filter(x => x.chapa === 'BFGH921')[0].id;
  const V = await abrir('visor'); await V.page.goto(url + '?r=' + idY); await V.page.fill('#tok', VISOR); await V.page.click('#ing-btn'); await V.page.waitForSelector('.fotoprin'); assert(!/\?r=/.test(V.page.url()));
  assert(/Personas no coinciden/.test(await V.page.textContent('#vista')) && /Estuvo 1 h 35 min adentro/.test(await V.page.textContent('#vista'))); assert.strictEqual(await V.page.locator('[data-a="abrir-salida"], [data-a="adm-anular"]').count(), 0, 'el visor no registra ni anula');
  await V.page.waitForFunction(() => document.querySelectorAll('img[data-foto]:not(.hidden)').length >= 2); await cap(V.page, '21_visor_detalle_enlace'); await sinDesborde(V.page, 'detalle');
  await V.page.click('[data-a="volver"]'); await V.page.waitForSelector('#ad-cuenta'); assert.strictEqual(await V.page.locator('nav [data-tab="porton"]').count(), 0); assert.strictEqual((await V.page.locator('#ad-cuenta b').first().textContent()).trim(), '1', 'cuenta solo a los visitantes (el patrón aparte)');
  await V.page.click('[data-a="ad-dest"][data-v="Guayevi"]'); assert.strictEqual(await V.page.locator('#ad-lista .mov').count(), 1); await V.page.click('[data-a="ad-dest"][data-v="patron"]'); assert(/ZZZZ 999/.test(await V.page.textContent('#ad-lista')));
  await V.page.click('[data-a="ad-dest"][data-v="todos"]'); await V.page.fill('[data-i="ad-q"]', 'ramón'); assert.strictEqual(await V.page.locator('#ad-lista .mov').count(), 1); await V.page.fill('[data-i="ad-q"]', ''); await cap(V.page, '22_visor_adentro');
  await V.page.click('[data-a="ad-salidos"][data-v="1"]'); assert((await V.page.locator('#ad-lista .mov').count()) >= 3);
  await V.page.click('nav [data-tab="historial"]'); await V.page.waitForSelector('#hi-res .mov'); const nHoy = await V.page.locator('#hi-res .mov').count(); assert(nHoy >= 4, 'historial de hoy: ' + nHoy); await cap(V.page, '23_historial'); await sinDesborde(V.page, 'historial');
  await V.page.selectOption('[data-k="alerta"]', 'paso_demora'); await V.page.click('form[data-s="hi-buscar"] button[type=submit]'); await V.page.waitForFunction(() => document.querySelectorAll('#hi-res .mov').length === 1); assert(/PAS 404/.test(await V.page.textContent('#hi-res'))); assert.strictEqual(await V.page.locator('[data-a="hi-csv"]').count(), 0);
  await V.page.click('#hi-res .mov'); await V.page.waitForSelector('[data-a="ver-vehiculo"]'); await V.page.click('[data-a="ver-vehiculo"]'); await V.page.waitForFunction(() => /Últimas visitas/.test(document.querySelector('#vista').textContent)); assert(/Visitas\s*1/.test(await V.page.textContent('#vista')));
  await V.page.click('nav [data-tab="mas"]'); assert.strictEqual(await V.page.locator('[data-a="ir-usuarios"], [data-a="ir-chapas"]').count(), 0, 'el visor no administra');
  paso('visualizador: abre el enlace del aviso, ve base viva, fotos, filtros e historial; no registra ni administra');

  /* --- administrador: historial, CSV y anulación --- */
  await A.page.click('nav [data-tab="historial"]'); await A.page.waitForSelector('#hi-res .mov'); const [dl] = await Promise.all([A.page.waitForEvent('download'), A.page.click('[data-a="hi-csv"]')]); const csv = fs.readFileSync(await dl.path(), 'utf8'); assert(/BFGH921/.test(csv) && /;conductor_nombre;/.test(csv));
  await A.page.click('nav [data-tab="adentro"]'); await A.page.waitForSelector('#ad-lista .mov'); await A.page.click('[data-a="ad-dest"][data-v="Guayevi"]'); await A.page.click('#ad-lista .mov'); await A.page.waitForSelector('[data-a="adm-cerrar"]'); await A.page.click('[data-a="adm-cerrar"]'); await A.page.fill('#mot', 'Salió con el portón abierto'); await A.page.click('.modal button[type=submit]');
  await A.page.waitForFunction(() => /Cerrado por administración/.test(document.querySelector('#vista').textContent)); assert(/cerrado_admin/.test(E.tabla('vivo').filter(x => x.tipo === 'bicicleta')[0].alertas));
  await A.page.click('[data-a="adm-anular"]'); await A.page.fill('#mot', 'Prueba'); await A.page.click('.modal button[type=submit]'); await A.page.waitForSelector('#ad-cuenta'); assert.strictEqual(E.tabla('vivo').filter(x => x.tipo === 'bicicleta').length, 0);
  paso('administrador: descarga el historial, cierra una visita sin salida y anula un registro, con motivo');

  /* --- código dado de baja: el teléfono vuelve al ingreso --- */
  const uP = E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(u => u.nombre === 'Portero Azotey')[0]; E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: Object.assign({}, uP, { activo: false }) });
  await sync(C.page); await C.page.waitForSelector('#tok'); assert(/inválido o dado de baja/.test(await C.page.textContent('#ing-error'))); assert.strictEqual(await C.page.evaluate(() => localStorage.getItem('por.ses')), null);
  await A.page.click('nav [data-tab="mas"]'); await A.page.click('[data-a="tema"]'); assert.strictEqual(await A.page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light'); await A.page.click('nav [data-tab="adentro"]'); await cap(A.page, '24_tema_claro');
  paso('código dado de baja: la sesión se corta sola; tema claro disponible');

  assert.deepStrictEqual(errores, [], 'errores en el navegador:\n' + errores.join('\n'));
  await browser.close(); srv.close();
  console.log('\nApp: ' + pasos + ' recorridos correctos, sin errores en la consola del navegador.');
})().catch(e => { console.error('\nFALLÓ: ' + (e && e.stack || e)); process.exit(1); });
