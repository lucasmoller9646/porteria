// Pruebas de las credenciales con QR (servidor real sobre el emulador): autocadastro, autorización por estancia y paso por el portón.
// Correr: node pruebas/credencial.test.js
'use strict';
const assert = require('assert'), crypto = require('crypto'); const { crear } = require('./emulador');
const jpg = t => 'data:image/jpeg;base64,' + Buffer.from((t + '-').repeat(20)).toString('base64'); let n = 0; const id = p => p + 'test' + String(++n).padStart(6, '0') + 'abcdef'; const rid = () => 'r' + crypto.randomBytes(9).toString('hex');
let pasos = 0; const paso = t => { pasos++; console.log('  ✓ ' + t); };
const E = crear({ props: { ADMIN_NOMBRE: 'Lucas', ANTHROPIC_API_KEY: 'sk-prueba' } });
const ia = { ci: { tipo_documento: 'cedula_py', numero: '1.111.111', nombres: 'ANA', apellidos: 'PRUEBA', nacimiento: '', vencimiento: '', confianza: 'alta', foto_ok: true, problema: '' }, selfie: { foto_ok: true, problema: '', contenido: '' }, vehiculo: { chapa: '', pais: 'ninguno', tipo: 'moto', descripcion: 'Moto roja', personas_visibles: 0, confianza: 'alta', foto_ok: true, problema: '' } };
E.fetch = (url, o, reg) => { if (/anthropic/.test(url)) { const t = reg.cuerpo.messages[0].content[1].text; const k = /documento de identidad/.test(t) ? 'ci' : /credencial de ingreso/.test(t) ? 'selfie' : 'vehiculo'; return { code: 200, body: { content: [{ type: 'text', text: JSON.stringify(ia[k]) }] } }; } return { code: 200, body: { messages: [{ id: 'w' }] } }; };
E.ejecutar('instalar'); const ADMIN = /: ([A-Z0-9-]{14}) ===/.exec(E.logs.join('\n'))[1]; const nuevo = u => E.post({ accion: 'usuario_guardar', token: ADMIN, usuario: u }).token;
const P1 = nuevo({ nombre: 'Arroyito', rol: 'portero', porton: 'Arroyito' }), P2 = nuevo({ nombre: 'Azotey', rol: 'portero', porton: 'Azotey' }), VY = nuevo({ nombre: 'Dir Ypoti', rol: 'visor', estancias: ['Ypoti'], telefono: '0975000111' }), VI = nuevo({ nombre: 'Dir Itavera', rol: 'visor', estancias: ['Itavera'] });
const huella = c => crypto.createHash('sha256').update('qr|' + c.replace('YP:', '')).digest('hex').slice(0, 20); const per = i => E.tabla('personas').filter(p => p.id === i)[0], mov = i => E.tabla('movimientos_' + new Date(E.reloj.ahora()).getFullYear()).filter(m => m.id === i)[0];

/* enlace */
assert(/ya no vale/.test(E.post({ accion: 'registro_info', k: 'CUALQUIERA' }).error)); assert(/Solo la administración/.test(E.post({ accion: 'registro_enlace', token: P1 }).error));
const K = E.post({ accion: 'registro_enlace', token: VY }).clave; assert(/^[A-Z2-9]{10}$/.test(K)); assert.strictEqual(E.post({ accion: 'registro_enlace', token: ADMIN }).clave, K); assert(E.post({ accion: 'registro_info', k: K }).ok);
paso('enlace de autocadastro: solo lo ve la administración y sin la clave no abre nada');

/* autocadastro */
const datos = (o) => Object.assign({ estancia: 'Ypoti', nombre: 'Ana Prueba', ci: '1111111', cargo: 'Tractorista', tipo: 'moto', chapa: '', descripcion: 'Moto roja', acepta: true }, o || {});
const registrar = (o, sinFotos) => { const r = rid(); if (!sinFotos) ['ci', 'rostro', 'vehiculo'].forEach(c => { const x = E.post({ accion: 'registro_foto', k: K, rid: r, clase: c, imagen: jpg(c + r) }); assert(x.ok, x.error); }); const x = E.post({ accion: 'registro_enviar', k: K, rid: r, datos: datos(o), mini: jpg('mini'.repeat(6)) }); x.rid = r; return x; };
{ const r = rid(); const x = E.post({ accion: 'registro_foto', k: K, rid: r, clase: 'ci', imagen: jpg('a') }); assert(x.ia && x.foto_ok && x.numero === '1111111' && x.nombre === 'ANA PRUEBA'); assert(!x.foto, 'el servidor no entrega ids de Drive a la página pública'); }
let f = E.post({ accion: 'registro_enviar', k: K, rid: rid(), datos: datos(), mini: jpg('m'.repeat(20)) }); assert(!f.ok && f.faltan.length === 3, 'sin fotos no se registra');
assert(/estancia/.test(E.post({ accion: 'registro_enviar', k: K, rid: rid(), datos: datos({ estancia: 'Otra' }) }).error)); assert(/aceptar/.test(E.post({ accion: 'registro_enviar', k: K, rid: rid(), datos: datos({ acepta: false }) }).error)); assert(/apellido/.test(E.post({ accion: 'registro_enviar', k: K, rid: rid(), datos: datos({ nombre: 'Ana' }) }).error));
const a = registrar(); assert(a.ok && /^YP:[A-HJ-NP-Z2-9]{12}$/.test(a.codigo) && a.estado === 'pendiente' && /^\d{4}-\d\d-\d\d$/.test(a.fecha)); const pa = E.tabla('personas')[0];
assert.strictEqual(pa.codigo_hash, huella(a.codigo)); assert(!JSON.stringify(E.tabla('personas')).includes(a.codigo.slice(3)), 'el código no queda en claro en la planilla'); assert(!JSON.stringify(E.tabla('personas')).includes(a.rid));
const rep = E.post({ accion: 'registro_enviar', k: K, rid: a.rid, datos: datos(), mini: jpg('mini'.repeat(6)) }); assert(rep.codigo === a.codigo && E.tabla('personas').length === 1, 'reenviar no duplica');
const conFotos = E.post({ accion: 'registro_enviar', k: K, rid: rid(), datos: datos({ ci: '2222222', nombre: 'Beto Prueba', estancia: 'Itavera', chapa: 'aaaa 123' }), fotos: { ci: jpg('1'), rostro: jpg('2'), vehiculo: jpg('3') }, mini: jpg('mini'.repeat(6)) }); assert(conFotos.ok, conFotos.error); const pb = E.tabla('personas')[1]; assert.strictEqual(pb.chapa, 'AAAA123');
assert.strictEqual(E.post({ accion: 'registro_estado', codigo: a.codigo }).estado, 'pendiente'); assert.strictEqual(E.post({ accion: 'registro_estado', codigo: 'YP:AAAAAAAAAAAA' }).estado, 'desconocida');
paso('autocadastro: lee la cédula, exige las fotos y los datos, da la credencial en el momento, no duplica y no guarda el código en claro');

/* quién ve y quién autoriza */
let s = E.post({ accion: 'sync', token: VY, rev: '' }); assert(s.per.filter(x => !x.x).length === 1 && s.per.filter(x => x.x).length === 1 && !JSON.stringify(s.per).includes('Beto')); s = E.post({ accion: 'sync', token: P1, rev: '' }); assert(s.per.length === 2 && s.per[0].q === huella(a.codigo) && !s.per[0].te && !s.per[0].fr);
assert(/su estancia/.test(E.post({ accion: 'persona', token: VI, op: 'autorizar', id: pa.id }).error)); assert(/su estancia/.test(E.post({ accion: 'persona', token: P1, op: 'autorizar', id: pa.id }).error)); assert(/su estancia/.test(E.post({ accion: 'credencial', token: VI, id: pa.id }).error)); assert(/su estancia/.test(E.post({ accion: 'credencial', token: P1, id: pa.id }).error));
paso('cada visualizador ve y autoriza solo a los de su estancia; el portero no autoriza ni saca credenciales');

/* sin autorizar: no vale como periódico */
let x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pa.id, porton: 'Arroyito', sentido: 'entrada', hora_tel_ms: E.reloj.ahora() }); assert(x.ok && x.vale === false); let m = mov(x.mov_id); assert(m.periodico === '' && /credencial_invalida/.test(m.alertas) && m.persona === pa.id); E.avanzar(60000);
x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pa.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida' && mov(m.id).estado === 'salio');
x = E.post({ accion: 'persona', token: VY, op: 'autorizar', id: pa.id }); assert(x.ok, x.error); assert(per(pa.id).estado === 'activo' && per(pa.id).autorizado_por === 'Dir Ypoti'); assert.strictEqual(E.post({ accion: 'registro_estado', codigo: a.codigo }).estado, 'activo'); assert(/ya cambió/.test(E.post({ accion: 'persona', token: ADMIN, op: 'autorizar', id: pa.id }).error));
paso('sin autorizar, el paso queda como visita con alerta; el visualizador de la estancia autoriza y el QR pasa a valer');

/* autorizada: entra, sale por el otro portón */
E.avanzar(60000); let pid = id('p'); x = E.post({ accion: 'paso_persona', token: P1, pid, persona: pa.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'entrada' && x.vale); m = mov(pid);
assert(m.periodico === 'si' && m.destino === 'Ypoti' && m.conductor_nombre === 'Ana Prueba' && m.conductor_ci === '1111111' && m.tipo === 'moto' && m.sin_chapa === 'si' && !m.alertas && m.foto_ci && m.foto_mini && m.foto_vehiculo, JSON.stringify(m));
const r2 = E.post({ accion: 'paso_persona', token: P1, pid, persona: pa.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(r2.repetido && r2.sentido === 'entrada' && mov(pid).estado === 'adentro', 'reenviar el mismo paso no lo da vuelta');
E.avanzar(6 * 3600000); x = E.post({ accion: 'paso_persona', token: P2, pid: id('p'), persona: pa.id, porton: 'Azotey', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida' && x.mov_id === pid); m = mov(pid); assert(m.salida_porton === 'Azotey' && Math.abs(Number(m.minutos) - 360) <= 1);
assert(!E.tabla('whatsapp').some(w => w.mov_id === pid), 'un periódico no manda avisos');
paso('autorizada: entra por Arroyito y sale por Azotey como periódica, con nombre, cédula y fotos, sin alertas ni avisos');

/* figura adentro pero está entrando; sale sin entrada */
E.avanzar(60000); const e1 = id('p'); E.post({ accion: 'paso_persona', token: P1, pid: e1, persona: pa.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); E.avanzar(20 * 3600000); const e2 = id('p'); x = E.post({ accion: 'paso_persona', token: P1, pid: e2, persona: pa.id, porton: 'Arroyito', sentido: 'entrada', hora_tel_ms: E.reloj.ahora() });
assert(x.sentido === 'entrada' && mov(e1).estado === 'salio' && /Sin salida registrada/.test(mov(e1).salida_obs) && mov(e1).minutos === '' && mov(e2).estado === 'adentro'); E.avanzar(60000); E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pa.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() });
const s1 = id('p'); x = E.post({ accion: 'paso_persona', token: P1, pid: s1, persona: pa.id, porton: 'Arroyito', sentido: 'salida', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida' && mov(s1).estado === 'salio' && !mov(s1).entrada_ms && /fase/.test(mov(s1).salida_obs) && !mov(s1).alertas);
paso('entra cuando figuraba adentro (se cierra la visita anterior) y sale sin entrada registrada');

/* una visita cargada a mano se cierra con el QR; dos personas en la misma moto no se mezclan */
E.post({ accion: 'persona', token: ADMIN, op: 'autorizar', id: pb.id }); const c = registrar({ ci: '3333333', nombre: 'Caro Prueba', estancia: 'Itavera', chapa: 'AAAA123' }); const pc = E.tabla('personas').filter(p => p.ci === '3333333')[0]; E.post({ accion: 'persona', token: VI, op: 'autorizar', id: pc.id });
const man = id('m'); assert(E.post({ accion: 'entrada', token: P1, mov: { id: man, tipo: 'moto', chapa: 'AAAA123', destino: 'Itavera', motivo: 'Trabajo', conductor_nombre: 'x', conductor_ci: '', otras_personas: 0, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }, fotos: {} }).ok); E.avanzar(60000);
x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pb.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida' && x.mov_id === man && mov(man).persona === pb.id);
E.avanzar(60000); const b1 = id('p'), c1 = id('p'); E.post({ accion: 'paso_persona', token: P1, pid: b1, persona: pb.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); x = E.post({ accion: 'paso_persona', token: P1, pid: c1, persona: pc.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'entrada' && mov(b1).estado === 'adentro' && mov(c1).estado === 'adentro');
paso('el QR cierra una visita cargada a mano con la misma chapa, y dos personas en la misma moto pasan cada una por su lado');

/* otra persona muestra el QR */
x = E.post({ accion: 'persona_no_es', token: P1, id: c1 }); assert(x.ok, x.error); assert(mov(c1).estado === 'anulado' && /otra persona mostró este QR/.test(per(pc.id).aviso) && per(pc.id).estado === 'activo'); E.avanzar(60000);
x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pb.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida'); E.post({ accion: 'persona_no_es', token: P1, id: b1 }); assert(mov(b1).estado === 'adentro' && !mov(b1).salida_ms, 'si era una salida, vuelve a figurar adentro');
paso('"no es esta persona": deshace la entrada o la salida y marca la credencial para revisar');

/* baja, QR nuevo, reactivar, editar, reemplazo */
x = E.post({ accion: 'persona', token: VI, op: 'baja', id: pb.id, motivo: 'Renunció' }); assert(x.ok && per(pb.id).estado === 'baja' && per(pb.id).motivo === 'Renunció'); assert.strictEqual(E.post({ accion: 'registro_estado', codigo: conFotos.codigo }).estado, 'baja'); assert(/dada de baja/.test(E.post({ accion: 'credencial', token: VI, id: pb.id }).error));
x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pb.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida' && mov(b1).estado === 'salio', 'dado de baja, igual puede salir'); E.avanzar(60000); const b2 = id('p'); x = E.post({ accion: 'paso_persona', token: P1, pid: b2, persona: pb.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.vale === false && /credencial_invalida/.test(mov(b2).alertas) && !mov(b2).periodico);
assert(E.post({ accion: 'persona', token: VI, op: 'reactivar', id: pb.id }).ok); let cr = E.post({ accion: 'credencial', token: VI, id: pb.id }); assert(cr.codigo === conFotos.codigo && cr.foto === pb.foto_rostro, 'la credencial perdida se vuelve a sacar igual');
assert(E.post({ accion: 'persona', token: VI, op: 'qr_nuevo', id: pb.id }).ok); cr = E.post({ accion: 'credencial', token: VI, id: pb.id }); assert(cr.codigo !== conFotos.codigo && per(pb.id).codigo_hash === huella(cr.codigo)); assert.strictEqual(E.post({ accion: 'registro_estado', codigo: conFotos.codigo }).estado, 'desconocida', 'el QR anterior deja de valer');
const ed = d => E.post({ accion: 'persona', token: VI, op: 'editar', id: pb.id, datos: Object.assign({ nombre: 'Beto Prueba', ci: '2222222', estancia: 'Itavera', tipo: 'auto', chapa: 'BBBB 222', hasta: '' }, d) }); assert(ed({}).ok && per(pb.id).chapa === 'BBBB222' && per(pb.id).tipo === 'auto'); assert(/no administra/.test(ed({ estancia: 'Ypoti' }).error)); assert(/ya pasó/.test(ed({ hasta: '2020-01-01' }).error)); assert(/otra credencial activa/.test(ed({ ci: '3333333' }).error));
const a2 = registrar({ estancia: 'Itavera' }); const pa2 = E.tabla('personas').filter(p => p.codigo_hash === huella(a2.codigo))[0]; assert(/Ya hay una credencial activa/.test(pa2.aviso)); assert(per(pa.id).estado === 'activo', 'registrarse con la cédula de otro no toca su credencial'); E.post({ accion: 'persona', token: VI, op: 'autorizar', id: pa2.id }); assert(per(pa.id).estado === 'baja' && /Reemplazada/.test(per(pa.id).motivo) && per(pa2.id).estado === 'activo');
assert(E.post({ accion: 'persona', token: VI, op: 'rechazar', id: registrar({ ci: '4444444', nombre: 'Dani Prueba', estancia: 'Itavera' }) && E.tabla('personas').filter(p => p.ci === '4444444')[0].id }).ok);
paso('baja, reactivación, credencial perdida (la misma), QR nuevo (el anterior muere), edición y reemplazo por una nueva');

/* sin señal: se dio de baja después de que pasó */
x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pc.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'entrada'); E.avanzar(60000); const t0 = E.reloj.ahora(); E.avanzar(600000); E.post({ accion: 'persona', token: VI, op: 'baja', id: pc.id }); E.avanzar(60000); const off = id('p'); x = E.post({ accion: 'paso_persona', token: P1, pid: off, persona: pc.id, porton: 'Arroyito', sentido: 'entrada', hora_tel_ms: t0, enviado_ms: E.reloj.ahora() }); assert(x.vale === true && mov(off).periodico === 'si');
/* aviso: la foto leída no coincide */
ia.ci.numero = '9999999'; ia.selfie = { foto_ok: false, problema: 'tiene casco', contenido: '' }; const av = registrar({ ci: '5555555', nombre: 'Eva Prueba' }); const pe = E.tabla('personas').filter(p => p.codigo_hash === huella(av.codigo))[0]; assert(/se lee 9999999/.test(pe.aviso) && /tiene casco/.test(pe.aviso)); 
/* cierre y cambio del enlace; tope de uso */
assert(E.post({ accion: 'param_guardar', token: ADMIN, clave: 'registro_abierto', valor: 'no' }).ok); assert(/cerrado/.test(E.post({ accion: 'registro_info', k: K }).error)); E.post({ accion: 'param_guardar', token: ADMIN, clave: 'registro_abierto', valor: 'si' }); assert(/Solo el administrador/.test(E.post({ accion: 'registro_enlace', token: VY, renovar: true }).error)); const K2 = E.post({ accion: 'registro_enlace', token: ADMIN, renovar: true }).clave; assert(K2 !== K && /ya no vale/.test(E.post({ accion: 'registro_info', k: K }).error));
{ const r = rid(); let ult; for (let i = 0; i < 26; i++) ult = E.post({ accion: 'registro_foto', k: K2, rid: r, clase: 'ci', imagen: jpg('z' + i) }); assert(/demasiados intentos/.test(ult.error)); }
paso('paso sin señal anterior a la baja, avisos para quien autoriza, enlace que se cierra o se cambia, y tope de intentos');

/* corregir el sentido conserva los datos de la persona */
E.avanzar(60000); const k1 = id('p'); x = E.post({ accion: 'paso_persona', token: P1, pid: k1, persona: pa2.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); E.avanzar(60000); x = E.post({ accion: 'paso_persona', token: P1, pid: id('p'), persona: pa2.id, porton: 'Arroyito', hora_tel_ms: E.reloj.ahora() }); assert(x.sentido === 'salida'); x = E.post({ accion: 'periodico_corregir', token: P1, id: k1, sentido: 'entrada', porton: 'Arroyito' }); m = mov(x.mov_id); assert(m.estado === 'adentro' && m.persona === pa2.id && m.conductor_ci === '1111111' && m.foto_mini);
paso('corregir entrada/salida conserva a la persona');
/* caras juntas para el teléfono del portero; hoy vino en auto */
x = E.post({ accion: 'fotos', token: P1, ids: [pa2.foto_mini, 'no-existe'] }); assert(x.ok && /^data:image/.test(x.fotos[pa2.foto_mini]) && x.fotos['no-existe'] === ''); assert(!E.post({ accion: 'fotos', ids: [pa2.foto_mini] }).ok, 'sin sesión no entrega caras');
x = E.post({ accion: 'persona_vehiculo', token: P1, id: m.id, vehiculo: 'camioneta', sentido: 'entrada', fotos: { baul: jpg('baul') } }); assert(x.ok, x.error); assert(mov(m.id).tipo === 'camioneta' && mov(m.id).foto_carga && mov(m.id).sin_chapa === 'si' && per(pa2.id).tipo === pa2.tipo, 'cambia el paso, no la credencial'); assert(!E.post({ accion: 'persona_vehiculo', token: VY, id: m.id, vehiculo: 'auto' }).ok, 'solo el portero'); assert(/en qué vino/.test(E.post({ accion: 'persona_vehiculo', token: P1, id: m.id, vehiculo: 'nave' }).error));
paso('caras en un solo pedido y paso en otro vehículo con la foto del baúl');
assert(!E.logs.some(l => /^ERROR/.test(l)), E.logs.filter(l => /^ERROR/.test(l)).join('\n')); console.log('\nCredenciales: ' + pasos + ' grupos de pruebas correctos.');
