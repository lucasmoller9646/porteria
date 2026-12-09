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
  // Las pruebas avanzan el reloj unas horas: si es de tarde se arranca a las 8, para que todo caiga en el mismo día.
  { const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Asuncion', hour: '2-digit', hour12: false }).format(new Date())); if (hora >= 14 || hora < 2) E.avanzar(-(((hora + 24 - 8) % 24)) * 3600000); }
  const ia = { vehiculo: { chapa: 'BFGH921', tipo: 'camioneta', descripcion: 'Toyota Hilux blanca', personas_visibles: 2, confianza: 'alta' }, ci: { tipo_documento: 'cedula_py', numero: '4123456', nombres: 'JUAN CARLOS', apellidos: 'PEREZ GOMEZ', nacimiento: '1990-05-17', vencimiento: '2031-01-01', confianza: 'alta' } };
  E.fetch = (u, o, reg) => { if (/anthropic/.test(u)) { const t = reg.cuerpo.messages[0].content[1].text; return { code: 200, body: { content: [{ type: 'text', text: JSON.stringify(ia[/documento de identidad/.test(t) ? 'ci' : 'vehiculo']) }] } }; } return { code: 200, body: { messages: [{ id: 'wamid.x' }] } }; };
  E.props.ANTHROPIC_API_KEY = 'sk-prueba';
  E.ejecutar('instalar'); const ADMIN = /: ([A-Z0-9-]{14}) ===/.exec(E.logs.join('\n'))[1];
  const nuevo = u => E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: u }).token;
  const P2 = nuevo({ nombre: 'Portero Azotey', rol: 'portero', porton: 'Azotey' });
  const VISOR = nuevo({ nombre: 'Director Ypoti', rol: 'visor', telefono: '0975000111', estancias: ['Ypoti'] });
  E.post({ accion: 'param_guardar', token: ADMIN, clave: 'fase_implementacion', valor: 'no' }); // los recorridos van con la fase apagada; al final se prueba encendida

  const browser = await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); // cámara simulada
  const errores = [];
  const abrir = async (nombre) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'es-PY', timezoneId: 'America/Asuncion', serviceWorkers: 'block', permissions: ['camera'] }); const page = await ctx.newPage(); page.on('pageerror', e => errores.push(nombre + ': ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errores.push(nombre + ' consola: ' + m.text()); }); page.on('dialog', d => d.accept()); return { ctx, page }; };
  // La foto se saca con la cámara del app (con la guía dibujada); devuelve el texto de ayuda que mostró la cámara.
  const foto = async (page, selector, captura) => { await page.click(selector); await page.waitForSelector('.cam .cam-disp:not([disabled])'); assert.strictEqual(await page.locator('.cam .cam-guia svg').count(), 1, 'la cámara muestra la guía'); const t = await page.textContent('.cam .cam-txt'); if (captura) await cap(page, captura); await page.click('.cam .cam-disp'); await page.waitForSelector('.cam', { state: 'detached' }); return t; };
  const fotoArchivo = async (page, selector, archivo) => { await page.click(selector); await page.waitForSelector('.cam [data-c="archivo"]'); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.cam [data-c="archivo"]')]); await fc.setFiles(path.join(FOTOS, archivo)); await page.waitForSelector('.cam', { state: 'detached' }); };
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
  await A.page.waitForFunction(() => /OBS 123/.test(document.querySelector('#vista').textContent));
  await A.page.click('[data-a="ch-tipo"][data-v="periodico"]'); await A.page.fill('[data-k="chapa"]', 'fun 111'); await A.page.click('[data-a="ch-cat"][data-v="Funcionario"]'); await A.page.fill('[data-k="titular"]', 'Carlos Tractorista'); await A.page.selectOption('[data-k="estancia"]', 'Itavera');
  await A.page.click('[data-a="ch-plazo"][data-v="hasta"]'); await A.page.click('form[data-s="ch-guardar"] button[type=submit]'); assert(/hasta qué fecha/.test(await A.page.textContent('#ch-error')), 'con plazo hay que elegir la fecha');
  await A.page.click('[data-a="ch-dias"][data-d="30"]'); assert(/^\d{4}-\d{2}-\d{2}$/.test(await A.page.inputValue('[data-k="hasta"]'))); await cap(A.page, '04_periodico_nuevo'); await A.page.click('form[data-s="ch-guardar"] button[type=submit]');
  await A.page.waitForFunction(() => /FUN 111/.test(document.querySelector('#vista').textContent)); const vch = await A.page.textContent('#vista'); assert(/Funcionario/.test(vch) && /Carlos Tractorista/.test(vch) && /Itavera · hasta el \d\d\/\d\d\/\d{4}/.test(vch) && /Director/.test(vch) && /sin plazo/.test(vch)); await cap(A.page, '04_chapas'); await sinDesborde(A.page, 'chapas');
  const cFun = E.tabla('chapas').filter(c => c.chapa === 'FUN111')[0]; assert(cFun.tipo === 'periodico' && cFun.categoria === 'Funcionario' && cFun.estancia === 'Itavera' && /^\d{4}-\d{2}-\d{2}$/.test(cFun.hasta));
  await A.page.click('[data-a="ch-editar"][data-chapa="FUN111"]'); assert.strictEqual(await A.page.inputValue('[data-k="titular"]'), 'Carlos Tractorista'); await A.page.click('[data-a="ch-cancelar"]');
  assert.strictEqual(E.tabla('chapas').filter(c => c.chapa === 'OBS123' && c.tipo === 'observado').length, 1);
  await A.page.click('[data-a="volver"]'); await A.page.click('[data-a="ir-parametros"]'); await A.page.waitForSelector('form[data-k="limite_paso_min"]'); assert.strictEqual(await A.page.inputValue('form[data-k="limite_paso_min"] input'), '40'); await cap(A.page, '05_parametros'); await sinDesborde(A.page, 'parametros');
  await A.page.click('[data-a="volver"]'); await A.page.click('[data-a="ir-whatsapp"]'); await A.page.waitForSelector('[data-a="wa-prueba"]'); await sinDesborde(A.page, 'whatsapp');
  paso('administrador: entra con su código, crea un portero (código mostrado una vez), carga una chapa en observación, ve parámetros y WhatsApp');

  /* --- portero de Arroyito: enlace con el código, entrada completa --- */
  const B = await abrir('portero1'); await B.page.goto(url + '#t=' + P1); await B.page.waitForSelector('.modal [data-a="fijar-porton"]'); assert(!/t=/.test(B.page.url()), 'el código se quita de la dirección');
  await B.page.click('.modal [data-p="Arroyito"]'); await B.page.waitForSelector('#pc'); assert(/Arroyito/.test(await B.page.textContent('#cab-porton'))); await cap(B.page, '06_porton'); await sinDesborde(B.page, 'portón');
  await B.page.click('[data-a="p-continuar"]'); assert.strictEqual(await B.page.locator('#pc').count(), 1, 'sin chapa no avanza');
  assert.strictEqual(await B.page.locator('[data-a="p-foto"]').count(), 0, 'primero se escribe la chapa');
  await B.page.fill('#pc', 'bfgh 921'); assert.strictEqual(await B.page.locator('.sent, [data-a="p-maquinaria"], #pb-ult').count(), 0, 'la pantalla de inicio tiene solo la chapa y el botón de sin chapa'); assert.strictEqual(await B.page.locator('[data-a="p-sin-chapa"]').count(), 1); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-registrar"]'); assert.strictEqual(await B.page.locator('[data-a="f-sinchapa"]').count(), 0, 'con la chapa escrita no se pregunta si tiene chapa');
  assert.strictEqual(await B.page.inputValue('#f-chapa'), 'BFGH 921'); assert(/Primera vez/.test(await B.page.textContent('#blk-hist')));
  await B.page.click('[data-a="f-registrar"]'); assert(/la foto de hoy, de frente/.test(await B.page.textContent('#f-faltan')), 'chapa nueva: la foto es obligatoria');
  const guia = await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]', '07_camara_guia'); assert(/De frente: que se vean la chapa y las personas/.test(guia));
  await B.page.waitForFunction(() => /La IA leyó/.test(document.querySelector('#blk-foto-vehiculo').textContent)); assert(await B.page.locator('[data-a="f-tipo"][data-v="camioneta"].on').count() === 1, 'la IA propone el tipo');
  await B.page.click('[data-a="f-registrar"]'); const falta = await B.page.textContent('#f-faltan'); assert(/a dónde va/.test(falta) && /cédula/.test(falta) && /carga/.test(falta) && !/foto de hoy/.test(falta));
  assert.strictEqual(await B.page.locator('[data-a="f-destino"][data-v="Ypoti"] .marca-e.m-ypoti').count(), 1, 'el botón de la estancia lleva su marca'); assert.strictEqual((await B.page.textContent('[data-a="f-destino"][data-v="Guayevi"] .marca-e')).trim(), 'G'); assert(await B.page.evaluate(() => /^url\(/.test(getComputedStyle(document.querySelector('.m-itavera')).backgroundImage)));
  await B.page.click('[data-a="f-destino"][data-v="Ypoti"]'); await B.page.click('[data-a="f-motivo"][data-v="Proveedor o servicio"]'); await B.page.fill('[data-k="motivo_detalle"]', 'Entrega de sal mineral');
  assert(/La cédula entera dentro del marco/.test(await foto(B.page, '#blk-foto-ci [data-a="f-foto"]'))); await B.page.waitForFunction(() => document.querySelector('#f-ci') && document.querySelector('#f-ci').value === '4123456'); assert.strictEqual(await B.page.inputValue('#f-nombre'), 'Juan Carlos Perez Gomez');
  await B.page.click('[data-a="f-mas"]'); await B.page.click('[data-a="f-mas"]'); assert(/Total: 3 personas/.test(await B.page.textContent('#blk-personas'))); assert(/ven 2 personas/.test(await B.page.textContent('#blk-personas')), 'avisa que en la foto se ve otra cantidad');
  await B.page.click('[data-a="f-carga"][data-v="si"]'); await B.page.fill('[data-k="carga_detalle"]', '40 bolsas'); await cap(B.page, '08_entrada'); await sinDesborde(B.page, 'entrada');
  await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); assert(/ENTRADA REGISTRADA/.test(await B.page.textContent('.okscreen'))); await cap(B.page, '09_entrada_ok');
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); let v = E.tabla('vivo'); assert.strictEqual(v.length, 1);
  assert(v[0].chapa === 'BFGH921' && v[0].destino === 'Ypoti' && v[0].personas === '3' && v[0].carga === 'si' && v[0].conductor_ci === '4123456' && v[0].entrada_porton === 'Arroyito' && v[0].foto_vehiculo && v[0].foto_ci && v[0].foto_mini && /^data:image\/jpeg/.test(v[0].mini) && v[0].chapa_ia === 'BFGH921' && v[0].entrada_por === 'Portero Arroyito');
  assert.strictEqual(Array.from(E.archivos.values()).filter(a => /_vehiculo\.jpg$/.test(a.nombre || '')).length, 1, 'la foto se sube una sola vez');
  assert.deepStrictEqual(E.tabla('whatsapp').map(w => w.para), ['Director Ypoti']);
  await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc'); await B.page.fill('#pc', 'bfg'); await B.page.waitForSelector('#pb-sug .mov'); assert.strictEqual(await B.page.locator('#pb-sug .mov .marca-e.m-ypoti').count(), 1, 'la tarjeta lleva la marca de la estancia en lugar del nombre'); assert.strictEqual(await B.page.locator('#pb-sug .mov .tag.fill').count(), 0); await B.page.fill('#pc', '');
  paso('portero: entra por el enlace, la IA lee chapa y cédula, valida lo que falta, registra la entrada y avisa al director');

  /* --- portero de Azotey: salida con personas que no coinciden --- */
  E.avanzar(95 * 60000);
  const C = await abrir('portero2'); await C.page.goto(url); await C.page.fill('#tok', P2); await C.page.click('#ing-btn'); await C.page.waitForSelector('#pc'); assert(/Azotey/.test(await C.page.textContent('#cab-porton')), 'toma el portón habitual del usuario');
  await C.page.fill('#pc', 'bfg'); await C.page.waitForSelector('#pb-sug [data-a="abrir-salida"]'); await cap(C.page, '10_sugerencia_salida'); await C.page.click('#pb-sug [data-a="abrir-salida"]');
  await C.page.waitForSelector('[data-a="s-registrar"]'); const sal = await C.page.textContent('#vista');
  assert(/01 h 3\d min \d\d s/.test(sal), 'muestra el tiempo adentro con horas, minutos y segundos: ' + sal.slice(0, 200)); assert(/Entraron\s*3 personas/.test(sal) && /Juan Carlos Perez Gomez/.test(sal) && /CI 4123456/.test(sal) && /Con carga: 40 bolsas/.test(sal) && /Proveedor o servicio · Entrega de sal mineral/.test(sal) && /Ypoti/.test(sal));
  await C.page.waitForFunction(() => { const i = document.querySelector('img[data-foto]'); return i && i.naturalWidth > 400; }); const t1 = await C.page.textContent('.reloj .t'); await espera(2300); assert.notStrictEqual(await C.page.textContent('.reloj .t'), t1, 'el reloj corre');
  await C.page.click('[data-a="s-registrar"]'); assert(/cuántas personas salen/.test(await C.page.textContent('#s-faltan')));
  await C.page.click('[data-a="s-mas"]'); await C.page.click('[data-a="s-mas"]'); assert(/Entraron 3 y salen 2/.test(await C.page.textContent('#blk-sal'))); await C.page.check('[data-k="baul"]'); await C.page.fill('[data-i="s-obs"]', 'Uno se quedó trabajando'); await cap(C.page, '11_salida'); await sinDesborde(C.page, 'salida');
  await C.page.click('[data-a="s-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); assert(/SALIDA REGISTRADA/.test(await C.page.textContent('.okscreen'))); await cap(C.page, '12_salida_ok');
  await C.page.waitForFunction(() => window.__porteria.cola.length === 0); v = E.tabla('vivo')[0]; assert(v.estado === 'salio' && v.salida_porton === 'Azotey' && v.personas_salida === '2' && v.alertas === 'personas_no_coinciden' && v.revisado === 'baul' && v.minutos === '95' && v.salida_obs === 'Uno se quedó trabajando');
  assert(E.tabla('whatsapp').some(w => w.evento === 'novedad' && /entraron 3, salen 2/.test(w.vars)));
  await C.page.click('[data-a="ok-listo"]');
  paso('otro portón: sugiere al que está adentro, muestra tiempo, foto, personas y motivo; marca que las personas no coinciden');

  /* --- de paso: alerta a los 40 minutos --- */
  await B.page.fill('#pc', 'PAS404'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-registrar"]');
  await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]'); await B.page.waitForFunction(() => /Atención: en la foto la IA leyó BFGH 921/.test(document.querySelector('#blk-foto-vehiculo').textContent));
  assert(/La IA leyó BFGH 921 y está escrito PAS 404/.test((await B.page.textContent('#blk-chapa')).replace(/\s+/g, ' ')), 'avisa cuando lo escrito no coincide con lo leído'); assert.strictEqual(await B.page.inputValue('#f-chapa'), 'PAS 404', 'no pisa lo que escribió el portero');
  await B.page.click('[data-a="f-destino"][data-v="De paso"]'); assert(/40 minutos/.test(await B.page.textContent('#blk-destino'))); assert.strictEqual(await B.page.locator('[data-a="f-motivo"]').count(), 0);
  await B.page.check('[data-a="f-sindoc"]'); assert.strictEqual(await B.page.locator('#blk-foto-ci').count(), 0); await B.page.click('[data-a="f-carga"][data-v="no"]'); await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); assert(/Tiene hasta las/.test(await B.page.textContent('.okscreen')));
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); await B.page.click('[data-a="ok-listo"]');
  assert.strictEqual(E.tabla('whatsapp').filter(w => w.evento === 'ingreso').length, 1, 'de paso no avisa al entrar');
  E.avanzar(41 * 60000); E.ejecutar('tic'); assert.deepStrictEqual(E.tabla('whatsapp').filter(w => w.evento === 'alerta_paso').map(w => w.para), ['Director Ypoti']);
  await sync(C.page); await C.page.waitForSelector('#pb-alertas .card.bad'); assert(/superó su tiempo límite/.test(await C.page.textContent('#pb-alertas'))); assert.strictEqual((await C.page.textContent('nav .badge')).trim(), '1'); await cap(C.page, '13_alerta_paso');
  await C.page.click('[data-a="ver-alertas"]'); await C.page.waitForSelector('#ad-lista .mov.alerta'); assert(/De paso con demora/.test(await C.page.textContent('#ad-lista'))); await cap(C.page, '14_adentro_alerta'); await sinDesborde(C.page, 'adentro');
  await C.page.click('#ad-lista .mov'); await C.page.waitForSelector('.reloj.tarde'); assert(/Superó el tiempo límite: lleva 4\d min/.test(await C.page.textContent('#vista'))); assert(/pasó el límite hace/.test(await C.page.textContent('.reloj .u'))); await cap(C.page, '15_detalle_alerta');
  await C.page.click('[data-a="abrir-salida"]'); await C.page.waitForSelector('[data-a="s-registrar"]'); await C.page.click('[data-a="s-mas"]'); await C.page.click('[data-a="s-registrar"]'); assert(/cédula de cada persona/.test(await C.page.textContent('#s-faltan')), 'de paso con demora: el protocolo es obligatorio'); await foto(C.page, '#blk-sal button[data-a="doc-foto"]'); await C.page.waitForFunction(() => document.querySelector('#blk-sal [data-k="ci"]').value === '4123456'); await foto(C.page, '#slot-s-frente button[data-a="s-foto"]'); await foto(C.page, '#slot-s-baul button[data-a="s-foto"]'); await espera(500); await C.page.click('[data-a="s-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); assert(/Superó el tiempo límite/.test(await C.page.textContent('#vista'))); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'PAS404')[0].alertas, 'sin_documento,paso_demora');
  paso('de paso: sin aviso al entrar; a los 41 minutos alerta en el app (cartel, contador, reloj en rojo) y WhatsApp; la salida queda marcada');

  /* --- periódico: pasa solo, y sale igual que entra --- */
  await sync(B.page); await B.page.click('nav [data-tab="porton"]'); await B.page.waitForSelector('#pc'); const nfAntes = E.fetches.length;
  await B.page.type('#pc', 'zzzz 999', { delay: 30 }); await B.page.waitForSelector('.okscreen', { timeout: 5000 }); const pat = await B.page.textContent('.okscreen'); assert(/PERIÓDICO/.test(pat) && /ABRIR EL PORTÓN/.test(pat) && /Entrada registrada/.test(pat)); await cap(B.page, '16_periodico');
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); v = E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999'); assert(v.length === 1 && v[0].periodico === 'si' && v[0].estado === 'adentro');
  await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc'); await espera(4200);
  await B.page.fill('#pc', 'ZZZZ999'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('.okscreen'); assert(/Salida registrada/.test(await B.page.textContent('.okscreen')), 'el periódico sale con solo la chapa'); assert.strictEqual(await B.page.locator('[data-a="s-registrar"], [data-a="s-mas"]').count(), 0);
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999')[0].estado, 'salio'); await B.page.click('[data-a="ok-listo"]');
  await sync(C.page); await C.page.click('nav [data-tab="porton"]'); await C.page.fill('#pc', 'ZZZZ999'); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('.okscreen'); assert(/Entrada registrada/.test(await C.page.textContent('.okscreen'))); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]'); await espera(4200);
  // tocando la tarjeta del periódico que está adentro también sale directo, sin el formulario de salida
  await C.page.fill('#pc', 'zzz'); await C.page.waitForSelector('#pb-sug .mov'); await C.page.click('#pb-sug .mov'); await C.page.waitForSelector('.okscreen'); assert(/Salida registrada/.test(await C.page.textContent('.okscreen'))); assert.strictEqual(await C.page.locator('[data-a="s-registrar"]').count(), 0);
  await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="periodico-corregir"]'); await C.page.waitForFunction(() => /Corregido/.test(document.querySelector('#vista').textContent)); await C.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999' && x.estado === 'adentro'); assert.strictEqual(v.length, 1, 'tras corregir el sentido queda adentro'); assert.strictEqual(E.fetches.length, nfAntes, 'un periódico no gasta lectura de IA ni avisos');
  paso('periódico: al escribir la chapa abre solo; sale igual que entra, sin preguntas; el portero puede corregir el sentido');

  /* --- la chapa decide al instante, sin esperar al servidor; vehículo conocido --- */
  await sync(C.page); const acciones = []; C.page.on('request', rq => { if (/\/exec/.test(rq.url())) { try { acciones.push(JSON.parse(rq.postData()).accion); } catch (e) {} } });
  await C.page.fill('#pc', 'BFGH921'); await espera(300); acciones.length = 0; const t0 = Date.now(); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('[data-a="re-cambiar"]'); const tardo = Date.now() - t0;
  assert(tardo < 700, 'la pantalla siguiente abre al instante (' + tardo + ' ms)'); assert.deepStrictEqual(acciones.filter(a => a !== 'sync' && a !== 'foto'), [], 'no se consulta al servidor para decidir: ' + acciones.join(','));
  const re = await C.page.textContent('#vista'); assert(/Juan Carlos Perez Gomez/.test(re) && /CI 4123456/.test(re) && /Ya vino 1 vez/.test(re), 'el otro portón reconoce al vehículo por el índice: ' + re.slice(0, 300)); await cap(C.page, '17_reingreso'); await sinDesborde(C.page, 'reingreso');
  await C.page.click('[data-a="f-registrar"]'); assert(/la foto de hoy/.test(await C.page.textContent('#f-faltan')));
  await foto(C.page, '#blk-foto-vehiculo [data-a="f-foto"]'); await C.page.waitForFunction(() => /IA leyó/.test(document.querySelector('#blk-foto-vehiculo').textContent)); await C.page.click('[data-a="f-registrar"]'); await C.page.waitForSelector('.okscreen'); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'BFGH921' && x.estado === 'adentro')[0]; assert(v.reingreso === 'si' && v.personas === '3' && v.carga === 'si' && v.foto_ci && v.conductor_ci === '4123456' && v.destino === 'Ypoti');
  // figura adentro → el app abre la salida; el portero corrige: en realidad está entrando (faltó registrar la salida)
  await C.page.fill('#pc', 'BFGH921'); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('[data-a="s-registrar"]'); await cap(C.page, '17b_salida_corregir'); await C.page.click('[data-a="s-es-entrada"]'); await C.page.waitForSelector('[data-a="f-registrar"]');
  assert(/figura adentro desde/.test(await C.page.textContent('#blk-hist .card.bad')), 'avisa que figura adentro'); await foto(C.page, '#blk-foto-vehiculo [data-a="f-foto"]'); await C.page.waitForFunction(() => /IA leyó/.test(document.querySelector('#blk-foto-vehiculo').textContent));
  await C.page.click('[data-a="f-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); assert(/Figuraba adentro/.test(await C.page.textContent('#vista'))); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'BFGH921'); assert(v.some(x => x.alertas === 'sin_salida' && x.estado === 'salio') && v.some(x => x.alertas === 'entrada_repetida' && x.estado === 'adentro'), 'deja seguir y marca la alerta');
  await C.page.fill('#pc', 'BFGH921'); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('[data-a="s-registrar"]'); for (let i = 0; i < 3; i++) await C.page.click('[data-a="s-mas"]'); await C.page.click('[data-a="s-registrar"]'); await C.page.waitForSelector('.okscreen'); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  // no figura adentro → el app abre la entrada; el portero corrige: en realidad está saliendo
  await B.page.fill('#pc', 'NOE 123'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-es-salida"]'); await B.page.click('[data-a="f-es-salida"]'); await B.page.waitForSelector('[data-a="ss-registrar"]'); assert(/No figura adentro/.test(await B.page.textContent('#vista .card.bad'))); await cap(B.page, '17c_salida_sin_entrada');
  await B.page.click('[data-a="ss-mas"]'); await B.page.click('[data-a="ss-registrar"]'); const fss = await B.page.textContent('#ss-faltan'); assert(/foto de frente/.test(fss) && /qué explicó/.test(fss));
  await foto(B.page, '#blk-ss-foto button[data-a="ss-foto"]'); await B.page.fill('textarea[data-k="obs"]', 'Dice que entró ayer por Azotey'); await B.page.click('[data-a="ss-registrar"]'); await B.page.waitForSelector('.okscreen.cuidado'); await B.page.waitForFunction(() => window.__porteria.cola.length === 0); await B.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'NOE123')[0]; assert(v.alertas === 'salida_sin_entrada' && v.foto_salida && v.personas_salida === '1'); assert(E.tabla('whatsapp').some(w => w.mov_id === v.id && /no tenía entrada/.test(w.vars)));
  paso('la chapa decide al instante con lo que hay en el teléfono; reingreso de un conocido; el portero puede corregir entrada/salida y queda la alerta');

  /* --- sin chapa: primero entra o sale, después qué es; botón de volver en la cabecera --- */
  assert.strictEqual(await B.page.evaluate(() => getComputedStyle(document.querySelector('#cab')).position), 'fixed', 'la cabecera queda fija'); assert(/user-scalable=no/.test(await B.page.getAttribute('meta[name=viewport]', 'content')) && /maximum-scale=1/.test(await B.page.getAttribute('meta[name=viewport]', 'content')), 'escala fija');
  assert.strictEqual(await B.page.locator('#cab-volver:visible').count(), 0, 'en el inicio no hay a dónde volver');
  await B.page.click('[data-a="p-sin-chapa"]'); await B.page.waitForSelector('[data-a="sc-sentido"]'); await cap(B.page, '18_sin_chapa'); assert.strictEqual(await B.page.locator('#cab-volver:visible').count(), 1); assert.strictEqual(await B.page.locator('#vista .back').count(), 0, 'el volver está solo en la cabecera');
  await B.page.click('[data-a="sc-sentido"][data-v="salida"]'); await B.page.waitForSelector('[data-a="sc-tipo"]'); await B.page.click('#cab-volver'); await B.page.waitForSelector('[data-a="sc-sentido"]'); await B.page.click('#cab-volver'); await B.page.waitForSelector('#pc');
  await B.page.click('[data-a="p-sin-chapa"]'); await B.page.click('[data-a="sc-sentido"][data-v="entrada"]'); await B.page.waitForSelector('[data-a="sc-tipo"]'); await cap(B.page, '18a_sin_chapa_tipo'); await B.page.click('[data-a="sc-tipo"][data-v="maquinaria"]'); await B.page.waitForSelector('[data-a="f-registrar"]');
  assert.strictEqual(await B.page.locator('#f-chapa').count(), 0); assert.strictEqual(await B.page.locator('[data-a="f-tipo"][data-v="maquinaria"].on').count(), 1); assert.strictEqual(await B.page.locator('[data-a="f-es-salida"]').count(), 0);
  assert(/Que se vea entero/.test(await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]')), 'para una máquina la guía es un marco libre');
  await B.page.click('[data-a="f-destino"][data-v="Itavera"]'); await B.page.click('[data-a="f-motivo"][data-v="Trabajo"]'); await B.page.check('[data-a="f-sindoc"]'); await B.page.fill('#f-nombre', 'Operador de la cosechadora'); await B.page.click('[data-a="f-carga"][data-v="no"]');
  await B.page.waitForFunction(() => document.querySelector('[data-k="descripcion"]').value !== ''); await B.page.fill('[data-k="descripcion"]', '');
  await B.page.click('[data-a="f-registrar"]'); assert(/qué máquina es/.test(await B.page.textContent('#f-faltan'))); await B.page.fill('[data-k="descripcion"]', 'Cosechadora John Deere verde'); await cap(B.page, '18b_maquinaria'); await sinDesborde(B.page, 'maquinaria');
  // el botón de volver con datos cargados pregunta dentro del app (sin diálogos del navegador) y no se traba
  await B.page.click('#cab-volver'); await B.page.waitForSelector('.modal [data-a="conf"]'); await B.page.click('.modal [data-a="conf"][data-v="0"]'); assert.strictEqual(await B.page.inputValue('[data-k="descripcion"]'), 'Cosechadora John Deere verde', 'al seguir cargando no se pierde nada');
  await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); await B.page.waitForFunction(() => window.__porteria.cola.length === 0); await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc');
  v = E.tabla('vivo').filter(x => x.tipo === 'maquinaria')[0]; assert(v.sin_chapa === 'si' && v.descripcion === 'Cosechadora John Deere verde' && v.destino === 'Itavera');
  assert(E.post({ accion: 'salida', token: P1, sal_id: 's_maquinaria_0001', id: v.id, personas_salida: 1, porton: 'Arroyito' }).ok); await sync(B.page);
  await B.page.fill('#pc', 'DES 001'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-registrar"]'); await B.page.click('#cab-volver'); await B.page.waitForSelector('#pc'); assert.strictEqual(await B.page.locator('.modal').count(), 0, 'sin nada cargado vuelve directo');
  await B.page.fill('#pc', 'DES 001'); await B.page.click('[data-a="p-continuar"]'); await B.page.click('[data-a="f-destino"][data-v="Ypoti"]'); await B.page.click('#cab-volver'); await B.page.click('.modal [data-a="conf"][data-v="1"]'); await B.page.waitForSelector('#pc'); await B.page.goBack().catch(() => {}); await B.page.waitForSelector('#pc');
  paso('sin chapa: entra o sale y después qué es (máquina, a pie…); cabecera fija, escala fija y botón de volver en la cabecera que no se traba');

  /* --- sin señal: bicicleta sin chapa, queda pendiente y se manda sola --- */
  await B.ctx.setOffline(true); await B.page.click('[data-a="p-sin-chapa"]'); await B.page.click('[data-a="sc-sentido"][data-v="entrada"]'); await B.page.click('[data-a="sc-tipo"][data-v="bicicleta"]'); await B.page.waitForSelector('[data-a="f-registrar"]'); assert.strictEqual(await B.page.locator('#f-chapa').count(), 0);
  await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]'); await B.page.waitForFunction(() => /Foto guardada/.test(document.querySelector('#blk-foto-vehiculo').textContent));
  await B.page.click('[data-a="f-destino"][data-v="Guayevi"]'); await B.page.click('[data-a="f-motivo"][data-v="Trabajo"]'); await B.page.check('[data-a="f-sindoc"]'); await B.page.fill('#f-nombre', 'Ramón de la bici'); await B.page.click('[data-a="f-carga"][data-v="no"]');
  await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); assert(/Sin señal/.test(await B.page.textContent('.okscreen'))); await B.page.click('[data-a="ok-listo"]'); await B.page.waitForSelector('#pc');
  assert(/1 pendiente/.test(await B.page.textContent('#net'))); assert.strictEqual(E.tabla('vivo').filter(x => x.tipo === 'bicicleta').length, 0); await cap(B.page, '19_sin_senal');
  await B.page.reload().catch(() => {});
  await B.ctx.setOffline(false); await B.page.goto(url); await B.page.waitForSelector('#pc'); await B.page.waitForFunction(() => window.__porteria.cola.length === 0, null, { timeout: 15000 });
  v = E.tabla('vivo').filter(x => x.tipo === 'bicicleta'); assert(v.length === 1 && v[0].sin_chapa === 'si' && v[0].destino === 'Guayevi' && v[0].foto_vehiculo && v[0].conductor_nombre === 'Ramón de la bici' && v[0].alertas === 'sin_documento'); assert(/En línea/.test(await B.page.textContent('#net')));
  await sync(C.page); await C.page.click('[data-a="p-sin-chapa"]'); await C.page.click('[data-a="sc-sentido"][data-v="salida"]'); await C.page.waitForSelector('[data-a="abrir-salida"]'); assert(/Bicicleta sin chapa/.test(await C.page.textContent('#vista'))); await cap(C.page, '20_sale_sin_chapa'); await C.page.click('#cab-volver'); await C.page.click('#cab-volver'); await C.page.waitForSelector('#pc');
  paso('sin señal: el registro queda en el teléfono (aun cerrando el app) y se envía solo al volver la conexión');

  /* --- modo restricto y tiempo límite por motivo: cédula de todos y protocolo de salida --- */
  await A.page.click('nav [data-tab="mas"]'); await A.page.click('[data-a="ir-parametros"]'); await A.page.waitForSelector('[data-k="modo_restricto"]'); await A.page.check('[data-k="modo_restricto"]'); await A.page.waitForFunction(() => /Alta seguridad: encendida/.test(document.querySelector('#vista').textContent));
  const iV = await A.page.evaluate(() => Array.from(document.querySelectorAll('form[data-s="par-limites"] label span')).map(s => s.textContent).indexOf('Visita')); assert(iV >= 0); await A.page.fill('form[data-s="par-limites"] [name="m' + iV + '"]', '60'); await cap(A.page, '20b_parametros'); await sinDesborde(A.page, 'parámetros'); await A.page.click('form[data-s="par-limites"] button[type=submit]');
  await A.page.waitForFunction(() => window.__porteria.datos.params.limites.Visita === 60); assert.strictEqual(JSON.parse(E.tabla('parametros').filter(x => x.clave === 'limites_motivo')[0].valor).Visita, 60); assert.strictEqual(E.tabla('parametros').filter(x => x.clave === 'modo_restricto')[0].valor, 'si');
  await sync(B.page); await B.page.fill('#pc', 'RES 777'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-registrar"]'); await foto(B.page, '#blk-foto-vehiculo [data-a="f-foto"]'); await B.page.waitForFunction(() => /IA leyó/.test(document.querySelector('#blk-foto-vehiculo').textContent));
  await B.page.click('[data-a="f-destino"][data-v="Ypoti"]'); await B.page.click('[data-a="f-motivo"][data-v="Visita"]'); await foto(B.page, '#blk-foto-ci [data-a="f-foto"]'); await B.page.waitForFunction(() => document.querySelector('#f-ci').value === '4123456');
  await B.page.click('[data-a="f-menos"]'); await B.page.click('[data-a="f-menos"]'); await B.page.click('[data-a="f-menos"]'); await B.page.click('[data-a="f-mas"]'); await B.page.waitForSelector('#blk-acomp .doc'); assert.strictEqual(await B.page.locator('#blk-acomp .doc').count(), 1); await B.page.click('[data-a="f-carga"][data-v="no"]');
  await B.page.click('[data-a="f-registrar"]'); assert(/cédula de cada acompañante/.test(await B.page.textContent('#f-faltan')));
  assert(/La cédula entera dentro del marco/.test(await foto(B.page, '#blk-acomp button[data-a="doc-foto"]'))); await B.page.waitForFunction(() => document.querySelector('#blk-acomp [data-k="ci"]').value === '4123456'); await B.page.fill('#blk-acomp [data-k="ci"]', '5111222'); await B.page.fill('#blk-acomp [data-k="nombre"]', 'Ana Ruiz'); await B.page.click('[data-a="f-registrar"]'); assert(/baúl abierto/.test(await B.page.textContent('#f-faltan')), 'alta seguridad: el baúl es obligatorio a la entrada aun sin carga'); await foto(B.page, '#blk-foto-carga [data-a="f-foto"]'); await B.page.waitForFunction(() => /Foto guardada|IA|Datos/.test(document.querySelector('#blk-foto-carga').textContent) || !!document.querySelector('#blk-foto-carga .img[data-src]')); await cap(B.page, '20c_restricto_entrada'); await sinDesborde(B.page, 'entrada restricta');
  await B.page.click('[data-a="f-registrar"]'); await B.page.waitForSelector('.okscreen'); await B.page.waitForFunction(() => window.__porteria.cola.length === 0); await B.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'RES777')[0]; let acomp = JSON.parse(v.acompanantes); assert(v.personas === '2' && acomp.length === 1 && acomp[0].ci === '5111222' && acomp[0].nombre === 'Ana Ruiz' && acomp[0].foto && v.foto_carga, 'queda la cédula del acompañante y la foto del baúl');
  E.avanzar(61 * 60000); E.ejecutar('tic'); assert(E.tabla('whatsapp').some(w => w.mov_id === v.id && /superó el tiempo límite/.test(w.vars)));
  await sync(C.page); await C.page.waitForSelector('#pb-alertas .card.bad'); assert(/superó su tiempo límite/.test(await C.page.textContent('#pb-alertas')));
  await C.page.fill('#pc', 'RES777'); await C.page.click('[data-a="p-continuar"]'); await C.page.waitForSelector('[data-a="s-registrar"]'); assert(/Protocolo obligatorio/.test(await C.page.textContent('#vista')) && /Ana Ruiz/.test(await C.page.textContent('#vista')));
  await C.page.click('[data-a="s-registrar"]'); let fs2 = await C.page.textContent('#s-faltan'); assert(/contar cuántas/.test(fs2) && /frente/.test(fs2) && /baúl/.test(fs2));
  await C.page.click('[data-a="s-mas"]'); await C.page.click('[data-a="s-mas"]'); await C.page.waitForSelector('#blk-sal .doc'); assert.strictEqual(await C.page.locator('#blk-sal .doc').count(), 2); await C.page.click('[data-a="s-registrar"]'); assert(/cédula de cada persona que sale/.test(await C.page.textContent('#s-faltan')));
  await foto(C.page, '#blk-sal button[data-a="doc-foto"][data-ix="0"]'); await C.page.waitForFunction(() => document.querySelector('#blk-sal [data-ix="0"][data-k="ci"]').value === '4123456'); assert(/Figura en la entrada/.test(await C.page.textContent('#blk-sal')));
  await foto(C.page, '#blk-sal button[data-a="doc-foto"][data-ix="1"]'); await C.page.waitForFunction(() => document.querySelector('#blk-sal [data-ix="1"][data-k="ci"]').value === '4123456'); await C.page.fill('#blk-sal [data-ix="1"][data-k="ci"]', '5111222');
  assert(/De frente/.test(await foto(C.page, '#slot-s-frente button[data-a="s-foto"]'))); await foto(C.page, '#slot-s-baul button[data-a="s-foto"]'); await C.page.fill('[data-i="s-obs"]', 'Se quedó a almorzar'); await cap(C.page, '20d_protocolo_salida'); await sinDesborde(C.page, 'protocolo de salida');
  await espera(600); await C.page.click('[data-a="s-registrar"]'); await C.page.waitForSelector('.okscreen.cuidado'); assert(/Superó el tiempo límite/.test(await C.page.textContent('#vista'))); await C.page.waitForFunction(() => window.__porteria.cola.length === 0); await C.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'RES777')[0]; assert.strictEqual(v.alertas, 'tiempo_excedido'); assert(v.protocolo === 'completo' && v.foto_baul && v.foto_salida && JSON.parse(v.docs_salida).length === 2 && JSON.parse(v.docs_salida).every(d => d.foto), 'protocolo de salida completo: ' + v.protocolo);
  await B.page.fill('#pc', 'SEG 404'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-es-salida"]'); await B.page.click('[data-a="f-es-salida"]'); await B.page.waitForSelector('#slot-ss-baul'); await B.page.click('[data-a="ss-mas"]');
  await foto(B.page, '#blk-ss-foto button[data-a="ss-foto"]'); await B.page.fill('textarea[data-k="obs"]', 'Entró antes del registro'); await foto(B.page, '#blk-ss button[data-a="doc-foto"]'); await B.page.waitForFunction(() => document.querySelector('#blk-ss [data-k="ci"]').value !== '');
  await B.page.click('[data-a="ss-registrar"]'); assert(/baúl abierto/.test(await B.page.textContent('#ss-faltan')), 'alta seguridad: el baúl es obligatorio en la salida sin entrada');
  await foto(B.page, '#slot-ss-baul button[data-a="s-foto"]'); await espera(500); await B.page.click('[data-a="ss-registrar"]'); await B.page.waitForSelector('.okscreen'); await B.page.waitForFunction(() => window.__porteria.cola.length === 0); await B.page.click('[data-a="ok-listo"]');
  v = E.tabla('vivo').filter(x => x.chapa === 'SEG404')[0]; assert(v && v.foto_baul && v.foto_salida, 'la salida sin entrada guarda la foto del baúl');
  E.post({ accion: 'param_guardar', token: ADMIN, clave: 'modo_restricto', valor: 'no' }); E.post({ accion: 'param_guardar', token: ADMIN, clave: 'limites_motivo', valor: JSON.stringify({ Trabajo: 720, Visita: 480 }) }); await sync(B.page); await sync(C.page); await sync(A.page); await A.page.click('nav [data-tab="adentro"]');
  paso('alta seguridad: cédula de cada acompañante y foto del baúl a la entrada y a la salida; tiempo límite por motivo: alerta al vencer y protocolo de salida (cédulas, frente y baúl)');


  /* --- teléfono que no deja abrir la cámara dentro del app: se usa la cámara del teléfono --- */
  const D2 = await abrir('portero-sin-camara'); await D2.page.addInitScript(() => { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => Promise.reject(new Error('NotAllowedError')) }); });
  await D2.page.goto(url + '#t=' + P1); await D2.page.waitForSelector('.modal [data-a="fijar-porton"]'); await D2.page.click('.modal [data-p="Arroyito"]'); await D2.page.fill('#pc', 'NVA 555'); await D2.page.click('[data-a="p-continuar"]'); await D2.page.waitForSelector('[data-a="f-registrar"]');
  await fotoArchivo(D2.page, '#blk-foto-vehiculo [data-a="f-foto"]', 'vehiculo.jpg'); await D2.page.waitForFunction(() => /IA leyó/.test(document.querySelector('#blk-foto-vehiculo').textContent)); assert(/Atención/.test(await D2.page.textContent('#blk-foto-vehiculo')), 'avisa si la chapa de la foto no es la escrita');
  await D2.page.click('[data-a="f-foto"]'); await D2.page.waitForSelector('.cam'); await D2.page.click('.cam [data-c="cancelar"]'); await D2.page.waitForSelector('.cam', { state: 'detached' }); await D2.ctx.close();
  paso('sin cámara dentro del app: ofrece la cámara del teléfono y la foto entra igual');

  /* --- visualizador --- */
  const idY = E.tabla('movimientos_' + new Date().getFullYear()).filter(x => x.chapa === 'BFGH921')[0].id;
  const V = await abrir('visor'); await V.page.goto(url + '?r=' + idY); await V.page.fill('#tok', VISOR); await V.page.click('#ing-btn'); await V.page.waitForSelector('.fotoprin'); assert(!/\?r=/.test(V.page.url()));
  assert(/Personas no coinciden/.test(await V.page.textContent('#vista')) && /Estuvo 1 h 35 min adentro/.test(await V.page.textContent('#vista'))); assert.strictEqual(await V.page.locator('[data-a="abrir-salida"], [data-a="adm-anular"]').count(), 0, 'el visor no registra ni anula');
  await V.page.waitForFunction(() => document.querySelectorAll('img[data-foto]:not(.hidden)').length >= 2); await cap(V.page, '21_visor_detalle_enlace'); await sinDesborde(V.page, 'detalle');
  await V.page.click('[data-a="volver"]'); await V.page.waitForSelector('#ad-cuenta'); assert.strictEqual(await V.page.locator('nav [data-tab="porton"]').count(), 0); assert.strictEqual((await V.page.locator('#ad-cuenta b').first().textContent()).trim(), '1', 'cuenta solo a los visitantes (el periódico aparte)');
  await V.page.click('[data-a="ad-dest"][data-v="Guayevi"]'); assert.strictEqual(await V.page.locator('#ad-lista .mov').count(), 1); await V.page.click('[data-a="ad-dest"][data-v="periodico"]'); assert(/ZZZZ 999/.test(await V.page.textContent('#ad-lista')));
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

  /* --- fase de implementación: el administrador la enciende y la salida sin entrada pasa sin alerta --- */
  await A.page.click('nav [data-tab="mas"]'); await A.page.click('[data-a="ir-parametros"]'); await A.page.waitForSelector('[data-k="fase_implementacion"]'); assert(/apagada/.test(await A.page.textContent('#vista'))); await A.page.check('[data-k="fase_implementacion"]'); await A.page.waitForFunction(() => /Fase de implementación: encendida/.test(document.querySelector('#vista').textContent)); await cap(A.page, '25_fase_implementacion'); await sinDesborde(A.page, 'parámetros con fase');
  assert.strictEqual(E.tabla('parametros').filter(x => x.clave === 'fase_implementacion')[0].valor, 'si');
  await sync(B.page); await B.page.click('nav [data-tab="porton"]'); await B.page.fill('#pc', 'IMP100'); await B.page.click('[data-a="p-continuar"]'); await B.page.waitForSelector('[data-a="f-es-salida"]'); await B.page.click('[data-a="f-es-salida"]'); await B.page.waitForSelector('[data-a="ss-registrar"]'); assert(/fase de implementación/.test(await B.page.textContent('#vista .card.warn'))); assert.strictEqual(await B.page.locator('#vista .card.bad').count(), 0);
  await B.page.click('[data-a="ss-mas"]'); await cap(B.page, '26_salida_fase'); await B.page.click('[data-a="ss-registrar"]'); await B.page.waitForSelector('.okscreen'); assert.strictEqual(await B.page.locator('.okscreen.cuidado').count(), 0, 'pantalla verde, sin alerta'); assert(/Fase de implementación: sin alerta/.test(await B.page.textContent('.okscreen')));
  await B.page.waitForFunction(() => window.__porteria.cola.length === 0); v = E.tabla('vivo').filter(x => x.chapa === 'IMP100')[0]; assert(v.alertas === '' && /fase de implementación/.test(v.motivo)); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === v.id).length, 0); await B.page.click('[data-a="ok-listo"]');
  paso('fase de implementación: el administrador la enciende y la salida sin entrada se registra en verde, sin alerta ni aviso');

  /* --- código dado de baja: el teléfono vuelve al ingreso --- */
  const uP = E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(u => u.nombre === 'Portero Azotey')[0]; E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: Object.assign({}, uP, { activo: false }) });
  await sync(C.page); await C.page.waitForSelector('#tok'); assert(/inválido o dado de baja/.test(await C.page.textContent('#ing-error'))); assert.strictEqual(await C.page.evaluate(() => localStorage.getItem('por.ses')), null);
  await A.page.click('nav [data-tab="mas"]'); await A.page.click('[data-a="tema"]'); assert.strictEqual(await A.page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light'); await A.page.click('nav [data-tab="adentro"]'); await cap(A.page, '24_tema_claro');
  paso('código dado de baja: la sesión se corta sola; tema claro disponible');

  assert.deepStrictEqual(errores, [], 'errores en el navegador:\n' + errores.join('\n'));
  await browser.close(); srv.close();
  console.log('\nApp: ' + pasos + ' recorridos correctos, sin errores en la consola del navegador.');
})().catch(e => { console.error('\nFALLÓ: ' + (e && e.stack || e)); process.exit(1); });
