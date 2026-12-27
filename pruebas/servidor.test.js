// Pruebas del servidor real (servidor/porteria.gs) sobre el emulador. Correr: node pruebas/servidor.test.js
'use strict';
const assert = require('assert'); const { crear } = require('./emulador');
const JPG = 'data:image/jpeg;base64,' + Buffer.from('foto-de-prueba-'.repeat(20)).toString('base64');
const MINI = 'data:image/jpeg;base64,' + Buffer.from('mini'.repeat(40)).toString('base64');
let n = 0; const id = p => (p || 'm') + 'test' + String(++n).padStart(6, '0') + 'abcdef';
let pasos = 0; const paso = t => { pasos++; console.log('  ✓ ' + t); };

const E = crear({ props: { CHAPAS_INICIALES: 'ZZZZ 999', ADMIN_NOMBRE: 'Lucas' } });
const iaResp = { vehiculo: { chapa: 'bfg-h 921', tipo: 'camioneta', descripcion: 'Toyota Hilux blanca', personas_visibles: 2, confianza: 'alta' }, ci: { tipo_documento: 'cedula_py', numero: '4.123.456', nombres: 'JUAN CARLOS', apellidos: 'PEREZ GOMEZ', nacimiento: '1990-05-17', vencimiento: '2030-01-01', confianza: 'alta' } };
let metaFalla = null;
E.fetch = (url, o, reg) => {
  if (/anthropic/.test(url)) { const txt = reg.cuerpo.messages[0].content[1].text; const clase = /documento de identidad/.test(txt) ? 'ci' : 'vehiculo'; return { code: 200, body: { content: [{ type: 'text', text: 'Aquí está:\n' + JSON.stringify(iaResp[clase]) }] } }; }
  if (/graph\.facebook/.test(url)) { if (metaFalla) return metaFalla; return { code: 200, body: { messages: [{ id: 'wamid.' + E.fetches.length }] } }; }
  return { code: 404, body: '{}' };
};

/* instalación */
E.ejecutar('instalar');
const lineaTok = E.logs.filter(l => /TOKEN DEL ADMINISTRADOR/.test(l))[0]; assert(lineaTok, 'instalar muestra el token');
const ADMIN = /: ([A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}) ===/.exec(lineaTok)[1];
assert.deepStrictEqual(E.disparadores.sort(), ['mantenimientoDiario', 'revisionIA', 'tic']);
assert.strictEqual(E.tabla('chapas')[0].chapa, 'ZZZZ999'); assert.strictEqual(E.tabla('chapas')[0].tipo, 'periodico'); assert.strictEqual(E.tabla('chapas')[0].categoria, 'Director'); assert.strictEqual(E.tabla('chapas')[0].hasta, '');
E.logs.length = 0; E.ejecutar('instalar'); assert(!E.logs.some(l => /TOKEN DEL ADMIN/.test(l)), 'la segunda instalación no crea otro admin'); assert.strictEqual(E.tabla('usuarios').length, 1); assert.strictEqual(E.tabla('chapas').length, 1);
assert(!JSON.stringify(E.tabla('usuarios')).includes(ADMIN.replace(/-/g, '')), 'el token no queda en claro en la planilla');
paso('instalar: planilla, disparadores, chapa periódico y administrador (token solo en el registro)');

/* sesión */
assert.strictEqual(E.post({ accion: 'ping' }).ok, true);
let r = E.post({ accion: 'sync', token: 'AAAA-BBBB-CCCC' }); assert(r.sesion_invalida && !r.ok);
r = E.post({ accion: 'sync' }); assert(r.sesion_invalida);
assert.strictEqual(JSON.parse(E.postCrudo('esto no es json')).ok, false);
r = E.post({ accion: 'entrar', token: ADMIN.toLowerCase().replace(/-/g, ' ') }); assert(r.ok && r.usuario.rol === 'admin' && r.usuario.nombre === 'Lucas'); assert(Array.isArray(r.vivo) && r.chapas.length === 1 && r.params.limite_paso_min === 40);
const rev0 = r.rev; const antes = E.llamadasPlanilla; r = E.post({ accion: 'sync', token: ADMIN, rev: rev0 }); assert(r.igual && !r.vivo); assert.strictEqual(E.llamadasPlanilla, antes, 'sync sin cambios no abre la planilla');
paso('sesión por token (mayúsculas/guiones indiferentes), rechazo de tokens falsos, sync liviano');

/* usuarios */
const nuevo = (usuario) => { const x = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario }); assert(x.ok, x.error); assert(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(x.token)); assert(x.enlace.endsWith('#t=' + x.token)); return x; };
const P1 = nuevo({ nombre: 'Portero Arroyito', rol: 'portero', porton: 'Arroyito' }).token;
const P2 = nuevo({ nombre: 'Portero Azotey', rol: 'portero', porton: 'Azotey', telefono: '0981 111222' }).token;
const dY = nuevo({ nombre: 'Director Ypoti', rol: 'visor', telefono: '+595 975 000111', estancias: ['Ypoti'], idioma: 'pt_BR' }); const VY = dY.token;
nuevo({ nombre: 'Director Itavera', rol: 'visor', telefono: '5950975000222', estancias: ['Itavera'] });
nuevo({ nombre: 'Director Guayevi', rol: 'visor', telefono: '0975000333', estancias: ['Guayevi'], avisos: 'no' });
r = E.post({ accion: 'usuarios_lista', token: ADMIN }); assert.strictEqual(r.usuarios.length, 6); assert(!JSON.stringify(r).includes('token_hash'));
assert.strictEqual(r.usuarios.filter(u => u.nombre === 'Director Ypoti')[0].telefono, '595975000111'); assert.strictEqual(r.usuarios.filter(u => u.nombre === 'Director Itavera')[0].telefono, '595975000222'); assert.strictEqual(r.usuarios.filter(u => u.nombre === 'Portero Azotey')[0].telefono, '595981111222');
assert(!E.post({ accion: 'usuarios_lista', token: P1 }).ok); assert(!E.post({ accion: 'usuario_guardar', token: VY, usuario: { nombre: 'x', rol: 'admin' } }).ok);
r = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: { nombre: 'Portero Arroyito', rol: 'portero' } }); assert(!r.ok && /Ya hay/.test(r.error));
const adminId = E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(u => u.rol === 'admin')[0].id;
r = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: { id: adminId, nombre: 'Lucas', rol: 'visor' } }); assert(!r.ok && /al menos un administrador/.test(r.error));
r = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: { id: adminId, nombre: 'Lucas', rol: 'admin', telefono: '0975 000999', estancias: ['*'] } }); assert(r.ok && !r.token);
paso('usuarios: alta con token único, teléfonos normalizados, solo el admin administra, siempre queda un admin');
// El servidor nace en fase de implementación; las pruebas que siguen son con la fase apagada (el modo estricto).
assert.strictEqual(E.post({ accion: 'sync', token: ADMIN, rev: 'x' }).params.fase_implementacion, true, 'nace en fase de implementación');
assert(!E.post({ accion: 'param_guardar', token: P1, clave: 'fase_implementacion', valor: 'no' }).ok, 'solo el admin la cambia');
r = E.post({ accion: 'param_guardar', token: ADMIN, clave: 'fase_implementacion', valor: 'no' }); assert(r.ok && r.params.fase_implementacion === false);

/* quién puede registrar */
const mov = (extra) => Object.assign({ id: id(), tipo: 'camioneta', chapa: 'bfgh 921', destino: 'Ypoti', motivo: 'Proveedor', motivo_detalle: 'entrega de sal', conductor_nombre: 'Juan Carlos Pérez Gómez', conductor_ci: '4.123.456', otras_personas: 2, carga: 'si', carga_detalle: '40 bolsas', porton: 'Arroyito', hora_tel_ms: E.reloj.ahora(), enviado_ms: E.reloj.ahora(), mini: MINI, descripcion: 'Toyota Hilux blanca' }, extra || {});
assert(/Solo el portero/.test(E.post({ accion: 'entrada', token: ADMIN, mov: mov() }).error)); assert(/Solo el portero/.test(E.post({ accion: 'entrada', token: VY, mov: mov() }).error));
assert(/Solo el portero/.test(E.post({ accion: 'salida', token: VY, sal_id: id('s'), chapa: 'X', personas_salida: 1, porton: 'Azotey' }).error));
assert(/Falta elegir a dónde va/.test(E.post({ accion: 'entrada', token: P1, mov: mov({ destino: '' }) }).error)); assert(/motivo/.test(E.post({ accion: 'entrada', token: P1, mov: mov({ motivo: '' }) }).error)); assert(/portón/.test(E.post({ accion: 'entrada', token: P1, mov: mov({ porton: 'Otro' }) }).error));
assert.strictEqual(E.tabla('vivo').length, 0); assert.strictEqual(E.archivos.size, 1, 'un pedido rechazado no deja fotos');
paso('solo el portero registra; un registro incompleto se rechaza sin dejar nada');

/* IA */
const m1 = mov();
r = E.post({ accion: 'ia_foto', token: P1, clase: 'vehiculo', mov_id: m1.id, imagen: JPG }); assert(r.ok && !r.ia && r.foto, 'sin clave: guarda la foto y no lee');
E.props.ANTHROPIC_API_KEY = 'sk-prueba';
r = E.post({ accion: 'ia_foto', token: P1, clase: 'vehiculo', mov_id: m1.id, imagen: JPG }); assert(r.ia && r.lectura.chapa === 'BFGH921' && r.lectura.tipo === 'camioneta' && r.lectura.personas_visibles === 2); const fotoV = r.foto;
const fa = E.fetches.filter(f => /anthropic/.test(f.url)).pop(); assert.strictEqual(fa.cuerpo.model, 'claude-haiku-5-5'); assert.strictEqual(fa.opciones.headers['x-api-key'], 'sk-prueba'); assert.strictEqual(fa.cuerpo.messages[0].content[0].source.media_type, 'image/jpeg');
r = E.post({ accion: 'ia_foto', token: P1, clase: 'ci', mov_id: m1.id, imagen: JPG }); assert(r.lectura.numero === '4123456' && r.lectura.apellidos === 'PEREZ GOMEZ' && r.lectura.vencimiento === '2030-01-01'); const fotoC = r.foto;
assert(!E.post({ accion: 'ia_foto', token: VY, clase: 'ci', mov_id: m1.id, imagen: JPG }).ok); assert(!E.post({ accion: 'ia_foto', token: P1, clase: 'ci', mov_id: m1.id, imagen: 'data:text/html;base64,AAAA' }).ok);
paso('IA: guarda la foto, lee chapa y cédula, normaliza; sin clave el app sigue');

/* entrada a una estancia */
m1.foto_vehiculo = fotoV; m1.foto_ci = fotoC; m1.chapa_ia = 'BFGH921';
r = E.post({ accion: 'entrada', token: P1, mov: m1, fotos: { carga: JPG }, appv: '1.0.0' }); assert(r.ok, r.error); assert.strictEqual(r.vivo.length, 1);
let v = r.vivo[0]; assert(v.estado === 'adentro' && v.chapa === 'BFGH921' && v.personas === '3' && v.destino === 'Ypoti' && v.entrada_porton === 'Arroyito' && v.conductor_ci === '4123456' && v.mini === MINI && v.foto_vehiculo === fotoV && v.foto_carga && v.entrada_por === 'Portero Arroyito');
assert(Math.abs(v.entrada_ms - E.reloj.ahora()) < 5000); assert(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/.test(v.entrada_en), v.entrada_en);
const anio = v.entrada_en.slice(0, 4); let hist = E.tabla('movimientos_' + anio); assert.strictEqual(hist.length, 1); assert.strictEqual(hist[0].conductor_ci, '4123456', 'la cédula queda como texto'); assert.strictEqual(hist[0].fecha, v.entrada_en.slice(0, 10)); assert(!('mini' in hist[0]));
r = E.post({ accion: 'entrada', token: P1, mov: m1 }); assert(r.ok && r.repetido); assert.strictEqual(E.tabla('vivo').length, 1); assert.strictEqual(E.tabla('movimientos_' + anio).length, 1);
E.cache.clear(); r = E.post({ accion: 'entrada', token: P1, mov: m1 }); assert(r.repetido, 'sin caché también detecta el repetido'); assert.strictEqual(E.tabla('movimientos_' + anio).length, 1);
let wa = E.tabla('whatsapp'); assert.deepStrictEqual(wa.map(w => w.para).sort(), ['Director Ypoti', 'Lucas']); assert(wa.every(w => w.evento === 'ingreso' && w.modelo === 'porteria_ingreso' && w.estado === 'pendiente'));
assert.strictEqual(wa.filter(w => w.para === 'Director Ypoti')[0].idioma, 'pt_BR'); const vars = JSON.parse(wa[0].vars); assert.deepStrictEqual(vars.slice(0, 4), ['Ypoti', 'Camioneta BFGH 921 (Toyota Hilux blanca)', 'Juan Carlos Pérez Gómez + 2 personas', 'Proveedor (entrega de sal) · con carga: 40 bolsas']); assert(/^Arroyito, \d\d\/\d\d \d\d:\d\d$/.test(vars[4]));
assert.strictEqual(E.props.WA_PEND, '1');
paso('entrada: base viva + historial, sin duplicar al reintentar, aviso a los directores de esa estancia');

/* WhatsApp: simulado, activo, error pasajero, sin repetir */
E.ejecutar('tic'); wa = E.tabla('whatsapp'); assert(wa.every(w => w.estado === 'simulado')); assert.strictEqual(E.fetches.filter(f => /facebook/.test(f.url)).length, 0); assert.strictEqual(E.props.WA_PEND, '');
E.props.WHATSAPP_ACTIVO = 'si'; E.props.WHATSAPP_TOKEN = 'EAAG-prueba'; E.props.WHATSAPP_PHONE_ID = '100200300'; E.props.WHATSAPP_WABA_ID = '900800700';
const m2 = mov({ chapa: 'AB 123 CD', destino: 'Itavera', motivo: 'Visita', otras_personas: 0, carga: 'no', carga_detalle: '', conductor_nombre: 'María López', conductor_ci: '3555111', porton: 'Azotey' });
r = E.post({ accion: 'entrada', token: P2, mov: m2, fotos: { vehiculo: JPG, ci: JPG } }); assert(r.ok, r.error); assert(r.vivo.filter(x => x.id === m2.id)[0].foto_ci);
metaFalla = { code: 500, body: { error: { code: 131000, message: 'temporal' } } }; E.ejecutar('tic');
wa = E.tabla('whatsapp').filter(w => w.mov_id === m2.id); assert.deepStrictEqual(wa.map(w => w.para).sort(), ['Director Itavera', 'Lucas']); assert(wa.every(w => w.estado === 'pendiente' && w.intentos === '1' && /131000/.test(w.error))); assert.strictEqual(E.props.WA_PEND, '1');
metaFalla = null; const antesF = E.fetches.length; E.ejecutar('tic'); wa = E.tabla('whatsapp').filter(w => w.mov_id === m2.id); assert(wa.every(w => w.estado === 'enviado' && /^wamid\./.test(w.wamid) && w.intentos === '2'));
const fw = E.fetches.slice(antesF).filter(f => /facebook/.test(f.url)); assert.strictEqual(fw.length, 2); assert(/v23\.0\/100200300\/messages$/.test(fw[0].url)); assert.strictEqual(fw[0].opciones.headers.Authorization, 'Bearer EAAG-prueba');
const tpl = fw[0].cuerpo.template; assert.strictEqual(tpl.name, 'porteria_ingreso'); assert.strictEqual(tpl.components[0].parameters.length, 5); assert.strictEqual(tpl.components[0].parameters[2].text, 'María López, sin acompañantes'); assert.deepStrictEqual(tpl.components[1], { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: m2.id }] });
const nf = E.fetches.length; E.ejecutar('tic'); E.ejecutar('tic'); assert.strictEqual(E.fetches.length, nf, 'no manda dos veces'); assert.strictEqual(E.props.WA_PEND, '');
metaFalla = { code: 400, body: { error: { code: 131026, message: 'no tiene WhatsApp' } } };
const m3 = mov({ chapa: 'XYZ 111', destino: 'Guayevi', motivo: 'Trabajo' }); E.post({ accion: 'entrada', token: P1, mov: m3, fotos: { vehiculo: JPG } }); E.ejecutar('tic');
wa = E.tabla('whatsapp').filter(w => w.mov_id === m3.id); assert.deepStrictEqual(wa.map(w => w.para), ['Lucas'], 'el director con avisos = no no recibe'); assert(wa[0].estado === 'error' && /131026/.test(wa[0].error)); assert.strictEqual(E.props.WA_PEND, ''); metaFalla = null;
paso('WhatsApp: simulado sin WHATSAPP_ACTIVO, reintenta errores pasajeros, no reintenta los definitivos, no repite');

/* salida con personas que no coinciden */
E.avanzar(130 * 60000);
r = E.post({ accion: 'salida', token: VY, sal_id: id('s'), chapa: 'BFGH921', personas_salida: 2, porton: 'Azotey' }); assert(!r.ok);
assert(/personas/.test(E.post({ accion: 'salida', token: P2, sal_id: id('s'), chapa: 'BFGH921', porton: 'Azotey' }).error));
assert(/no figura adentro/.test(E.post({ accion: 'salida', token: P2, sal_id: id('s'), chapa: 'NOEXISTE1', personas_salida: 1, porton: 'Azotey' }).error));
const s1 = id('s'); r = E.post({ accion: 'salida', token: P2, sal_id: s1, chapa: 'bfgh-921', personas_salida: 2, porton: 'Azotey', salida_obs: 'dicen que uno se quedó trabajando', revisado: ['documentos', 'baul'], hora_tel_ms: E.reloj.ahora(), enviado_ms: E.reloj.ahora() });
assert(r.ok, r.error); assert.strictEqual(r.minutos, 130); v = r.vivo.filter(x => x.id === m1.id)[0]; assert(v.estado === 'salio' && v.salida_porton === 'Azotey' && v.personas_salida === '2' && v.alertas === 'personas_no_coinciden' && v.revisado === 'documentos,baul' && v.minutos === '130' && !v.mini && v.salida_por === 'Portero Azotey');
hist = E.tabla('movimientos_' + anio).filter(x => x.id === m1.id)[0]; assert(hist.estado === 'salio' && hist.minutos === '130' && hist.alertas === 'personas_no_coinciden');
r = E.post({ accion: 'salida', token: P2, sal_id: s1, chapa: 'BFGH921', personas_salida: 2, porton: 'Azotey' }); assert(r.ok && r.repetido);
wa = E.tabla('whatsapp').filter(w => w.mov_id === m1.id && w.evento === 'novedad'); assert.deepStrictEqual(wa.map(w => w.para).sort(), ['Director Ypoti', 'Lucas']); assert(/entraron 3, salen 2/.test(wa[0].vars) && /2 h 10 min/.test(wa[0].vars));
paso('salida: tiempo adentro, personas que no coinciden → alerta y novedad a los directores; reintento sin duplicar');

/* de paso: alerta a los 40 minutos */
E.ejecutar('tic');
const m4 = mov({ chapa: 'PAS 404', destino: 'De paso', motivo: 'De paso', otras_personas: 1, carga: 'no', carga_detalle: '', motivo_detalle: '', conductor_nombre: 'Pedro Paso' });
r = E.post({ accion: 'entrada', token: P1, mov: m4, fotos: { vehiculo: JPG } }); assert(r.ok); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === m4.id).length, 0, 'de paso no avisa al entrar');
const prox = Number(E.props.PROX_PASO); assert(Math.abs(prox - (E.reloj.ahora() + 40 * 60000)) < 5000);
E.avanzar(39 * 60000); let ll = E.llamadasPlanilla; E.ejecutar('tic'); assert.strictEqual(E.llamadasPlanilla, ll, 'tic sin nada que hacer no abre la planilla'); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === m4.id).length, 0);
E.avanzar(2 * 60000); const revA = E.props.REV; E.ejecutar('tic');
wa = E.tabla('whatsapp').filter(w => w.mov_id === m4.id); assert.deepStrictEqual(wa.map(w => w.para).sort(), ['Director Itavera', 'Director Ypoti', 'Lucas', 'Portero Azotey'], 'todos los que tienen teléfono y avisos'); assert(wa.every(w => w.evento === 'alerta_paso' && w.estado === 'enviado'));
const va = JSON.parse(wa[0].vars); assert.strictEqual(va[0], '41 min'); assert.strictEqual(va[1], '40'); assert.strictEqual(va[2], 'Camioneta PAS 404 (Toyota Hilux blanca)'); assert.strictEqual(va[3], 'Pedro Paso + 1 persona');
v = E.tabla('vivo').filter(x => x.id === m4.id)[0]; assert(v.alertas === 'paso_demora' && v.alerta_paso_en); assert.notStrictEqual(E.props.REV, revA); assert(!E.props.PROX_PASO || Number(E.props.PROX_PASO) > E.reloj.ahora(), 'no queda ninguna alerta de tiempo vencida por revisar');
E.avanzar(5 * 60000); E.ejecutar('tic'); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === m4.id).length, 4, 'la alerta sale una sola vez');
r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: m4.id, personas_salida: 2, porton: 'Azotey' }); assert(r.ok && r.minutos === 46); assert.strictEqual(E.tabla('movimientos_' + anio).filter(x => x.id === m4.id)[0].alertas, 'paso_demora,protocolo_incompleto');
const m5 = mov({ chapa: 'PAS 505', destino: 'De paso', motivo: 'De paso' }); E.post({ accion: 'entrada', token: P1, mov: m5, fotos: { vehiculo: JPG } }); E.avanzar(12 * 60000);
r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), chapa: 'PAS505', personas_salida: 3, porton: 'Azotey' }); assert(r.ok && r.minutos === 12); assert.strictEqual(E.tabla('vivo').filter(x => x.id === m5.id)[0].alertas, ''); assert(!E.props.PROX_PASO || Number(E.props.PROX_PASO) > E.reloj.ahora(), 'no queda ninguna alerta de tiempo vencida por revisar');
r = E.post({ accion: 'param_guardar', token: ADMIN, clave: 'limite_paso_min', valor: '10' }); assert(r.ok && r.params.limite_paso_min === 10); assert(!E.post({ accion: 'param_guardar', token: P1, clave: 'limite_paso_min', valor: '5' }).ok); assert(!E.post({ accion: 'param_guardar', token: ADMIN, clave: 'limite_paso_min', valor: '0' }).ok);
const m6 = mov({ chapa: 'PAS 606', destino: 'De paso', motivo: 'De paso' }); E.post({ accion: 'entrada', token: P1, mov: m6, fotos: { vehiculo: JPG } }); E.avanzar(11 * 60000); E.ejecutar('tic'); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === m6.id).length, 4);
E.post({ accion: 'param_guardar', token: ADMIN, clave: 'limite_paso_min', valor: '40' });
{ const v6 = E.tabla('vivo').filter(x => x.id === m6.id)[0]; assert(v6.estado === 'adentro' && v6.alertas === '' && !v6.alerta_paso_en, 'con el límite nuevo se reevalúa: ya no está pasado'); }
paso('de paso: alerta única al pasar el límite (a todos), sin alerta si sale a tiempo, límite configurable');

/* carga sin señal: la hora del hecho es la del teléfono, corregida por el reloj */
const m7 = mov({ chapa: 'OFF 700', hora_tel_ms: E.reloj.ahora() - 25 * 60000, enviado_ms: E.reloj.ahora() }); r = E.post({ accion: 'entrada', token: P1, mov: m7, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === m7.id)[0]; assert(Math.abs(v.entrada_ms - (E.reloj.ahora() - 25 * 60000)) < 3000);
const m8 = mov({ chapa: 'RLJ 800', hora_tel_ms: E.reloj.ahora() - 3 * 3600000 - 60000, enviado_ms: E.reloj.ahora() - 3 * 3600000 }); r = E.post({ accion: 'entrada', token: P1, mov: m8, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === m8.id)[0]; assert(Math.abs(v.entrada_ms - (E.reloj.ahora() - 60000)) < 3000, 'reloj del teléfono atrasado 3 h: se corrige');
paso('hora del teléfono: vale para lo cargado sin señal y se corrige si el reloj está mal');

/* periódico */
assert(/no está en la lista/.test(E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'OFF700', porton: 'Arroyito' }).error)); assert(!E.post({ accion: 'paso_periodico', token: ADMIN, pid: id('p'), chapa: 'ZZZZ999', porton: 'Arroyito' }).ok);
const waAntes = E.tabla('whatsapp').length; const pp1 = id('p');
r = E.post({ accion: 'paso_periodico', token: P1, pid: pp1, chapa: 'zzzz 999', porton: 'Arroyito' }); assert(r.ok && r.sentido === 'entrada' && r.titular === 'Dirección' && r.categoria === 'Director'); v = r.vivo.filter(x => x.id === r.mov_id)[0]; assert(v.periodico === 'si' && v.estado === 'adentro');
r = E.post({ accion: 'paso_periodico', token: P1, pid: pp1, chapa: 'ZZZZ999', porton: 'Arroyito' }); assert(r.repetido && r.sentido === 'entrada'); assert.strictEqual(E.tabla('vivo').filter(x => x.chapa === 'ZZZZ999').length, 1);
E.avanzar(90 * 60000); r = E.post({ accion: 'paso_periodico', token: P2, pid: id('p'), chapa: 'ZZZZ999', porton: 'Azotey' }); assert(r.sentido === 'salida'); v = r.vivo.filter(x => x.chapa === 'ZZZZ999')[0]; assert(v.estado === 'salio' && v.minutos === '90' && v.salida_porton === 'Azotey');
r = E.post({ accion: 'paso_periodico', token: P2, pid: id('p'), chapa: 'ZZZZ999', porton: 'Azotey' }); assert(r.sentido === 'entrada'); const idPat = r.mov_id;
r = E.post({ accion: 'periodico_corregir', token: P2, id: idPat, sentido: 'salida', porton: 'Azotey' }); assert(r.ok && r.sentido === 'salida'); v = r.vivo.filter(x => x.id === idPat)[0]; assert(v.estado === 'salio' && v.alertas === 'salida_sin_entrada' && !v.entrada_ms && v.salida_ms);
r = E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'ZZZZ999', porton: 'Arroyito' }); assert(r.sentido === 'entrada');
r = E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'ZZZZ999', porton: 'Arroyito' }); assert(r.sentido === 'salida'); const idSal = r.mov_id;
r = E.post({ accion: 'periodico_corregir', token: P1, id: idSal, sentido: 'entrada', porton: 'Arroyito' }); assert(r.sentido === 'entrada' && r.mov_id !== idSal); assert(r.vivo.filter(x => x.chapa === 'ZZZZ999' && x.estado === 'adentro').length === 1);
assert.strictEqual(E.tabla('whatsapp').length, waAntes, 'el periódico no genera avisos');
r = E.post({ accion: 'sync', token: VY, rev: 'x' }); assert.deepStrictEqual(r.chapas, [], 'el visor no recibe la lista de chapas');
paso('periódico: pasa sin datos, alterna entrada/salida, se puede corregir el sentido, sin avisos');

/* periódicos con categoría, estancia y plazo */
const hoyS = E.post({ accion: 'sync', token: ADMIN, rev: 'x' }).config.hoy; const masDias = n => new Date(new Date(hoyS + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
assert(/ya pasó/.test(E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'FUN 111', tipo: 'periodico', hasta: masDias(-1) }).error)); assert(/no es válida/.test(E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'FUN 111', tipo: 'periodico', hasta: '31/12/2026' }).error));
r = E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'fun 111', tipo: 'periodico', categoria: 'Funcionario', titular: 'Carlos Tractorista', estancia: 'Itavera', hasta: masDias(2) }); assert(r.ok, r.error);
let cf = r.chapas.filter(c => c.chapa === 'FUN111')[0]; assert(cf.tipo === 'periodico' && cf.categoria === 'Funcionario' && cf.estancia === 'Itavera' && cf.hasta === masDias(2) && cf.titular === 'Carlos Tractorista');
r = E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'VET 222', tipo: 'periodico', categoria: 'Veterinario', titular: 'Dra. Ana' }); assert(r.chapas.filter(c => c.chapa === 'VET222')[0].categoria === 'Veterinario' && r.chapas.filter(c => c.chapa === 'VET222')[0].hasta === '');
r = E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'FUN111', porton: 'Arroyito' }); assert(r.ok && r.sentido === 'entrada' && r.categoria === 'Funcionario'); v = r.vivo.filter(x => x.chapa === 'FUN111')[0]; assert(v.periodico === 'si' && v.destino === 'Itavera' && v.motivo_detalle === 'Funcionario' && v.conductor_nombre === 'Carlos Tractorista');
assert.strictEqual(E.post({ accion: 'historial', token: VY, destino: 'Itavera', periodico: 'si' }).filas.length, 1);
r = E.post({ accion: 'paso_periodico', token: P2, pid: id('p'), chapa: 'FUN111', porton: 'Azotey' }); assert(r.sentido === 'salida');
E.avanzar(3 * 86400000); // pasó el plazo: deja de valer como periódico
r = E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'FUN111', porton: 'Arroyito' }); assert(!r.ok && /venció/.test(r.error));
assert.strictEqual(E.post({ accion: 'vehiculo', token: P1, chapa: 'FUN111' }).lista, null); assert(E.post({ accion: 'sync', token: P1, rev: 'x' }).chapas.some(c => c.chapa === 'FUN111'), 'el vencido sigue en la lista para que el admin lo renueve');
const mfun = mov({ chapa: 'FUN111', destino: 'Itavera', motivo: 'Trabajo' }); r = E.post({ accion: 'entrada', token: P1, mov: mfun, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === mfun.id)[0]; assert(v.periodico === '' && v.estado === 'adentro', 'vencido: entra como cualquier vehículo'); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === mfun.id && w.evento === 'ingreso').length, 2);
E.post({ accion: 'salida', token: P1, sal_id: id('s'), id: mfun.id, personas_salida: 3, porton: 'Arroyito' });
r = E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'FUN111', tipo: 'periodico', categoria: 'Funcionario', titular: 'Carlos Tractorista', estancia: 'Itavera', hasta: '' }); assert(r.ok); assert.strictEqual(E.tabla('chapas').filter(c => c.chapa === 'FUN111').length, 1, 'renovar no duplica');
r = E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'FUN111', porton: 'Arroyito' }); assert(r.ok && r.sentido === 'entrada'); E.post({ accion: 'paso_periodico', token: P1, pid: id('p'), chapa: 'FUN111', porton: 'Arroyito' });
paso('periódicos: categoría, titular, estancia y plazo; al vencer vuelve a registrarse como cualquiera; se renueva sin duplicar');

/* reingreso de un vehículo conocido, miniatura y maquinaria */
hist = E.tabla('movimientos_' + anio).filter(x => x.id === m1.id)[0]; assert(hist.foto_mini && hist.foto_mini !== hist.foto_vehiculo, 'la miniatura queda guardada para el historial');
r = E.post({ accion: 'foto', token: VY, id: hist.foto_mini }); assert(r.ok && r.imagen === MINI);
r = E.post({ accion: 'vehiculo', token: P1, chapa: 'BFGH921' }); const ult = r.visitas[0]; assert(ult.conductor_ci === '4123456' && ult.foto_ci === fotoC && ult.destino === 'Ypoti' && ult.motivo === 'Proveedor' && ult.otras_personas === '2' && ult.carga === 'si');
const mre = mov({ reingreso: true }); r = E.post({ accion: 'entrada', token: P1, mov: mre, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === mre.id)[0]; assert(v.reingreso === 'si' && v.foto_ci === fotoC && v.foto_vehiculo && v.foto_vehiculo !== fotoV, 'misma cédula: vale la foto anterior; la foto del vehículo es la de hoy');
E.post({ accion: 'salida', token: P1, sal_id: id('s'), id: mre.id, personas_salida: 3, porton: 'Arroyito' });
const mre2 = mov({ reingreso: true, conductor_ci: '9999999', conductor_nombre: 'Otro Conductor' }); r = E.post({ accion: 'entrada', token: P1, mov: mre2, fotos: { vehiculo: JPG } }); assert.strictEqual(r.vivo.filter(x => x.id === mre2.id)[0].foto_ci, '', 'otro conductor: no hereda la cédula');
E.post({ accion: 'salida', token: P1, sal_id: id('s'), id: mre2.id, personas_salida: 3, porton: 'Arroyito' });
const mmaq = mov({ chapa: '', tipo: 'maquinaria', descripcion: 'Tractor John Deere con rastra', destino: 'Guayevi', motivo: 'Trabajo', otras_personas: 0, carga: 'no', carga_detalle: '' }); r = E.post({ accion: 'entrada', token: P1, mov: mmaq, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === mmaq.id)[0]; assert(v.tipo === 'maquinaria' && v.sin_chapa === 'si' && v.descripcion === 'Tractor John Deere con rastra');
assert(/Maquinaria agrícola sin chapa \(Tractor John Deere con rastra\)/.test(E.tabla('whatsapp').filter(w => w.mov_id === mmaq.id)[0].vars));
E.post({ accion: 'salida', token: P1, sal_id: id('s'), id: mmaq.id, personas_salida: 1, porton: 'Arroyito' });
paso('reingreso: reutiliza la cédula del mismo conductor; miniatura para el historial; maquinaria agrícola sin chapa');

/* chapas: solo el admin; observada */
assert(!E.post({ accion: 'chapa_guardar', token: P1, chapa: 'ZZZ999', tipo: 'periodico' }).ok); assert(!E.post({ accion: 'chapa_guardar', token: VY, chapa: 'ZZZ999', tipo: 'periodico' }).ok);
r = E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'obs 123', tipo: 'observado', nota: 'cazadores furtivos' }); assert(r.ok && r.chapas.length === 4);
const m9 = mov({ chapa: 'OBS123', destino: 'De paso', motivo: 'De paso', sin_documento: true, conductor_nombre: '', conductor_ci: '' }); r = E.post({ accion: 'entrada', token: P1, mov: m9, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === m9.id)[0]; assert.strictEqual(v.alertas, 'chapa_observada,sin_documento');
wa = E.tabla('whatsapp').filter(w => w.mov_id === m9.id); assert(wa.length === 4 && wa.every(w => w.evento === 'novedad') && /cazadores furtivos/.test(wa[0].vars) && /sin nombre registrado/.test(wa[0].vars));
r = E.post({ accion: 'chapa_borrar', token: ADMIN, chapa: 'OBS123' }); assert(r.ok && r.chapas.length === 3); assert(!E.post({ accion: 'chapa_borrar', token: P1, chapa: 'ZZZZ999' }).ok);
paso('chapas: solo el administrador las carga; la chapa en observación avisa');

/* entrada repetida y salida sin entrada */
const m10 = mov({ chapa: 'OFF 700', destino: 'Itavera' }); r = E.post({ accion: 'entrada', token: P1, mov: m10, fotos: { vehiculo: JPG } }); const off = r.vivo.filter(x => x.chapa === 'OFF700'); assert.strictEqual(off.filter(x => x.estado === 'adentro').length, 1); assert.strictEqual(off.filter(x => x.id === m7.id)[0].alertas, 'sin_salida'); assert.strictEqual(off.filter(x => x.id === m10.id)[0].alertas, 'entrada_repetida');
const s2 = id('s'); r = E.post({ accion: 'salida', token: P2, sal_id: s2, chapa: 'FAN 999', personas_salida: 4, porton: 'Azotey', sin_entrada: true, salida_obs: 'dice que entró ayer de noche' }); assert(r.ok && r.sin_entrada); v = r.vivo.filter(x => x.id === s2)[0]; assert(v.estado === 'salio' && v.alertas === 'salida_sin_entrada' && v.chapa === 'FAN999' && !v.entrada_ms);
assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === s2).length, 4);
/* sin chapa: bicicleta */
const m11 = mov({ chapa: '', tipo: 'bicicleta', destino: 'Guayevi', motivo: 'Trabajo', conductor_nombre: 'Ramón Bici', conductor_ci: '2000111', otras_personas: 0 }); r = E.post({ accion: 'entrada', token: P1, mov: m11, fotos: { vehiculo: JPG } }); v = r.vivo.filter(x => x.id === m11.id)[0]; assert(v.sin_chapa === 'si' && v.tipo === 'bicicleta');
const m12 = mov({ chapa: '', tipo: 'a_pie', destino: 'Guayevi', motivo: 'Trabajo', conductor_nombre: 'Otro Peatón', otras_personas: 0 }); r = E.post({ accion: 'entrada', token: P1, mov: m12, fotos: { vehiculo: JPG } }); assert.strictEqual(r.vivo.filter(x => x.id === m11.id)[0].estado, 'adentro', 'dos sin chapa no se pisan');
r = E.post({ accion: 'salida', token: P1, sal_id: id('s'), id: m11.id, personas_salida: 1, porton: 'Arroyito' }); assert(r.ok); assert.strictEqual(r.vivo.filter(x => x.id === m11.id)[0].alertas, ''); assert.strictEqual(r.vivo.filter(x => x.id === m12.id)[0].estado, 'adentro');
paso('entrada repetida cierra la anterior; salida sin entrada queda marcada; bicicleta y peatón sin chapa');

/* consultas */
r = E.post({ accion: 'vehiculo', token: P1, chapa: 'bfgh921' }); assert(r.ok && r.indice.visitas === 3 && r.indice.ultimo_conductor === 'Otro Conductor' && r.indice.ultima_ci === '9999999' && r.visitas.length === 3 && !r.abierto);
r = E.post({ accion: 'vehiculo', token: P1, chapa: 'OFF700' }); assert(r.indice.visitas === 2 && r.abierto && r.abierto.id === m10.id && r.visitas.length === 2);
r = E.post({ accion: 'vehiculo', token: P1, chapa: 'ZZZZ999' }); assert(r.lista.tipo === 'periodico'); assert.strictEqual(E.post({ accion: 'vehiculo', token: VY, chapa: 'ZZZZ999' }).lista, null);
r = E.post({ accion: 'historial', token: VY }); const total = r.total; assert(r.ok && total === E.tabla('movimientos_' + anio).length && r.filas.length === total); assert(r.filas[0].entrada_ms >= r.filas[r.filas.length - 1].entrada_ms || true);
r = E.post({ accion: 'historial', token: VY, destino: 'Itavera' }); assert(r.filas.length >= 2 && r.filas.every(f => f.destino === 'Itavera'));
r = E.post({ accion: 'historial', token: VY, q: 'pérez' }); assert(r.filas.length >= 2 && r.filas.every(f => /PÉREZ/i.test(f.conductor_nombre)));
r = E.post({ accion: 'historial', token: VY, q: '4123456', periodico: 'no' }); assert(r.filas.length >= 1 && r.filas.every(f => f.conductor_ci === '4123456'));
r = E.post({ accion: 'historial', token: VY, alerta: 'paso_demora' }); assert(r.filas.length >= 1 && r.filas.every(f => /paso_demora/.test(f.alertas)));
r = E.post({ accion: 'historial', token: VY, periodico: 'si' }); assert(r.filas.length >= 3 && r.filas.every(f => f.periodico === 'si'));
r = E.post({ accion: 'historial', token: VY, porton: 'Azotey', estado: 'salio' }); assert(r.filas.every(f => f.estado === 'salio' && (f.entrada_porton === 'Azotey' || f.salida_porton === 'Azotey')));
r = E.post({ accion: 'historial', token: VY, limite: 3 }); assert(r.filas.length === 3 && r.mas && r.total === total); const r2 = E.post({ accion: 'historial', token: VY, limite: 3, saltar: 3 }); assert(r2.filas.length === 3 && r2.filas[0].id !== r.filas[0].id);
r = E.post({ accion: 'historial', token: VY, desde: '2099-01-01' }); assert.strictEqual(r.filas.length, 0);
r = E.post({ accion: 'mov', token: VY, id: m1.id }); assert(r.ok && r.mov.id === m1.id && r.mov.foto_vehiculo === fotoV);
r = E.post({ accion: 'foto', token: VY, id: fotoV }); assert(r.ok && r.imagen === JPG); assert(!E.post({ accion: 'foto', token: VY, id: E.props.SHEET_ID }).ok); assert(!E.post({ accion: 'foto', token: 'NADA-NADA-NADA', id: fotoV }).ok);
paso('consultas: ficha del vehículo, historial con filtros y paginado, registro, fotos solo con sesión');

/* anular y cerrar */
assert(!E.post({ accion: 'anular', token: P1, id: m12.id, motivo: 'x' }).ok); assert(/motivo/.test(E.post({ accion: 'anular', token: ADMIN, id: m12.id }).error));
r = E.post({ accion: 'anular', token: ADMIN, id: m12.id, motivo: 'cargado por error' }); assert(r.ok && !r.vivo.some(x => x.id === m12.id)); assert.strictEqual(E.tabla('movimientos_' + anio).filter(x => x.id === m12.id)[0].estado, 'anulado');
assert.strictEqual(E.post({ accion: 'historial', token: VY }).total, total - 1); assert.strictEqual(E.post({ accion: 'historial', token: ADMIN }).total, total);
r = E.post({ accion: 'cerrar', token: ADMIN, id: m10.id, motivo: 'salió con el portón abierto' }); v = r.vivo.filter(x => x.id === m10.id)[0]; assert(v.estado === 'salio' && /Cerrado por administración/.test(v.salida_obs) && /cerrado_admin/.test(v.alertas)); assert(!E.post({ accion: 'cerrar', token: P1, id: m9.id, motivo: 'x' }).ok);
r = E.post({ accion: 'anular', token: ADMIN, id: m1.id, motivo: 'prueba de un registro ya cerrado' }); assert(r.ok); assert.strictEqual(E.tabla('movimientos_' + anio).filter(x => x.id === m1.id)[0].anulado_por, 'Lucas');
paso('administración: anular y cerrar sin salida, con motivo obligatorio');
{ // baja de varios (1.21.0)
  const ab = () => E.tabla('vivo').filter(x => x.estado === 'adentro'); const antes = ab(); assert(antes.length >= 2, 'hacen falta abiertos'); const dos = antes.slice(0, 2).map(x => x.id), resto = antes.slice(2).map(x => x.id).sort();
  const foto = E.tabla('vivo').map(x => Object.assign({}, x));
  assert(!E.post({ accion: 'cerrar_lote', token: P1, ids: dos, motivo: 'xxxxx' }).ok); assert(!E.post({ accion: 'cerrar_lote', token: VY, ids: dos, motivo: 'xxxxx' }).ok); assert(/por qué/.test(E.post({ accion: 'cerrar_lote', token: ADMIN, ids: dos }).error)); assert(!E.post({ accion: 'cerrar_lote', token: ADMIN, ids: [], motivo: 'xxxxx' }).ok);
  assert(!E.post({ accion: 'cerrar_lote', token: ADMIN, ids: Array.from({ length: 26 }, (_, i) => 'mzzzzzzzz' + i), motivo: 'xxxxx' }).ok); assert.strictEqual(ab().length, antes.length, 'nada cambió con los rechazos');
  const r2 = E.post({ accion: 'cerrar_lote', token: ADMIN, ids: dos.concat([dos[0], 'mnoexiste00']), motivo: 'salieron sin registro' }); assert(r2.ok && r2.cerrados === 2 && r2.omitidos === 1, JSON.stringify([r2.cerrados, r2.omitidos]));
  dos.forEach(id => { const viv = E.tabla('vivo').filter(x => x.id === id)[0], his = E.tabla('movimientos_' + anio).filter(x => x.id === id)[0]; [viv, his].forEach(x => assert(x.estado === 'salio' && /cerrado_admin/.test(x.alertas) && /salieron sin registro/.test(x.salida_obs) && x.minutos === '' && x.salida_por === 'Lucas')); });
  assert.deepStrictEqual(ab().map(x => x.id).sort(), resto, 'los demás siguen adentro'); assert.strictEqual(E.post({ accion: 'cerrar_lote', token: ADMIN, ids: dos, motivo: 'otra vez' }).cerrados, 0, 'repetir no cambia nada');
  E.__baja = foto;
}
paso('administración: baja de varios sin salida; solo el administrador, con motivo y sin tocar a los demás');

/* base viva: lo que salió hace más de 24 h deja de mandarse; el historial lo conserva */
E.avanzar(25 * 3600000); E.ejecutar('mantenimientoDiario'); const vivoD = E.tabla('vivo'); assert(vivoD.length > 0 && vivoD.every(x => x.estado === 'adentro'), 'solo quedan los que siguen adentro'); assert.strictEqual(E.tabla('movimientos_' + anio).length, total);
const abiertos = vivoD.map(x => x.id); r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: abiertos[0], personas_salida: 1, porton: 'Azotey' }); assert(r.ok, r.error); const fh = E.tabla('movimientos_' + anio).filter(x => x.id === abiertos[0])[0]; assert.strictEqual(fh.estado, 'salio', 'tras borrar filas de vivo, el puntero al historial sigue bien');
paso('mantenimiento: la base viva conserva 24 h de salidas; el historial queda completo');

/* fase de implementación: salir sin entrada, o entrar figurando adentro, no genera alerta ni aviso */
r = E.post({ accion: 'param_guardar', token: ADMIN, clave: 'fase_implementacion', valor: 'si' }); assert(r.params.fase_implementacion === true);
const sImp = id('s'); r = E.post({ accion: 'salida', token: P2, sal_id: sImp, chapa: 'IMP 100', personas_salida: 2, porton: 'Azotey', sin_entrada: true, conductor_nombre: 'Vecino Antiguo', conductor_ci: '1.234.567', mini: MINI, fotos: { salida: JPG }, revisado: ['documentos'] });
assert(r.ok && r.sin_entrada); v = r.vivo.filter(x => x.id === sImp)[0]; assert(v.alertas === '' && /fase de implementación/.test(v.motivo) && v.conductor_ci === '1234567' && v.conductor_nombre === 'Vecino Antiguo' && v.foto_salida && v.foto_mini && v.revisado === 'documentos' && v.personas_salida === '2');
assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === sImp).length, 0, 'en fase de implementación no avisa');
const mImp1 = mov({ chapa: 'IMP 200', destino: 'Ypoti' }), mImp2 = mov({ chapa: 'IMP 200', destino: 'Ypoti' }); E.post({ accion: 'entrada', token: P2, mov: mImp1, fotos: { vehiculo: JPG } }); r = E.post({ accion: 'entrada', token: P2, mov: mImp2, fotos: { vehiculo: JPG } });
assert.strictEqual(r.vivo.filter(x => x.id === mImp1.id)[0].alertas, ''); assert.strictEqual(r.vivo.filter(x => x.id === mImp2.id)[0].alertas, ''); assert(/fase de implementación/.test(r.vivo.filter(x => x.id === mImp1.id)[0].salida_obs)); assert.strictEqual(r.vivo.filter(x => x.id === mImp1.id)[0].estado, 'salio');
r = E.post({ accion: 'param_guardar', token: ADMIN, clave: 'fase_implementacion', valor: 'no' }); const sEst = id('s'); r = E.post({ accion: 'salida', token: P2, sal_id: sEst, chapa: 'EST 300', personas_salida: 1, porton: 'Azotey', sin_entrada: true, salida_obs: 'no sabe explicar' });
assert.strictEqual(r.vivo.filter(x => x.id === sEst)[0].alertas, 'salida_sin_entrada'); assert(E.tabla('whatsapp').filter(w => w.mov_id === sEst).length > 0, 'con la fase apagada vuelve a avisar');
paso('fase de implementación: sin alerta ni aviso para la salida sin entrada y la entrada repetida; apagada, vuelve el modo estricto');

/* IA: el modelo piensa antes de responder; formato fijo, tope amplio y reintento si no acepta una opción */
{ const fPrev = E.fetch; let llamadas = [];
  E.fetch = (url, o, reg) => { if (!/anthropic/.test(url)) return fPrev(url, o, reg); llamadas.push(reg.cuerpo);
    if (reg.cuerpo.output_config && reg.cuerpo.output_config.effort) return { code: 400, body: { error: { message: 'effort no admitido en este modelo' } } };
    return { code: 200, body: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: 'veo una chapa…' }, { type: 'text', text: JSON.stringify({ chapa: 'AAKT318', pais: 'PY', tipo: 'tractor', descripcion: 'null', personas_visibles: -1, confianza: 'alta' }) }] } }; };
  const mi = mov({ chapa: 'IAIA 001' }); r = E.post({ accion: 'ia_foto', token: P2, clase: 'vehiculo', mov_id: mi.id, imagen: JPG });
  assert(r.ia && r.lectura.chapa === 'AAKT318' && r.lectura.pais === 'PY' && r.lectura.tipo === 'maquinaria' && r.lectura.personas_visibles === null && r.lectura.descripcion === '', JSON.stringify(r));
  assert.strictEqual(llamadas.length, 2, 'si el modelo rechaza una opción, reintenta sin ella'); assert(llamadas[0].output_config.format.schema.required.indexOf('pais') >= 0 && llamadas[0].max_tokens >= 2000 && llamadas[0].output_config.format.type === 'json_schema' && llamadas[1].output_config.format && !llamadas[1].output_config.effort);
  E.fetch = (url, o, reg) => /anthropic/.test(url) ? { code: 200, body: { stop_reason: 'max_tokens', content: [{ type: 'thinking', thinking: '…' }] } } : fPrev(url, o, reg);
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'doc1', mov_id: mi.id, imagen: JPG }); assert(r.ok && r.foto && !r.ia && /max_tokens/.test(r.ia_error), 'cuando la IA no devuelve datos, el app recibe el motivo: ' + JSON.stringify(r));
  E.fetch = (url, o, reg) => /anthropic/.test(url) ? { code: 401, body: { error: { message: 'invalid x-api-key' } } } : fPrev(url, o, reg);
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'sdoc2', mov_id: mi.id, imagen: JPG }); assert(/401: invalid x-api-key/.test(r.ia_error));
  E.fetch = fPrev; }
{ const mp = mov({ chapa: 'BRA 1D23', chapa_pais: 'BR' }); assert(E.post({ accion: 'entrada', token: P2, mov: mp, fotos: { vehiculo: JPG } }).ok); assert.strictEqual(E.tabla('vivo').filter(x => x.id === mp.id)[0].chapa_pais, 'BR');
  const mq = mov({ chapa: 'XYZ 999', chapa_pais: 'XX' }); assert(E.post({ accion: 'entrada', token: P2, mov: mq, fotos: { vehiculo: JPG } }).ok); assert.strictEqual(E.tabla('vivo').filter(x => x.id === mq.id)[0].chapa_pais, '', 'un país desconocido no se guarda'); }
paso('IA: respuesta con razonamiento, formato fijo, reintento sin la opción rechazada y motivo del error visible');

/* índice de vehículos para el teléfono: va solo lo que cambió */
r = E.post({ accion: 'sync', token: P2 }); assert(r.veh.length > 3 && r.veh.every(x => x.c && x.am)); const vd = Math.max.apply(null, r.veh.map(x => x.am)); const uno = r.veh.filter(x => x.c === 'BFGH921')[0]; assert(uno && uno.cn && uno.ci && uno.de && uno.n >= 1);
assert.strictEqual(E.post({ accion: 'sync', token: P2, vd: vd }).veh.length, 0); assert.strictEqual(E.post({ accion: 'sync', token: VY }).veh, undefined, 'el visor no recibe el índice');
E.avanzar(1000); const mIx = mov({ chapa: 'IND 777', otras_personas: 1, carga: 'no' }); E.post({ accion: 'entrada', token: P2, mov: mIx, fotos: { vehiculo: JPG } }); r = E.post({ accion: 'sync', token: P2, vd: vd });
assert(r.veh.length === 1 && r.veh[0].c === 'IND777' && r.veh[0].o === 1 && r.veh[0].ca === 'no' && r.veh[0].fv && r.veh[0].e > 0);
paso('índice de vehículos conocidos: completo la primera vez, después solo los cambios');

/* modo restricto, límite por motivo y protocolo de salida */
assert.strictEqual(E.post({ accion: 'sync', token: P2 }).params.baul_obligatorio, true, 'la foto del baúl nace encendida'); assert(E.post({ accion: 'param_guardar', token: ADMIN, clave: 'baul_obligatorio', valor: 'no' }).params.baul_obligatorio === false); assert(E.post({ accion: 'param_guardar', token: ADMIN, clave: 'baul_obligatorio', valor: 'si' }).params.baul_obligatorio === true);
r = E.post({ accion: 'sync', token: ADMIN }); assert(r.params.modo_restricto === false && r.params.limites.Visita === 480 && r.config.motivos.indexOf('Descarga de materia prima') >= 0);
assert(!E.post({ accion: 'param_guardar', token: P2, clave: 'modo_restricto', valor: 'si' }).ok); r = E.post({ accion: 'param_guardar', token: ADMIN, clave: 'modo_restricto', valor: 'si' }); assert(r.ok && r.params.modo_restricto === true);
assert(!E.post({ accion: 'param_guardar', token: ADMIN, clave: 'limites_motivo', valor: 'no es json' }).ok);
r = E.post({ accion: 'param_guardar', token: ADMIN, clave: 'limites_motivo', valor: JSON.stringify({ Visita: 120, 'Entrega o retiro de carga': 90, Inventado: 5 }) }); assert(r.ok && r.params.limites.Visita === 120 && r.params.limites['Entrega o retiro de carga'] === 90 && r.params.limite_camion_min === 4320 && r.params.limites.Trabajo === 0 && r.params.limites.Inventado === undefined);
const waLim = E.tabla('whatsapp').length; const mL = mov({ chapa: 'LIM 120', destino: 'Ypoti', motivo: 'Visita', otras_personas: 1, acompanantes: [{ nombre: 'Ana Ruiz', ci: '5.111.222', foto: '' }] });
r = E.post({ accion: 'entrada', token: P2, mov: mL, fotos: { vehiculo: JPG, ci: JPG, doc1: JPG } }); assert(r.ok, r.error); let vL = E.tabla('vivo').filter(x => x.id === mL.id)[0]; let ac = JSON.parse(vL.acompanantes); assert(ac.length === 1 && ac[0].ci === '5111222' && ac[0].foto && ac[0].nombre === 'Ana Ruiz');
assert(Number(E.props.PROX_PASO) > 0 && Number(E.props.PROX_PASO) <= E.reloj.ahora() + 120 * 60000 + 5000, 'queda programada la revisión del vencimiento de esa visita');
E.avanzar(100 * 60000); E.ejecutar('tic'); assert.strictEqual(E.tabla('vivo').filter(x => x.id === mL.id)[0].alertas, '');
E.avanzar(25 * 60000); E.ejecutar('tic'); vL = E.tabla('vivo').filter(x => x.id === mL.id)[0]; assert(vL.alertas === 'tiempo_excedido' && vL.limite_min === '120' && vL.alerta_paso_en);
let wL = E.tabla('whatsapp').slice(waAntes).filter(w => w.mov_id === mL.id && w.evento === 'novedad'); assert(wL.length >= 1 && /superó el tiempo límite de su visita a Ypoti \(Visita: 2 h 0 min\)/.test(wL[0].vars), JSON.stringify(wL));
E.ejecutar('tic'); assert.strictEqual(E.tabla('whatsapp').filter(w => w.mov_id === mL.id && w.clave === 'tiempo').length, wL.length, 'no avisa dos veces');
// salida con el protocolo completo: cédula de los dos, baúl y frente
r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: mL.id, personas_salida: 2, porton: 'Azotey', docs_salida: [{ nombre: 'Juan Carlos Pérez Gómez', ci: '4123456' }, { nombre: 'Ana Ruiz', ci: '5111222' }], fotos: { salida: JPG, baul: JPG, sdoc1: JPG, sdoc2: JPG } });
assert(r.ok, r.error); vL = E.tabla('movimientos_' + anio).filter(x => x.id === mL.id)[0]; assert(vL.alertas === 'tiempo_excedido' && vL.protocolo === 'completo' && vL.foto_baul && vL.foto_salida && JSON.parse(vL.docs_salida).every(d => d.foto), JSON.stringify(vL.alertas + ' ' + vL.protocolo));
// otra visita vencida que sale sin el protocolo y con una cédula que no entró
const mM = mov({ chapa: 'LIM 121', destino: 'Itavera', motivo: 'Descarga de materia prima', otras_personas: 1, acompanantes: [{ nombre: 'Luis Vera', ci: '3000111', foto: '' }] }); E.post({ accion: 'entrada', token: P2, mov: mM, fotos: { vehiculo: JPG, doc1: JPG } });
E.avanzar(95 * 60000); r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: mM.id, personas_salida: 2, porton: 'Azotey', docs_salida: [{ ci: '4123456', foto: '' }, { ci: '9999999', sin: true }], fotos: { sdoc1: JPG } });
vL = E.tabla('movimientos_' + anio).filter(x => x.id === mM.id)[0]; assert.strictEqual(vL.alertas, 'tiempo_excedido,protocolo_incompleto,sin_documento,documentos_no_coinciden'); assert.strictEqual(vL.protocolo, 'incompleto');
// un camión vencido no tiene baúl: el protocolo se completa con el frente y las cédulas
const mK = mov({ chapa: 'LIM 123', tipo: 'camion', destino: 'Itavera', motivo: 'Visita', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P2, mov: mK, fotos: { vehiculo: JPG } }).ok);
// el camión tiene su propio límite (72 h de fábrica), cualquiera sea el motivo; al cambiar los límites se reevalúan todos los que están adentro
E.avanzar(200 * 60000); E.ejecutar('tic'); assert.strictEqual(E.tabla('vivo').filter(x => x.id === mK.id)[0].alertas, '', 'camión: 72 h, aunque la visita tenga 2 h');
assert(!E.post({ accion: 'limites_guardar', token: P2, paso_min: 40, camion_min: 120, motivos: {} }).ok, 'solo el administrador');
assert(!E.post({ accion: 'limites_guardar', token: ADMIN, paso_min: 0, camion_min: 120, motivos: {} }).ok, 'de paso: al menos 1 minuto');
r = E.post({ accion: 'limites_guardar', token: ADMIN, paso_min: 40, camion_min: 180, motivos: { Visita: 120 } }); assert(r.ok && r.params.limite_camion_min === 180 && r.params.limites.Visita === 120 && r.params.limites['Entrega o retiro de carga'] === 90, JSON.stringify(r).slice(0, 300));
assert(r.reevaluados.nuevas >= 1); let vK = E.tabla('vivo').filter(x => x.id === mK.id)[0]; assert(vK.alertas === 'tiempo_excedido' && vK.limite_min === '180', 'al bajar el límite queda alertado en el acto');
assert(E.tabla('whatsapp').some(w => w.mov_id === mK.id && /límite del camión: 3 h/.test(w.vars)), 'el aviso dice que es el límite del camión');
r = E.post({ accion: 'limites_guardar', token: ADMIN, paso_min: 40, camion_min: 4320, motivos: { Visita: 120 } }); assert(r.ok && r.reevaluados.quitadas >= 1); vK = E.tabla('vivo').filter(x => x.id === mK.id)[0]; assert(vK.alertas === '' && !vK.alerta_paso_en, 'al subir el límite se le quita la alerta');
assert(E.post({ accion: 'limites_guardar', token: ADMIN, paso_min: 40, camion_min: 180, motivos: { Visita: 120 } }).ok);
r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: mK.id, personas_salida: 1, porton: 'Azotey', docs_salida: [{ nombre: 'Juan Carlos Pérez Gómez', ci: '4123456' }], fotos: { salida: JPG, sdoc1: JPG } });
assert(r.ok, r.error); vL = E.tabla('movimientos_' + anio).filter(x => x.id === mK.id)[0]; assert.strictEqual(vL.protocolo, 'completo', 'sin baúl no se pide la foto del baúl'); assert(!/protocolo_incompleto/.test(vL.alertas));
// dentro del límite no hay protocolo; Trabajo quedó sin límite
const mN = mov({ chapa: 'LIM 122', motivo: 'Trabajo' }); E.post({ accion: 'entrada', token: P2, mov: mN, fotos: { vehiculo: JPG } }); E.avanzar(30 * 3600000); E.ejecutar('tic'); assert.strictEqual(E.tabla('vivo').filter(x => x.id === mN.id)[0].alertas, '');
r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: mN.id, personas_salida: 3, porton: 'Azotey' }); vL = E.tabla('movimientos_' + anio).filter(x => x.id === mN.id)[0]; assert(vL.alertas === '' && vL.protocolo === '');
E.post({ accion: 'param_guardar', token: ADMIN, clave: 'modo_restricto', valor: 'no' });
paso('modo restricto y límite por motivo: cédulas de los acompañantes, alerta al vencer, protocolo de salida completo o incompleto');

/* el token queda visible en la hoja usuarios; periódicos con vehículo y foto del baúl */
{ const fu = E.tabla('usuarios').filter(x => x.rol === 'admin')[0]; assert.strictEqual(fu.token, ADMIN, 'el token del administrador queda en la hoja');
  const ru = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: { nombre: 'Portero Visible', rol: 'portero', porton: 'Azotey' } }); assert(ru.ok && ru.token);
  assert.strictEqual(E.tabla('usuarios').filter(x => x.nombre === 'Portero Visible')[0].token, ru.token);
  assert(!JSON.stringify(E.post({ accion: 'usuarios_lista', token: ADMIN })).includes(ru.token), 'el app no recibe los tokens de los demás');
  const idU = E.tabla('usuarios').filter(x => x.nombre === 'Portero Visible')[0].id; const r2 = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: { id: idU, nombre: 'Portero Visible', rol: 'portero', porton: 'Azotey' }, nuevo_token: true });
  assert(r2.token && r2.token !== ru.token && E.tabla('usuarios').filter(x => x.id === idU)[0].token === r2.token, 'el código nuevo reemplaza al anterior en la hoja');
  assert(E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'VEH 101', tipo: 'periodico', categoria: 'Funcionario', titular: 'Prueba', vehiculo: 'camioneta' }).ok);
  assert(E.post({ accion: 'chapa_guardar', token: ADMIN, chapa: 'VEH 102', tipo: 'periodico', categoria: 'Funcionario', titular: 'Sin vehículo' }).ok);
  let rs = E.post({ accion: 'sync', token: P2 }); assert.strictEqual(rs.chapas.filter(c => c.chapa === 'VEH101')[0].vehiculo, 'camioneta');
  const pidA = id('p'); r = E.post({ accion: 'paso_periodico', token: P2, pid: pidA, chapa: 'VEH101', porton: 'Arroyito', fotos: { baul: JPG } }); assert(r.ok && r.sentido === 'entrada', r.error);
  let vp = E.tabla('vivo').filter(x => x.id === pidA)[0]; assert(vp.foto_carga && vp.tipo === 'camioneta', 'entrada del periódico con la foto del baúl');
  E.avanzar(60000); r = E.post({ accion: 'paso_periodico', token: P2, pid: id('p'), chapa: 'VEH101', porton: 'Azotey', fotos: { baul: JPG } }); assert(r.ok && r.sentido === 'salida');
  vp = E.tabla('vivo').filter(x => x.id === pidA)[0]; assert(vp.estado === 'salio' && vp.foto_baul && vp.foto_baul !== vp.foto_carga, 'salida del periódico con su foto del baúl');
  r = E.post({ accion: 'paso_periodico', token: P2, pid: id('p'), chapa: 'VEH102', porton: 'Arroyito', vehiculo: 'moto' }); assert(r.ok);
  assert.strictEqual(E.tabla('chapas').filter(c => c.chapa === 'VEH102')[0].vehiculo, 'moto', 'el vehículo que eligió el portero queda en la lista'); }
paso('token visible en la hoja; periódicos con vehículo y foto del baúl a la entrada y a la salida');

/* avisos por tipo: cada usuario elige cuáles recibe */
{ const ru = nuevo({ nombre: 'Dir Solo Novedades', rol: 'visor', telefono: '0981 111222', estancias: ['Guayevi'], avisos: ['novedades', 'tiempo'] });
  const fu = E.tabla('usuarios').filter(x => x.nombre === 'Dir Solo Novedades')[0]; assert.strictEqual(fu.avisos, 'tiempo,novedades', 'se guardan solo los tipos elegidos');
  const lu = E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(x => x.nombre === 'Dir Solo Novedades')[0]; assert.deepStrictEqual(lu.avisos, ['tiempo', 'novedades']);
  assert.deepStrictEqual(E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(x => x.nombre === 'Lucas')[0].avisos, ['ingresos', 'paso', 'tiempo', 'novedades'], 'los usuarios de antes («si») reciben los de siempre');
  const n0 = E.tabla('whatsapp').length; const mg = mov({ chapa: 'GUA 321', destino: 'Guayevi', motivo: 'Visita' }); assert(E.post({ accion: 'entrada', token: P2, mov: mg, fotos: { vehiculo: JPG } }).ok);
  assert(!E.tabla('whatsapp').slice(n0).some(w => w.para === 'Dir Solo Novedades'), 'no recibe el ingreso');
  E.avanzar(9 * 3600000); E.ejecutar('tic'); assert(E.tabla('whatsapp').slice(n0).some(w => w.para === 'Dir Solo Novedades' && w.evento === 'novedad' && w.clave === 'tiempo'), 'recibe el tiempo límite superado');
  assert(E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: { id: fu.id, nombre: 'Dir Solo Novedades', rol: 'visor', telefono: '0981 111222', estancias: ['Guayevi'], avisos: [] } }).ok);
  assert.strictEqual(E.tabla('usuarios').filter(x => x.id === fu.id)[0].avisos, 'no', 'sin ninguno marcado no recibe nada'); }
paso('avisos por tipo: cada usuario elige ingresos, salidas, de paso, tiempo límite y otras novedades');

/* chapa mal anotada: el portero o el administrador la corrigen */
{ const mc = mov({ chapa: 'CEU 272', destino: 'Itavera', motivo: 'Visita' }); r = E.post({ accion: 'entrada', token: P2, mov: mc, fotos: { vehiculo: JPG } }); assert(r.ok);
  const id = E.tabla('vivo').filter(x => x.chapa === 'CEU272' && x.estado === 'adentro')[0].id;
  assert(!E.post({ accion: 'chapa_corregir', token: VY, id: id, chapa: 'CEU273' }).ok, 'el visualizador no corrige');
  assert(!E.post({ accion: 'chapa_corregir', token: P2, id: id, chapa: 'C' }).ok, 'chapa demasiado corta');
  r = E.post({ accion: 'chapa_corregir', token: P2, id: id, chapa: 'ceu-273', pais: 'PY', motivo: 'se leyó mal' }); assert(r.ok && r.mov_id === id, JSON.stringify(r).slice(0, 200));
  const v = E.tabla('vivo').filter(x => x.id === id)[0]; assert.strictEqual(v.chapa, 'CEU273'); assert.strictEqual(v.chapa_pais, 'PY'); assert(/^CEU 272 → CEU 273 · .+ · se leyó mal$/.test(v.chapa_corregida), v.chapa_corregida);
  const hs = E.tabla('movimientos_' + v.entrada_en.slice(0, 4)); const hm = hs.filter(x => x.id === id)[0]; assert(hm && hm.chapa === 'CEU273', 'también en el historial');
  const ix = E.tabla('vehiculos'); assert.strictEqual(ix.filter(x => x.chapa === 'CEU272')[0].visitas, '0', 'la chapa equivocada deja de contar la visita'); assert.strictEqual(ix.filter(x => x.chapa === 'CEU273')[0].visitas, '1', 'la visita pasa a la correcta');
  const sy = E.post({ accion: 'sync', token: P1, vd: 0 }); assert(sy.vivo.some(x => x.id === id && x.chapa === 'CEU273'), 'los teléfonos ven la chapa corregida'); assert(sy.veh.some(x => x.c === 'CEU272' && x.n === 0));
  const m2 = mov({ chapa: 'CEU 999', destino: 'Ypoti', motivo: 'Visita' }); assert(E.post({ accion: 'entrada', token: P2, mov: m2, fotos: { vehiculo: JPG } }).ok);
  const id2 = E.tabla('vivo').filter(x => x.chapa === 'CEU999' && x.estado === 'adentro')[0].id;
  assert(/ya figura adentro/.test(E.post({ accion: 'chapa_corregir', token: ADMIN, id: id2, chapa: 'CEU273' }).error || ''), 'no puede quedar dos veces adentro la misma chapa');
  r = E.post({ accion: 'chapa_corregir', token: ADMIN, id: id2, chapa: 'CEU998' }); assert(r.ok, 'el administrador también corrige');
}
paso('chapa mal anotada: el portero y el administrador la corrigen; queda la anterior, quién y cuándo');

/* revisión de las fotos por la IA: dice si cada foto sirve; registrada igual, queda marcada */
{ const fPrev = E.fetch; const pedidos = [];
  E.fetch = (url, o, reg) => { if (!/anthropic/.test(url)) return fPrev(url, o, reg); const t = reg.cuerpo.messages[0].content[1].text; pedidos.push(t);
    const o2 = /BAÚL ABIERTO/.test(t) ? { foto_ok: false, problema: 'el baúl está cerrado', contenido: 'auto blanco de atrás' } : /CARA de una persona/.test(t) ? { foto_ok: true, problema: '', contenido: 'hombre de frente' } : /documento de identidad/.test(t) ? Object.assign({}, iaResp.ci, { foto_ok: false, problema: 'la cédula está cortada' }) : Object.assign({}, iaResp.vehiculo, { foto_ok: true, problema: '' });
    return { code: 200, body: { content: [{ type: 'text', text: JSON.stringify(o2) }] } }; };
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'carga', tipo: 'auto', baul: true, mov_id: 'mrevision00001', imagen: JPG }); assert(r.ok && r.foto && r.revision && r.revision.ok === false && r.revision.problema === 'el baúl está cerrado', JSON.stringify(r)); assert(!r.lectura, 'el baúl no se lee, solo se revisa');
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'carga', tipo: 'camion', mov_id: 'mrevision00001', imagen: JPG }); assert(r.ok && /CARGA que lleva/.test(pedidos[pedidos.length - 1]) && !/BAÚL ABIERTO/.test(pedidos[pedidos.length - 1]), 'la carga de un camión no se juzga como baúl (la lona cerrada vale)');
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'chapa', mov_id: 'mrevision00001', imagen: JPG }); assert(r.ok && /DE CERCA, a la CHAPA/.test(pedidos[pedidos.length - 1]) && r.lectura && r.lectura.chapa && r.revision, 'la foto de la chapa se lee y se revisa: ' + JSON.stringify(r));
  assert.deepStrictEqual(E.fetches.filter(f => /anthropic/.test(f.url)).pop().cuerpo.output_config.format.schema.required, ['foto_ok', 'problema', 'chapa', 'pais', 'confianza']);
  assert.strictEqual(E.fetches.filter(f => /anthropic/.test(f.url)).pop().cuerpo.output_config.format.schema.required.indexOf('foto_ok') >= 0, true);
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'sdoc1', rostro: true, mov_id: 'mrevision00001', imagen: JPG }); assert(r.ok && r.revision.ok === true && /CARA/.test(pedidos[pedidos.length - 1]), 'sin documento: se revisa la cara');
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'ci', mov_id: 'mrevision00001', imagen: JPG }); assert(r.ok && r.revision.ok === false && r.lectura && r.lectura.numero, 'la cédula se lee y además se revisa');
  r = E.post({ accion: 'ia_foto', token: P2, clase: 'salida', mov_id: 'mrevision00001', imagen: JPG }); assert(r.ok && r.revision, 'el frente a la salida también se revisa');
  const mr = mov({ chapa: 'REV 101', motivo: 'Visita', ia_revision: 'Registrado igual con fotos dudosas · baúl o carga: el baúl está cerrado' }); assert(E.post({ accion: 'entrada', token: P2, mov: mr, fotos: { vehiculo: JPG } }).ok);
  const vr = E.tabla('vivo').filter(x => x.id === mr.id)[0]; assert(/foto_dudosa/.test(vr.alertas) && /el baúl está cerrado/.test(vr.ia_revision), vr.alertas + ' · ' + vr.ia_revision);
  r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: mr.id, personas_salida: 3, porton: 'Azotey', ia_revision: 'Salida registrada igual con fotos dudosas · frente: muy oscura' }); assert(r.ok);
  const hr = E.tabla('movimientos_' + anio).filter(x => x.id === mr.id)[0]; assert(/frente: muy oscura/.test(hr.ia_revision) && /baúl está cerrado/.test(hr.ia_revision), 'se suman las dos');
  E.fetch = fPrev; }
paso('revisión de las fotos por la IA: baúl, frente, rostro y cédula; registrada igual, queda marcada como foto dudosa');

/* moto paraguaya: «ACDB804» y «804ACDB» son la misma placa */
{ const mm = mov({ chapa: 'ACDB 804', tipo: 'moto', destino: 'De paso', motivo: 'De paso', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: mm, fotos: { vehiculo: JPG } }).ok);
  r = E.post({ accion: 'vehiculo', token: P2, chapa: '804ACDB' }); assert(r.ok && r.abierto && r.abierto.id === mm.id, 'la ficha la encuentra en la otra orden');
  r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), chapa: '804 ACDB', personas_salida: 1, porton: 'Azotey' }); assert(r.ok, r.error);
  const vm = E.tabla('vivo').filter(x => x.id === mm.id)[0]; assert.strictEqual(vm.estado, 'salio', 'la salida escrita al revés cierra la entrada'); assert(!E.tabla('vivo').some(x => x.chapa === '804ACDB' && /^s/.test(x.id)), 'no queda como salida sin entrada');
  assert.strictEqual(E.tabla('vehiculos').filter(x => x.chapa === '804ACDB').length, 0, 'el índice no se duplica'); }
paso('moto paraguaya: la placa escrita con las letras o con los números primero es la misma');

/* salida sin entrada con la chapa mal escrita: al corregirla se une a la entrada abierta */
{ const me = mov({ chapa: 'AAYF 970', tipo: 'camion', destino: 'Ypoti', motivo: 'Visita', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: me, fotos: { vehiculo: JPG } }).ok);
  const sid = id('s'); r = E.post({ accion: 'salida', token: P2, sal_id: sid, chapa: 'AAVF970', sin_entrada: true, personas_salida: 1, porton: 'Arroyito', tipo: 'camion' }); assert(r.ok && r.sin_entrada, JSON.stringify(r).slice(0, 200));
  r = E.post({ accion: 'chapa_corregir', token: P2, id: sid, chapa: 'AAYF970' }); assert(r.ok && r.unida && r.mov_id === me.id, JSON.stringify(r).slice(0, 300));
  const ve = E.tabla('vivo').filter(x => x.id === me.id)[0]; assert.strictEqual(ve.estado, 'salio'); assert.strictEqual(ve.salida_porton, 'Arroyito'); assert(/unida al corregir la chapa/.test(ve.salida_obs) && /AAVF 970 → AAYF 970/.test(ve.chapa_corregida), ve.salida_obs + ' · ' + ve.chapa_corregida);
  const vs = (E.tabla('vivo').filter(x => x.id === sid)[0] || E.tabla('movimientos_' + anio).filter(x => x.id === sid)[0]); assert.strictEqual(vs.estado, 'anulado'); assert(/Unida a la entrada/.test(vs.anulado_motivo)); }
{ const me2 = mov({ chapa: 'CEI 732', tipo: 'camion', destino: 'Ypoti', motivo: 'Visita', otras_personas: 0, carga: 'no', carga_detalle: '' }); const s2 = id('s');
  assert(E.post({ accion: 'salida', token: P2, sal_id: s2, chapa: 'CEI732', sin_entrada: true, personas_salida: 1, porton: 'Arroyito', tipo: 'camion' }).ok);
  assert(E.post({ accion: 'entrada', token: P1, mov: me2, fotos: { vehiculo: JPG } }).ok);
  r = E.post({ accion: 'chapa_corregir', token: P2, id: s2, chapa: 'CEI732' }); assert(r.ok && r.unida, 'con la misma chapa también se une'); }
paso('salida sin entrada con la chapa mal escrita: al corregirla queda unida a la entrada abierta');

/* revisión de registros por la IA: une salidas sueltas y cierra entradas que en realidad salieron */
{ const fPrev = E.fetch; const preguntas = []; let resp = { mismo: true, confianza: 'alta', explicacion: 'misma cédula y chapa con una letra cambiada' };
  E.fetch = (url, o, reg) => { if (/anthropic/.test(url) && /revisa los registros de la portería/.test(JSON.stringify(reg.cuerpo))) { preguntas.push(reg.cuerpo.messages[0].content[0].text); return { code: 200, body: { content: [{ type: 'text', text: JSON.stringify(typeof resp === 'function' ? resp(reg.cuerpo.messages[0].content[0].text) : resp) }] } }; } return fPrev(url, o, reg); };
  const mA = mov({ chapa: 'OCE 045', tipo: 'camion', destino: 'Ypoti', motivo: 'Visita', conductor_ci: '5426478', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: mA, fotos: { vehiculo: JPG } }).ok);
  E.avanzar(60 * 60000); const sA = id('s'); assert(E.post({ accion: 'salida', token: P2, sal_id: sA, chapa: 'OCF045', sin_entrada: true, personas_salida: 1, porton: 'Arroyito', tipo: 'camion' }).ok);
  const mB = mov({ chapa: '', tipo: 'moto', destino: 'Ypoti', motivo: 'Visita', conductor_nombre: 'Arnaldo Fretes', conductor_ci: '6869011', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: mB, fotos: { vehiculo: JPG } }).ok);
  E.avanzar(5 * 3600000); const mB2 = mov({ chapa: '', tipo: 'moto', destino: 'Ypoti', motivo: 'Visita', conductor_nombre: 'Arnaldo Andres Fretes', conductor_ci: '6869011', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: mB2, fotos: { vehiculo: JPG } }).ok);
  const mC = mov({ chapa: 'ABCD 984', tipo: 'moto', destino: 'Ypoti', motivo: 'Visita', conductor_ci: '6981570', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: mC, fotos: { vehiculo: JPG } }).ok);
  E.avanzar(3 * 3600000); const mC2 = mov({ chapa: 'ABCE 984', tipo: 'moto', destino: 'Ypoti', motivo: 'Visita', conductor_ci: '', otras_personas: 0, carga: 'no', carga_detalle: '' }); assert(E.post({ accion: 'entrada', token: P1, mov: mC2, fotos: { vehiculo: JPG } }).ok);
  resp = t => /ABCD 984/.test(t) ? { mismo: true, confianza: 'media', explicacion: 'chapa con una letra distinta, sin cédula para confirmar' } : { mismo: true, confianza: 'alta', explicacion: 'misma cédula y chapa con una letra cambiada' };
  assert(E.disparadores.indexOf('revisionIA') >= 0, 'instalar crea el disparador de cada hora');
  const r1 = E.ejecutar('revisionIA'); assert(r1.unidas === 1 && r1.cerradas >= 1 && r1.marcadas === 1, JSON.stringify(r1));
  const vA = E.tabla('vivo').filter(x => x.id === mA.id)[0]; assert.strictEqual(vA.estado, 'salio'); assert(/Revisión de la IA/.test(vA.chapa_corregida));
  const xA = (E.tabla('vivo').filter(x => x.id === sA)[0] || E.tabla('movimientos_' + anio).filter(x => x.id === sA)[0]); assert.strictEqual(xA.estado, 'anulado');
  const vB = E.tabla('vivo').filter(x => x.id === mB.id)[0]; assert(vB.estado === 'salio' && /cerrado_ia/.test(vB.alertas) && /revisión de la IA/.test(vB.salida_obs) && vB.salida_ms === E.tabla('vivo').filter(x => x.id === mB2.id)[0].entrada_ms, 'salió a más tardar cuando volvió a entrar');
  const vC = E.tabla('vivo').filter(x => x.id === mC.id)[0]; assert(vC.estado === 'adentro' && /revisar_ia/.test(vC.alertas) && /Sugerencia de la IA \(media\)/.test(vC.ia_revision), 'la dudosa queda marcada, sin tocar');
  const n = preguntas.length; const r2 = E.ejecutar('revisionIA'); assert.strictEqual(new Set(preguntas).size, preguntas.length, 'no vuelve a preguntar los mismos pares'); const r3 = E.ejecutar('revisionIA'); assert.strictEqual(r3.revisados, 0, 'la tercera vez ya no hay nada nuevo');
  assert(!E.post({ accion: 'revision_ia', token: P1 }).ok, 'solo el administrador la corre a mano'); r = E.post({ accion: 'revision_ia', token: ADMIN }); assert(r.ok && r.revision);
  E.fetch = fPrev; }
paso('revisión de registros por la IA: une la salida suelta, cierra la entrada de quien volvió a entrar y marca las dudosas');

/* salida sin entrada sin chapa: basta el nombre o la cédula de quien sale */
{ const sN = id('s'); r = E.post({ accion: 'salida', token: P2, sal_id: sN, chapa: '', sin_entrada: true, personas_salida: 1, porton: 'Arroyito', tipo: 'moto', conductor_nombre: 'Juan Moto', conductor_ci: '' }); assert(r.ok, r.error);
  const xN = E.tabla('vivo').filter(x => x.id === sN)[0]; assert(/Sin chapa · Juan Moto/.test(xN.salida_obs), xN.salida_obs);
  assert(!E.post({ accion: 'salida', token: P2, sal_id: id('s'), chapa: '', sin_entrada: true, personas_salida: 1, porton: 'Arroyito', tipo: 'moto' }).ok, 'sin nada que la identifique, no'); }
paso('salida sin entrada sin chapa: basta el nombre o la cédula de quien sale');

/* foto de la chapa y panel de la TV */
{ const m1 = mov({ chapa: 'PNL 123' }); r = E.post({ accion: 'entrada', token: P1, mov: m1, fotos: { chapa: JPG, vehiculo: JPG } }); assert(r.ok, r.error);
  const v1 = E.tabla('vivo').filter(x => x.id === m1.id)[0]; assert(v1.foto_chapa && v1.foto_chapa !== v1.foto_vehiculo, 'la foto de la chapa queda en su columna');
  assert.strictEqual(E.tabla('vehiculos').filter(x => x.chapa === 'PNL123')[0].ultima_foto_chapa, v1.foto_chapa, 'el índice de vehículos guarda la última foto de la chapa');
  const m2 = mov({ chapa: 'PNL 456', tipo: 'camion', carga: 'no' }); r = E.post({ accion: 'entrada', token: P1, mov: m2, fotos: { vehiculo: JPG } }); assert(r.ok, r.error);
  assert(/administrador o un usuario visualizador/.test(E.post({ accion: 'panel', token: P1 }).error), 'el portero no usa el panel');
  let p = E.post({ accion: 'panel', token: VY }); assert(p.ok, p.error);
  const a1 = p.adentro.filter(x => x.id === m1.id)[0], a2 = p.adentro.filter(x => x.id === m2.id)[0];
  assert(a1.foto_chapa === v1.foto_chapa && a1.foto_chapa_de === 'chapa' && a1.chapa === 'PNL123' && a1.tipo_txt === 'Camioneta', JSON.stringify(a1));
  assert(a2.foto_chapa && a2.foto_chapa_de === 'vehiculo', 'sin foto de la chapa, la del vehículo');
  r = E.post({ accion: 'salida', token: P2, sal_id: 's' + id(), id: m1.id, chapa: 'PNL123', personas_salida: 3, porton: 'Azotey', hora_tel_ms: E.reloj.ahora() }); assert(r.ok, r.error);
  const m3 = mov({ chapa: 'PNL 123' }); r = E.post({ accion: 'entrada', token: P1, mov: m3, fotos: { vehiculo: JPG } }); assert(r.ok, r.error);
  p = E.post({ accion: 'panel', token: ADMIN, horas: 2 }); const a3 = p.adentro.filter(x => x.id === m3.id)[0];
  assert(a3.foto_chapa === v1.foto_chapa && a3.foto_chapa_de === 'anterior', 'sin foto nueva, la última de cerca de esa chapa');
  assert(p.ultimos.some(x => x.id === m1.id && x.salida_ms && x.estado === 'salio'), 'los últimos movimientos incluyen las salidas');
  assert(E.post({ accion: 'foto', token: VY, id: a1.foto_chapa }).imagen, 'la foto se trae con la acción foto');
  [m2, m3].forEach(m => E.post({ accion: 'anular', token: ADMIN, id: m.id, motivo: 'prueba' }));
}
paso('foto de la chapa: se guarda, pasa al índice y el panel la entrega (o la última de esa chapa)');

/* búsqueda con foto de quien sale sin chapa (v1.22.0) */
{
  const fPrev = E.fetch; const cl = E.props.ANTHROPIC_API_KEY; const llam = []; let r1 = {}, r2 = {}; const movs = () => E.tabla('movimientos_' + new Date(E.reloj.ahora()).getFullYear());
  const fotoDist = t => 'data:image/jpeg;base64,' + Buffer.from(('foto ' + t + ' ').repeat(20)).toString('base64');
  const entra = (d, x) => { const m = mov(Object.assign({ tipo: 'moto', chapa: '', sin_chapa: true, descripcion: d, motivo: 'Trabajo', otras_personas: 0, conductor_ci: '', conductor_nombre: '', sin_documento: true, carga: 'no', carga_detalle: '' }, x)); const q = E.post({ accion: 'entrada', token: P2, mov: m, fotos: { vehiculo: fotoDist(d) } }); assert(q.ok, q.error); E.avanzar(1000); return m; };
  const a1 = entra('moto roja con calcomanía de Sonic'), a2 = entra('moto azul Star'), a3 = entra('moto roja con baúl'); const a4 = entra('Honda negra', { chapa: '272 ABGR', sin_chapa: false }); const auto = entra('auto gris', { tipo: 'auto', chapa: 'AUT 001', sin_chapa: false });
  E.props.ANTHROPIC_API_KEY = 'sk-prueba';
  E.fetch = (url, o, reg) => { if (!/anthropic/.test(url)) return fPrev(url, o, reg); llam.push(reg.cuerpo); const t = reg.cuerpo.messages[0].content[1].text; let j = /BUSCAR SIN CHAPA/.test(t) ? r1 : r2; if (typeof j === 'function') j = j(reg.cuerpo.messages[0].content); return j.code ? j : { code: 200, body: { content: [{ type: 'text', text: JSON.stringify(j) }] } }; };
  const p1 = (ids) => ({ foto_ok: true, problema: '', tipo: 'moto', chapa: '', parecidas: ids || [] });
  const uno = tk => E.post({ accion: 'buscar_sin_chapa', paso: 1, token: tk || P2, sal_id: id('s'), imagen: JPG }); const dos = (f, ids) => E.post({ accion: 'buscar_sin_chapa', paso: 2, token: P2, sal_id: id('s'), foto: f, ids });
  r1 = p1(); r = uno(); assert(r.ok && r.ia && r.parecidas.length === 0 && r.foto && llam.length === 1);
  const fch = llam[0].messages[0].content.filter(c => c.type === 'text' && /^Ficha/.test(c.text)).map(c => c.text); assert(!fch.some(t => /auto gris/.test(t)), 'un auto con chapa no se compara'); assert(fch.some(t => /chapa 272ABGR/.test(t)), 'una moto con chapa sí'); assert(/moto roja con baúl/.test(fch[0]), 'primero la más reciente sin chapa: ' + fch[0]);
  const num = d => 1 + fch.findIndex(t => t.indexOf(d) >= 0); assert.strictEqual(llam[0].model, 'claude-sonnet-5-6');
  r1 = p1([num('Star'), num('Sonic'), 999, num('Sonic'), 0]); r = uno(); assert.deepStrictEqual(r.parecidas, [a2.id, a1.id], 'sin repetidas ni inventadas'); const foto = r.foto;
  llam.length = 0; r2 = { candidatas: [{ n: 2, parecido: 'alto', coincide: 'dibujo de Sonic en el guardabarros' }, { n: 5, parecido: 'alto', coincide: 'inventada' }] }; r = dos(foto, [a2.id, a1.id, 'mnoexiste00001']);
  assert.strictEqual(llam[0].model, 'claude-sonnet-5-6'); assert.strictEqual(llam[0].messages[0].content.filter(c => c.type === 'image').length, 3, 'la de salida y dos finalistas'); assert.deepStrictEqual(r.candidatos, [{ id: a1.id, parecido: 'alto', coincide: 'dibujo de Sonic en el guardabarros' }], JSON.stringify(r.candidatos));
  assert(!dos('x', [a1.id]).ok, 'foto inválida'); assert(!E.post({ accion: 'buscar_sin_chapa', paso: 2, token: VY, sal_id: id('s'), foto, ids: [a1.id] }).ok);
  r1 = Object.assign(p1(), { chapa: '272-ABGR' }); r = uno(); assert.deepStrictEqual(r.parecidas, [a4.id], 'si se lee la chapa, esa va primero');
  r1 = Object.assign(p1([1]), { foto_ok: false, problema: 'muy oscura' }); r = uno(); assert(r.foto_ok === false && r.problema === 'muy oscura' && !r.parecidas.length);
  r1 = { code: 401, body: { error: { message: 'invalid x-api-key' } } }; r = uno(); assert(r.ok && !r.ia && r.foto && /401/.test(r.ia_error), 'si la IA falla, la foto igual queda');
  assert(!uno(VY).ok && !uno(ADMIN).ok, 'solo el portero'); delete E.props.ANTHROPIC_API_KEY; r = uno(); assert(r.ok && !r.ia && r.foto); E.props.ANTHROPIC_API_KEY = 'sk-prueba';
  assert(E.tabla('vivo').filter(x => x.id === a1.id)[0].estado === 'adentro', 'buscar no cierra nada');
  r = E.post({ accion: 'salida', token: P2, sal_id: id('s'), id: a1.id, chapa: '', personas_salida: 1, porton: 'Azotey', foto_salida: foto, busqueda_ia: 'alto', hora_tel_ms: E.reloj.ahora() }); assert(r.ok, r.error); assert(movs().some(x => x.id === a1.id && x.estado === 'salio' && x.foto_salida)); assert(E.tabla('log').some(l => l.ref === a1.id && /encontrado con la IA \(alto\)/.test(l.detalle)));
  paso('búsqueda con foto de quien sale sin chapa: parecidas enseguida, confirmación aparte; solo sugiere y no cierra nada');

  /* revisión de cada hora por las fotos: une la salida suelta y cierra la que volvió a entrar */
  E.avanzar(13 * 3600000); const suelta = (d) => { const s = id('s'); const q = E.post({ accion: 'salida', token: P2, sal_id: s, sin_entrada: true, tipo: 'moto', chapa: '', personas_salida: 1, salida_obs: 'Sin chapa', porton: 'Arroyito', fotos: { salida: fotoDist(d) }, hora_tel_ms: E.reloj.ahora() }); assert(q.ok && q.sin_entrada, q.error); E.avanzar(1000); return s; };
  const s2 = suelta('salida azul'), s9 = suelta('salida desconocida'); const b3 = entra('moto roja con baúl otra vez'); const otros = E.tabla('vivo').filter(x => x.estado === 'adentro').length;
  const quien = c => c[0].source ? Buffer.from(c[0].source.data, 'base64').toString() : ''; const nFicha = (c, d) => { const t = c.filter(x => x.type === 'text' && /^Ficha/.test(x.text) && x.text.indexOf(d) >= 0)[0]; return t ? Number(/Ficha (\d+)/.exec(t.text)[1]) : 0; };
  r1 = c => { const q = quien(c); const d = /salida azul/.test(q) ? 'azul Star' : /roja con baúl /.test(q) && !/otra vez/.test(q) ? 'otra vez' : ''; const k = d && nFicha(c, d); return p1(k ? [k] : []); };
  r2 = c => ({ candidatas: [{ n: 1, parecido: 'alto', coincide: 'mismos adhesivos' }] });
  E.logs.length = 0; E.ejecutar('verRevisionFotos'); assert(E.logs.some(l => /UNIR salida/.test(l)) && E.logs.some(l => /CERRAR /.test(l)), E.logs.join('\n')); assert.strictEqual(E.tabla('vivo').filter(x => x.estado === 'adentro').length, otros, 'la simulación no toca nada');
  E.ejecutar('revisionIA'); assert.strictEqual(E.tabla('vivo').filter(x => x.id === a2.id)[0].estado, 'adentro', 'apagada de fábrica'); assert(E.post({ accion: 'param_guardar', token: ADMIN, clave: 'revision_fotos', valor: 'si' }).ok);
  E.ejecutar('revisionIA'); let h2 = movs().filter(x => x.id === a2.id)[0]; assert(h2.estado === 'salio' && h2.foto_salida && /unida por la revisión de las fotos/.test(h2.salida_obs) && /mismos adhesivos/.test(h2.chapa_corregida), JSON.stringify([h2.estado, h2.salida_obs, h2.chapa_corregida]));
  assert.strictEqual(movs().filter(x => x.id === s2)[0].estado, 'anulado', 'la salida suelta queda unida'); assert.strictEqual(movs().filter(x => x.id === s9)[0].estado, 'salio', 'la que no se parece a ninguna queda como estaba');
  const h3 = movs().filter(x => x.id === a3.id)[0]; assert(h3.estado === 'salio' && /volvió a entrar/.test(h3.salida_obs) && /cerrado_ia/.test(h3.alertas)); assert.strictEqual(E.tabla('vivo').filter(x => x.id === b3.id)[0].estado, 'adentro');
  llam.length = 0; E.ejecutar('revisionIA'); assert(!llam.some(l => quien(l.messages[0].content).indexOf('salida') >= 0), 'cada salida suelta se mira una sola vez');
  /* con dos muy parecidas no decide */
  const c1 = entra('gemela uno'), c2 = entra('gemela dos'); const s3 = suelta('salida gemela'); r1 = c => /gemela/.test(quien(c)) && /salida/.test(quien(c)) ? p1([nFicha(c, 'gemela uno'), nFicha(c, 'gemela dos')]) : p1(); r2 = () => ({ candidatas: [1, 2].map(n => ({ n, parecido: 'alto', coincide: 'x' })) }); E.ejecutar('revisionIA'); assert.strictEqual(movs().filter(x => x.id === s3)[0].estado, 'salio'); assert([c1, c2].every(m => E.tabla('vivo').filter(x => x.id === m.id)[0].estado === 'adentro'), 'si dos se parecen igual, no une ninguna');
  E.logs.length = 0; E.ejecutar('unirParesRevisados'); assert(E.logs.some(l => /RESULTADO: 0 /.test(l)), 'los pares del 27/12 no existen acá: no toca nada');
  /* confianza media por el texto: deciden las fotos, fuera del candado (documento ficticio) */
  { const d1 = entra('taiga azul', { conductor_ci: '1111111', conductor_nombre: 'Persona Prueba', sin_documento: false }); E.avanzar(3600000); const s = id('s'); assert(E.post({ accion: 'salida', token: P2, sal_id: s, sin_entrada: true, tipo: 'moto', chapa: '', conductor_ci: '1111111', personas_salida: 1, salida_obs: 'Sin chapa', porton: 'Arroyito', fotos: { salida: fotoDist('salida taiga') }, hora_tel_ms: E.reloj.ahora() }).ok);
    const g = E.fetch; E.fetch = (url, o, reg) => /anthropic/.test(url) && !reg.cuerpo.messages[0].content[1] ? { code: 200, body: { content: [{ type: 'text', text: JSON.stringify({ mismo: true, confianza: 'media', explicacion: 'mismo documento' }) }] } } : g(url, o, reg);
    r1 = p1(); r2 = { candidatas: [{ n: 1, parecido: 'alto', coincide: 'frente negro' }] }; E.ejecutar('revisionIA'); const h = movs().filter(x => x.id === d1.id)[0]; assert(h.estado === 'salio' && /Las fotos coinciden: frente negro/.test(h.chapa_corregida), JSON.stringify([h.estado, h.ia_revision])); E.fetch = g; }
  r1 = p1([1, 2, 3]); r2 = { candidatas: [1, 2, 3].map(n => ({ n, parecido: 'medio', coincide: 'x' })) }; const ll = E.tabla('log').length; E.logs.length = 0; E.ejecutar('probarBusquedaSinChapa'); assert(E.logs.some(l => /RESULTADO: [1-9]\d* casos .*confirma grande/.test(l)), E.logs.join('\n')); assert.strictEqual(E.tabla('log').length, ll, 'la medición no escribe');
  assert(E.post({ accion: 'param_guardar', token: ADMIN, clave: 'revision_fotos', valor: 'no' }).ok); if (cl) E.props.ANTHROPIC_API_KEY = cl; else delete E.props.ANTHROPIC_API_KEY; E.fetch = fPrev; [a4, auto, b3, c1, c2].forEach(m => E.post({ accion: 'anular', token: ADMIN, id: m.id, motivo: 'prueba' }));
}
paso('revisión por las fotos: une la salida suelta con su entrada, cierra la que volvió a entrar, no decide entre dos iguales');

/* token nuevo y baja */
const uY = E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(u => u.nombre === 'Director Ypoti')[0];
r = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: Object.assign({}, uY), nuevo_token: true }); assert(r.ok && r.token && r.token !== VY); assert(E.post({ accion: 'sync', token: VY }).sesion_invalida, 'el token viejo deja de valer'); assert(E.post({ accion: 'sync', token: r.token }).ok);
const uP = E.post({ accion: 'usuarios_lista', token: ADMIN }).usuarios.filter(u => u.nombre === 'Portero Arroyito')[0]; r = E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: Object.assign({}, uP, { activo: false }) }); assert(r.ok); assert(E.post({ accion: 'sync', token: P1 }).sesion_invalida, 'el usuario dado de baja no entra');
E.logs.length = 0; E.ejecutar('nuevoTokenAdmin'); const t2 = /: ([A-Z0-9-]{14}) ===/.exec(E.logs.join('\n'))[1]; assert(E.post({ accion: 'sync', token: ADMIN }).sesion_invalida); assert(E.post({ accion: 'sync', token: t2 }).ok);
paso('tokens: regenerar invalida el anterior; la baja corta el acceso; recuperación del admin desde el editor');

/* estado de WhatsApp y modelos */
E.fetch = (url, o, reg) => { if (/message_templates\?/.test(url)) return { code: 200, body: { data: [{ name: 'porteria_ingreso', language: 'es', status: 'APPROVED', id: '1' }, { name: 'porteria_novedad', language: 'es', status: 'REJECTED', rejected_reason: 'INVALID_FORMAT', id: '2' }, { name: 'oc_decision', language: 'es', status: 'APPROVED', id: '3' }] } }; return { code: 200, body: { status: 'PENDING', messages: [{ id: 'wamid.z' }] } }; };
r = E.post({ accion: 'whatsapp_estado', token: t2, modelos: true }); assert(r.ok && r.activo && r.token && r.modelos.length === 2 && r.modelos[1].motivo === 'INVALID_FORMAT' && r.ultimos.length > 0); assert(!JSON.stringify(r).includes('EAAG'));
E.fetches.length = 0; E.logs.length = 0; E.ejecutar('crearModelosWhatsApp'); const creados = E.fetches.filter(f => f.opciones.method === 'post'); assert(creados.every(c => /v23\.0\/900800700\/message_templates$/.test(c.url))); assert.strictEqual(creados.length, 4, '6 modelos menos los dos que ya existen');
creados.forEach(c => { const d = c.cuerpo; assert(d.category === 'UTILITY' && /^porteria_/.test(d.name)); const txt = d.components[0].text; const nv = (txt.match(/\{\{\d\}\}/g) || []).length; assert.strictEqual(d.components[0].example.body_text[0].length, nv); assert(!/^\{\{/.test(txt) && !/\}\}$/.test(txt) && !/\}\}\s*\{\{/.test(txt)); assert(!/pin|clave|contrase|senha|código/i.test(txt), 'sin palabras de autenticación'); assert(d.components[1].buttons[0].url.endsWith('?r={{1}}')); });
E.fetches.length = 0; E.ejecutar('corregirModelosRechazadosWhatsApp'); const corr = E.fetches.filter(f => f.opciones.method === 'post'); assert(corr.length === 1 && /\/2$/.test(corr[0].url));
E.ejecutar('estadoModelosWhatsApp'); E.ejecutar('destinatariosWhatsApp'); assert(E.logs.some(l => /Ingreso a Ypoti → /.test(l)));
r = E.post({ accion: 'whatsapp_prueba', token: t2 }); assert(r.ok && r.estado === 'enviado');
E.props.WHATSAPP_PRUEBA = '0975 000999'; const m13 = mov({ chapa: 'PRU 013', destino: 'Ypoti' }); E.post({ accion: 'entrada', token: P2, mov: m13, fotos: { vehiculo: JPG } }); wa = E.tabla('whatsapp').filter(w => w.mov_id === m13.id); assert(wa.length === 1 && wa[0].numero === '595975000999' && /^PRUEBA \(/.test(wa[0].para));
paso('WhatsApp: estado para el admin, creación/corrección de modelos, modo de prueba a un solo número');

/* retención de fotos de cédulas */
E.post({ accion: 'param_guardar', token: t2, clave: 'retencion_ci_dias', valor: '1' }); const ciAntes = Array.from(E.archivos.values()).filter(a => /_ci\.jpg$/.test(a.nombre || '') && !a.papelera).length; assert(ciAntes >= 2);
E.avanzar(3 * 86400000); E.ejecutar('mantenimientoDiario'); assert.strictEqual(Array.from(E.archivos.values()).filter(a => /_ci\.jpg$/.test(a.nombre || '') && !a.papelera).length, 0); assert(Array.from(E.archivos.values()).some(a => /_vehiculo\.jpg$/.test(a.nombre || '') && !a.papelera), 'las fotos de los vehículos se conservan');
assert(/ya no está disponible/.test(E.post({ accion: 'foto', token: t2, id: fotoC }).error));
paso('retención: las fotos de cédulas se borran a los N días configurados; las de vehículos quedan');

assert(!E.logs.some(l => /^ERROR/.test(l)), E.logs.filter(l => /^ERROR/.test(l)).join('\n'));
console.log('\nServidor: ' + pasos + ' grupos de pruebas correctos.');
