(function(){
'use strict';
const APP_VERSION = '__VERSION__';
const ZONA = 'America/Asuncion';
const TIPOS = [['camioneta', 'Camioneta', '🛻'], ['auto', 'Auto', '🚗'], ['camion', 'Camión', '🚚'], ['moto', 'Moto', '🏍️'], ['bicicleta', 'Bicicleta', '🚲'], ['a_pie', 'A pie', '🚶'], ['maquinaria', 'Maquinaria agrícola', '🚜'], ['otro', 'Otro', '❔']];
const TIPO = {}; TIPOS.forEach(t => TIPO[t[0]] = { txt: t[1], ico: t[2] });
const MOTIVOS = () => (D.config.motivos && D.config.motivos.length ? D.config.motivos : ['Trabajo', 'Proveedor o servicio', 'Descarga de materia prima', 'Entrega o retiro de carga', 'Visita', 'Paseo o conocer', 'Vecino', 'Otro']);
const ROL_TXT = { admin: 'Administrador', portero: 'Portero', visor: 'Visualizador' };
const ALERTA_TXT = { foto_dudosa: 'Foto dudosa (IA)', revisar_ia: 'Revisar (IA)', cerrado_ia: 'Cerrado por la IA', paso_demora: 'De paso con demora', personas_no_coinciden: 'Personas no coinciden', salida_sin_entrada: 'Salida sin entrada', sin_salida: 'Sin salida registrada', entrada_repetida: 'Ya figuraba adentro', chapa_observada: 'Chapa en observación', sin_documento: 'Sin documento', tiempo_excedido: 'Tiempo límite superado', protocolo_incompleto: 'Protocolo de salida incompleto', documentos_no_coinciden: 'Cédulas que no entraron', cerrado_admin: 'Cerrado por administración', credencial_invalida: 'Credencial sin autorizar' };

/* ---------- utilidades ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const h = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const normChapa = s => String(s || '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 12);
/* Moto paraguaya (Mercosur): la placa tiene las letras arriba y los números abajo, y unos la anotan «ACDB804» y otros «804ACDB».
   Para buscar y comparar, las dos formas son la misma chapa. */
const canonChapa = c => { c = normChapa(c); const m = /^(\d{3})([A-Z]{4})$/.exec(c); return m ? m[2] + m[1] : c; };
const otraOrden = c => { const m = /^(\d{3})([A-Z]{4})$/.exec(c) || /^([A-Z]{4})(\d{3})$/.exec(c); return m ? m[2] + m[1] : ''; };
const mismaChapa = (a, b) => !!a && !!b && canonChapa(a) === canonChapa(b);
function fmtChapa(c) { c = String(c || ''); let m = /^([A-Z]{2})(\d{3})([A-Z]{2})$/.exec(c) || /^([A-Z])(\d{3})([A-Z]{3})$/.exec(c); if (m) return m[1] + ' ' + m[2] + ' ' + m[3]; m = /^([A-Z]{3,4})(\d{3,4})$/.exec(c) || /^(\d{3,4})([A-Z]{3,4})$/.exec(c); return m ? m[1] + ' ' + m[2] : c; }

/* ---------- país de la chapa ----------
   Formatos del Mercosur (nuevos) y anteriores de los países de América Latina, en orden de probabilidad para estos portones.
   Una chapa puede encajar en varios países (ABC 123 es Paraguay anterior, Argentina anterior, Perú, Colombia…): manda el
   primero, salvo que la IA haya visto el país en la foto. Si no encaja en ningún formato, se marca con ✕. */
const PAISES = { PY: ['🇵🇾', 'Paraguay'], BR: ['🇧🇷', 'Brasil'], AR: ['🇦🇷', 'Argentina'], UY: ['🇺🇾', 'Uruguay'], BO: ['🇧🇴', 'Bolivia'], CL: ['🇨🇱', 'Chile'], PE: ['🇵🇪', 'Perú'], CO: ['🇨🇴', 'Colombia'], EC: ['🇪🇨', 'Ecuador'], VE: ['🇻🇪', 'Venezuela'], MX: ['🇲🇽', 'México'], otro: ['🌎', 'otro país'] };
const FORMATOS_CHAPA = [
  [/^[A-Z]{4}\d{3}$/, 'PY', 'Mercosur, auto'], [/^\d{3}[A-Z]{4}$/, 'PY', 'Mercosur, moto'],
  [/^[A-Z]{3}\d[A-Z]\d{2}$/, 'BR', 'Mercosur'],
  [/^[A-Z]{2}\d{3}[A-Z]{2}$/, 'AR', 'Mercosur, auto'], [/^[A-Z]\d{3}[A-Z]{3}$/, 'AR', 'Mercosur, moto'],
  [/^[A-Z]{3}\d{4}$/, 'BR', 'anterior'], [/^[A-Z]{3}\d{4}$/, 'UY', 'Mercosur, auto'],
  [/^[A-Z]{3}\d{3}$/, 'PY', 'anterior, auto'], [/^\d{3}[A-Z]{3}$/, 'PY', 'anterior, moto'],
  [/^[A-Z]{3}\d{3}$/, 'AR', 'anterior'], [/^\d{3}[A-Z]{3}$/, 'AR', 'anterior, moto'], [/^[A-Z]\d{6,7}$/, 'AR', 'muy antigua'],
  [/^[A-Z]{3}\d{3}$/, 'UY', 'Mercosur, moto'], [/^[A-Z]\d{6}$/, 'UY', 'anterior'],
  [/^\d{4}[A-Z]{3}$/, 'BO', ''], [/^\d{3}[A-Z]{3}$/, 'BO', 'anterior'],
  [/^[A-Z]{4}\d{2}$/, 'CL', ''], [/^[A-Z]{2}\d{4}$/, 'CL', 'anterior'], [/^[A-Z]{3}\d{2}$/, 'CL', 'moto'], [/^[A-Z]{2}\d{3}$/, 'CL', 'moto anterior'],
  [/^[A-Z]\d[A-Z]\d{3}$/, 'PE', ''], [/^[A-Z]{3}\d{3}$/, 'PE', ''], [/^[A-Z]{2}\d{4}$/, 'PE', 'anterior'], [/^\d{4}[A-Z]{2}$/, 'PE', 'moto'],
  [/^[A-Z]{3}\d{3}$/, 'CO', ''], [/^[A-Z]{3}\d{2}[A-Z]$/, 'CO', 'moto'],
  [/^[A-Z]{3}\d{3,4}$/, 'EC', ''], [/^[A-Z]{2}\d{3}[A-Z]$/, 'EC', 'moto'],
  [/^[A-Z]{2}\d{3}[A-Z]{2}$/, 'VE', ''], [/^[A-Z]{3}\d{2}[A-Z]$/, 'VE', 'anterior'], [/^[A-Z]\d{2}[A-Z]{2}\d$/, 'VE', 'moto'],
  [/^[A-Z]{3}\d{3}[A-Z]$/, 'MX', ''], [/^[A-Z]{3}\d{4}$/, 'MX', 'anterior'], [/^[A-Z]{2}\d{5}$/, 'MX', 'anterior']
];
/** País de una chapa: { pais, formato, otros: [países posibles además del elegido], ia } o null si no encaja en ningún formato. */
function infoChapa(c, paisIA) {
  c = normChapa(c); if (c.length < 5) return null;
  const hits = FORMATOS_CHAPA.filter(f => f[0].test(c)); const paises = Array.from(new Set(hits.map(f => f[1])));
  if (!hits.length) return null;
  const elegido = paisIA && paises.indexOf(paisIA) >= 0 ? paisIA : paises[0]; const f = hits.filter(x => x[1] === elegido)[0];
  return { pais: elegido, formato: f[2], otros: paises.filter(p => p !== elegido), ia: !!paisIA && paisIA === elegido };
}
const nombrePais = p => (PAISES[p] || PAISES.otro)[1];
/** Ícono discreto junto a la chapa: la bandera del país, o ✕ si la chapa no tiene un formato conocido. */
function banderaChapa(c, paisIA) {
  if (!c) return ''; const i = infoChapa(c, paisIA === 'otro' ? '' : paisIA);
  if (!i) return '<span class="bandera mal" title="No coincide con ningún formato de chapa del Mercosur ni de América Latina" aria-label="Chapa con formato desconocido">✕</span>';
  const tt = nombrePais(i.pais) + (i.formato ? ' · ' + i.formato : '') + (i.otros.length ? ' · también puede ser de ' + i.otros.map(nombrePais).join(', ') : '');
  return '<span class="bandera" title="' + h(tt) + '" aria-label="' + h(tt) + '">' + PAISES[i.pais][0] + '</span>';
}
/** Línea de ayuda bajo el campo de la chapa. */
function lineaPais(c, paisIA) {
  if (normChapa(c).length < 5) return ''; const i = infoChapa(c, paisIA === 'otro' ? '' : paisIA);
  if (!i) return '<span class="bandera mal">✕</span> No coincide con ningún formato de chapa del Mercosur ni de América Latina: revise que esté bien escrita.';
  return PAISES[i.pais][0] + ' ' + h(nombrePais(i.pais)) + (i.formato ? ' · ' + h(i.formato) : '') + (i.ia ? ' · visto en la foto' : i.otros.length ? ' <span class="muted">(también puede ser de ' + h(i.otros.map(nombrePais).join(', ')) + ')</span>' : '');
}
const nuevoId = p => p + Array.from(crypto.getRandomValues(new Uint8Array(9))).map(b => ('0' + b.toString(16)).slice(-2)).join('');
const dos = n => String(n).padStart(2, '0');
function partes(ms) { const o = {}; new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms)).forEach(p => o[p.type] = p.value); if (o.hour === '24') o.hour = '00'; return o; }
const fmtHora = ms => { if (!ms) return ''; const p = partes(ms); return p.hour + ':' + p.minute; };
const fmtDia = ms => { if (!ms) return ''; const p = partes(ms); return p.year + '-' + p.month + '-' + p.day; };
function fmtFechaHora(ms) { if (!ms) return ''; const p = partes(ms); const hoy = fmtDia(ahora()); const d = p.year + '-' + p.month + '-' + p.day; return (d === hoy ? 'hoy' : p.day + '/' + p.month) + ' ' + p.hour + ':' + p.minute; }
function fmtDur(ms, largo) {
  let s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); s -= d * 86400; const hh = Math.floor(s / 3600); s -= hh * 3600; const mm = Math.floor(s / 60); s -= mm * 60;
  if (largo) return (d ? d + ' d ' : '') + dos(hh) + ' h ' + dos(mm) + ' min ' + dos(s) + ' s';
  return (d ? d + 'd ' : '') + dos(hh) + ':' + dos(mm) + ':' + dos(s);
}
function fmtMin(min) { min = Math.max(0, Math.round(min)); const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60), m = min % 60; return [d ? d + ' d' : '', hh ? hh + ' h' : '', m || (!d && !hh) ? m + ' min' : ''].filter(Boolean).join(' '); }
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

/* ---------- base local (cola de envío y fotos) ---------- */
const idb = (() => {
  let dbp = null; const mem = { cola: new Map(), fotos: new Map() };
  function abrir() { if (dbp) return dbp; dbp = new Promise(res => { try { const rq = indexedDB.open('porteria', 1); rq.onupgradeneeded = () => { const db = rq.result; ['cola', 'fotos'].forEach(s => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); rq.onblocked = () => res(null); } catch (e) { res(null); } }); return dbp; }
  function op(store, modo, fn) { return abrir().then(db => { if (!db) return fn(null); return new Promise((res, rej) => { let out; const t = db.transaction(store, modo); const rq = fn(t.objectStore(store)); if (rq) rq.onsuccess = () => { out = rq.result; }; t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error || new Error('no se pudo guardar en el teléfono')); }); }); }
  return {
    get: (st, k) => op(st, 'readonly', s => s ? s.get(k) : null).then(v => v === undefined || v === null ? (mem[st].get(k) || null) : v),
    set: (st, k, v) => op(st, 'readwrite', s => { if (!s) { mem[st].set(k, v); return null; } return s.put(v, k); }),
    del: (st, k) => op(st, 'readwrite', s => { mem[st].delete(k); return s ? s.delete(k) : null; }),
    todos: st => op(st, 'readonly', s => s ? s.getAll() : null).then(v => v || Array.from(mem[st].values())),
    claves: st => op(st, 'readonly', s => s ? s.getAllKeys() : null).then(v => v || Array.from(mem[st].keys()))
  };
})();

/* ---------- estado ---------- */
let cfg = Object.assign({ endpoint: '', tema: 'dark', porton: '', disp: '' }, ls.get('por.cfg', {}));
if (!cfg.disp) { cfg.disp = nuevoId('d'); ls.set('por.cfg', cfg); }
let ses = ls.get('por.ses', null);
/* Dentro del Ypoti Campo: el app nativo pone el servidor (Supabase) y el código de acceso de este teléfono.
   Fuera del app no hay YPOTI_CAMPO y todo sigue igual que siempre. */
/* 1.20: el servidor es la función porteria-puente del Supabase; si no atiende, el Apps Script de siempre (la misma base). */
const APPS_SCRIPT_ENDPOINT = 'https://script.google.com/macros/s/AKfycbynAgG_6_eQvthP-liz9LHLjK7mielKkScDTq08_Gq8eRBDwEFR9Vki77PZqgO-7_A/exec';
const PUENTE_ENDPOINT = 'https://qrzziubrtdvlblukdtff.supabase.co/functions/v1/porteria-puente';
function mismaBase(a, b) { return [a, b].every(u => u === APPS_SCRIPT_ENDPOINT || u === PUENTE_ENDPOINT); }
function fetchServidor(url, o) { if (url !== PUENTE_ENDPOINT) return fetch(url, o); return fetch(url, o).then(r => r.status === 200 ? r : fetch(APPS_SCRIPT_ENDPOINT, o)).catch(e => { if (e && e.name === 'AbortError') throw e; return fetch(APPS_SCRIPT_ENDPOINT, o); }); }
const YC = window.YPOTI_CAMPO && /^(https:\/\/|http:\/\/localhost[:/])\S+$/.test(window.YPOTI_CAMPO.endpoint || '') && String(window.YPOTI_CAMPO.token || '').length >= 10 ? window.YPOTI_CAMPO : null;
if (YC) {
  // Otro servidor: lo guardado del anterior no corresponde a esta base.
  if (cfg.endpoint !== YC.endpoint && !mismaBase(cfg.endpoint, YC.endpoint)) { ls.del('por.datos'); ls.del('por.veh'); ls.del('por.per'); }
  cfg.endpoint = YC.endpoint; delete cfg.endpoint_manual; ls.set('por.cfg', cfg);
  ses = { token: YC.token, usuario: ses && ses.token === YC.token && ses.usuario && ses.usuario.rol ? ses.usuario : (YC.usuario || { nombre: '', rol: '' }) };
  ls.set('por.ses', ses);
}
/* Dentro del Ypoti Campo, cada registro se confirma con Face ID o huella (o la contraseña del app). */
function identidad(texto) { return YC && window.YpotiCampo && window.YpotiCampo.confirmar ? Promise.resolve(window.YpotiCampo.confirmar(texto)).then(Boolean, () => false) : Promise.resolve(true); }
async function conIdentidad(texto) { const ok = await identidad(texto); if (!ok) toast('No se confirmó: no se registró nada'); return ok; }
const D_VACIO = () => ({ rev: '', vivo: [], chapas: [], params: { limite_paso_min: 40, limites: {}, modo_restricto: false, baul_obligatorio: true, fase_implementacion: true }, config: { estancias: ['Ypoti', 'Itavera', 'Guayevi'], paso: 'De paso', portones: ['Arroyito', 'Azotey'], categorias: ['Director', 'Funcionario', 'Proveedor habitual', 'Vecino', 'Otro'], ia: false }, desfase: 0, ultSync: 0 });
let D = Object.assign(D_VACIO(), ls.get('por.datos', {}));
let cola = []; let serieDatos = 0;
const guardarCfg = () => ls.set('por.cfg', cfg);
function guardarDatos() { if (!ls.set('por.datos', D)) ls.set('por.datos', Object.assign({}, D, { vivo: D.vivo.map(m => Object.assign({}, m, { mini: '' })) })); }
const ahora = () => Date.now() + (D.desfase || 0);
const rol = () => (ses && ses.usuario ? ses.usuario.rol : '');
const esPortero = () => rol() === 'portero', esAdmin = () => rol() === 'admin';
const porton = () => cfg.porton || (ses && ses.usuario && ses.usuario.porton) || '';
const PASO = () => D.config.paso;
const limiteMs = () => (D.params.limite_paso_min || 40) * 60000;
/* Tiempo que puede estar adentro: de paso, el límite de paso; a una estancia, el del motivo (0 = sin límite). Los periódicos no tienen. */
const limCamion = () => D.params.limite_camion_min === undefined ? 4320 : Number(D.params.limite_camion_min) || 0;
const motivoLimite = m => m === 'Descarga de materia prima' ? 'Entrega o retiro de carga' : m;
/** Límite de un registro con los límites vigentes: de paso; camión (cualquier motivo); si no, según el motivo. */
const limiteMsDe = m => m.periodico === 'si' || !m.entrada_ms ? 0 : m.destino === PASO() ? limiteMs() : m.tipo === 'camion' ? limCamion() * 60000 : (Number((D.params.limites || {})[motivoLimite(m.motivo)]) || 0) * 60000;
const excedido = m => { const l = limiteMsDe(m); return l > 0 && ahora() - m.entrada_ms > l; };
const limiteTxt = m => m.destino === PASO() ? 'de paso: ' + fmtMin(D.params.limite_paso_min || 40) : (m.tipo === 'camion' ? 'camión' : m.motivo || 'visita') + ': ' + fmtMin(limiteMsDe(m) / 60000);
const restricto = () => D.params.modo_restricto === true; // alta seguridad · cédula de todos los ocupantes
const baulOn = () => D.params.baul_obligatorio !== false; // alta seguridad · foto del baúl (autos y camionetas)
/* Índice de vehículos conocidos: lo manda el servidor de a poco y queda en el teléfono, para decidir al instante qué pantalla abrir. */
let VEH_IX = ls.get('por.veh', {});
const vehDesde = () => { let m = 0; for (const k in VEH_IX) if (VEH_IX[k].am > m) m = VEH_IX[k].am; return m; };
function guardarVeh(lista) { lista.forEach(x => { if (x && x.c) VEH_IX[x.c] = x; }); const ks = Object.keys(VEH_IX); if (ks.length > 4000) ks.sort((a, b) => VEH_IX[a].am - VEH_IX[b].am).slice(0, ks.length - 3500).forEach(k => delete VEH_IX[k]); ls.set('por.veh', VEH_IX); }
const claseDestino = m => m.periodico === 'si' ? 'd-periodico' : m.destino === PASO() ? 'd-paso' : m.destino ? 'd-' + m.destino : '';
const fmtFecha = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
/* Una chapa periódica con el plazo vencido deja de valer: ese vehículo vuelve a registrarse como cualquier otro. */
const vigente = c => c.tipo !== 'periodico' || !c.hasta || c.hasta >= fmtDia(ahora());
const chapaLista = c => D.chapas.filter(x => mismaChapa(x.chapa, c) && vigente(x))[0] || null;
/* Marca de cada estancia: en las tarjetas y en los botones va la marca en lugar del nombre. */
const MARCA = { Ypoti: 'm-ypoti', Itavera: 'm-itavera', Guayevi: 'm-guayevi' };
const marcaEst = e => MARCA[e] ? '<span class="marca-e ' + MARCA[e] + '" role="img" aria-label="' + h(e) + '" title="' + h(e) + '">' + (e === 'Guayevi' ? 'G' : '') + '</span>' : '';
const enFase = () => D.params.fase_implementacion !== false;
const chapaVencida = c => D.chapas.filter(x => mismaChapa(x.chapa, c) && !vigente(x))[0] || null;

/* La base viva que ve la pantalla = lo que mandó el servidor + lo que este teléfono todavía no pudo enviar. */
let vivoCache = null, vivoSerie = -1;
function movDeCola(it) { const m = it.cuerpo.mov, o = Number(m.otras_personas) || 0; return Object.assign({}, m, { estado: 'adentro', chapa: normChapa(m.chapa), periodico: '', personas: String(o + 1), otras_personas: String(o), carga: m.carga ? 'si' : 'no', entrada_ms: m.hora_tel_ms + (D.desfase || 0), entrada_porton: m.porton, entrada_por: ses ? ses.usuario.nombre : '', alertas: '', salida_ms: 0, sin_chapa: normChapa(m.chapa) ? '' : 'si', sin_documento: m.sin_documento ? 'si' : '', _pend: true }); }
function vivo() {
  if (vivoCache && vivoSerie === serieDatos) return vivoCache;
  const filas = D.vivo.slice();
  cola.forEach(it => {
    if (it.error) return; const c = it.cuerpo;
    if (it.tipo === 'entrada') { if (!filas.some(f => f.id === c.mov.id)) filas.push(movDeCola(it)); }
    else if (it.tipo === 'salida') { const i = filas.findIndex(f => f.estado === 'adentro' && (c.id ? f.id === c.id : f.chapa && mismaChapa(f.chapa, c.chapa))); if (i >= 0) filas[i] = Object.assign({}, filas[i], { estado: 'salio', salida_ms: c.hora_tel_ms + (D.desfase || 0), salida_porton: c.porton, personas_salida: String(c.personas_salida), _pend: true }); }
    else if (it.tipo === 'persona') { const p = PER[c.persona] || {}, ms = c.hora_tel_ms + (D.desfase || 0), i = filas.findIndex(f => f.estado === 'adentro' && (f.persona === c.persona || (!f.persona && ((p.c && f.conductor_ci === p.c) || (p.ch && f.chapa && mismaChapa(f.chapa, p.ch)))))); if (filas.some(f => f.id === c.pid)) return;
      if (i >= 0) filas[i] = Object.assign({}, filas[i], { estado: 'salio', salida_ms: ms, salida_porton: c.sentido === 'salida' ? c.porton : '', _pend: true });
      if (c.sentido === 'entrada') filas.push({ id: c.pid, estado: 'adentro', periodico: 'si', persona: c.persona, chapa: p.ch || '', tipo: p.t || 'otro', destino: p.es || '', motivo: 'Periódico', motivo_detalle: p.cg || '', conductor_nombre: p.n || '', conductor_ci: p.c || '', foto_mini: p.fm || '', descripcion: p.d || '', entrada_ms: ms, entrada_porton: c.porton, alertas: '', salida_ms: 0, _pend: true }); }
    else if (it.tipo === 'periodico') { const ch = normChapa(c.chapa); const i = filas.findIndex(f => f.estado === 'adentro' && f.chapa === ch); if (i >= 0) filas[i] = Object.assign({}, filas[i], { estado: 'salio', salida_ms: c.hora_tel_ms + (D.desfase || 0), salida_porton: c.porton, _pend: true }); else { const l = chapaLista(ch) || {}; filas.push({ id: c.pid, estado: 'adentro', periodico: 'si', chapa: ch, tipo: 'camioneta', destino: l.estancia || '', motivo: 'Periódico', motivo_detalle: l.categoria || '', conductor_nombre: l.titular || '', entrada_ms: c.hora_tel_ms + (D.desfase || 0), entrada_porton: c.porton, alertas: '', salida_ms: 0, _pend: true }); } }
  });
  vivoCache = filas; vivoSerie = serieDatos; return filas;
}
const adentro = () => vivo().filter(m => m.estado === 'adentro');
const enAlerta = m => m.estado === 'adentro' && excedido(m);
const abiertoPorChapa = c => c ? adentro().filter(m => mismaChapa(m.chapa, c))[0] || null : null;
const movPorId = id => vivo().filter(m => m.id === id)[0] || null;

/* ---------- avisos en pantalla ---------- */
let toastT = null;
function toast(msg, ms) { let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), ms || 3800); }
function sonar() { try { if (navigator.vibrate) navigator.vibrate([250, 120, 250]); const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const a = new C(); [0, .28].forEach(d => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.18, a.currentTime + d); o.start(a.currentTime + d); o.stop(a.currentTime + d + .18); }); setTimeout(() => a.close(), 900); } catch (e) {} }
function modal(html) { cerrarModal(); const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = '<div class="hoja" role="dialog" aria-modal="true">' + html + '</div>'; m.addEventListener('click', e => { if (e.target === m) cerrarModal(); }); document.body.appendChild(m); return m; }
function cerrarModal() { $$('.modal').forEach(m => m.remove()); if (confirmarRes) { const r = confirmarRes; confirmarRes = null; r(false); } if (motivoRes) { const r = motivoRes; motivoRes = null; r(null); } }
/* Pide un motivo escrito (por ejemplo, por qué se registra con una foto que la IA marcó como mal sacada). Devuelve el texto o null. */
let motivoRes = null;
function motivoFotos(texto, si) { return new Promise(res => { modal('<div class="stack"><p>' + h(texto) + '</p><label class="f"><span>Motivo</span><textarea id="mot-txt" rows="3" maxlength="200" placeholder="Ej.: es de noche y no hay más luz; el camión no se puede abrir"></textarea></label><p class="hint" id="mot-hint" role="alert"></p><div class="row nw"><button type="button" class="btn" data-a="mot" data-v="0">Volver</button><button type="button" class="btn primary" data-a="mot" data-v="1">' + h(si || 'Registrar') + '</button></div></div>'); motivoRes = res; setTimeout(() => { const t = $('#mot-txt'); if (t) t.focus(); }, 50); }); }
/* Pregunta de sí o no dentro del app (los diálogos del navegador se pueden bloquear y dejaban trabado el botón de volver). */
let confirmarRes = null;
function confirmar(texto, si, no) { return new Promise(res => { modal('<div class="stack"><p>' + h(texto) + '</p><div class="row nw"><button type="button" class="btn" data-a="conf" data-v="0">' + h(no || 'Cancelar') + '</button><button type="button" class="btn primary" data-a="conf" data-v="1">' + h(si || 'Sí') + '</button></div></div>'); confirmarRes = res; }); }
function verFoto(src) { const v = document.createElement('div'); v.className = 'visor'; v.innerHTML = '<img alt="Foto ampliada" src="' + h(src) + '">'; v.addEventListener('click', () => v.remove()); document.body.appendChild(v); }

/* ---------- red y servidor ---------- */
async function api(body, opc) {
  opc = opc || {};
  if (!cfg.endpoint) throw new Error('Falta configurar la dirección del servidor');
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null; const to = setTimeout(() => { if (ctrl) ctrl.abort(); }, opc.timeout || 30000);
  const cuerpo = Object.assign({ token: ses ? ses.token : undefined, appv: APP_VERSION, disp: cfg.disp, vd: vehDesde(), pd: perDesde() }, body);
  try {
    const res = await fetchServidor(cfg.endpoint, { method: 'POST', body: JSON.stringify(cuerpo), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined });
    const txt = await res.text(); let j = null; try { j = JSON.parse(txt); } catch (e) { throw new Error('el servidor respondió algo inesperado (HTTP ' + res.status + ')'); }
    if (j && j.sesion_invalida && ses && cuerpo.token === ses.token && !opc.sinCorte) sesionVencida(j.error);
    return j;
  } catch (e) { if (e && e.name === 'AbortError') throw new Error('el servidor no respondió a tiempo'); throw e; }
  finally { clearTimeout(to); }
}
/* Para las pantallas de consulta: devuelve la respuesta o lanza el error con el texto del servidor. */
const PIDE_IDENTIDAD = { anular: 'Anular el registro', cerrar: 'Cerrar sin salida', cerrar_lote: 'Dar de baja sin salida', periodico_corregir: 'Corregir el paso', chapa_corregir: 'Corregir la chapa', usuario_guardar: 'Guardar el usuario', chapa_guardar: 'Guardar la chapa', persona: 'Guardar la credencial', chapa_borrar: 'Quitar la chapa', param_guardar: 'Cambiar la configuración' };
async function pedir(body, opc) { if (body && PIDE_IDENTIDAD[body.accion] && !(opc && opc.confirmado) && !(await identidad(PIDE_IDENTIDAD[body.accion]))) throw new Error('No se confirmó: no se guardó nada'); const r = await api(body, opc); if (!r || !r.ok) throw new Error((r && r.error) || 'el servidor no respondió'); return r; }
/* Versión del servidor: lo nuevo del app que necesita el servidor nuevo se enciende recién cuando el servidor lo tiene. */
const verMin = (v, min) => { const a = String(v || '0').split('.').map(Number), b = min.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; } return true; };
const srv118 = () => verMin(D.sv, '1.18.0');
function aplicarEstado(r) {
  if (r && r.v) D.sv = r.v;
  if (!r || !r.ok) return;
  if (r.hora) { D.desfase = r.hora - Date.now(); D.ultSync = Date.now(); }
  if (r.usuario && ses) { const cambio = JSON.stringify(ses.usuario) !== JSON.stringify(r.usuario); ses.usuario = r.usuario; if (cambio) { ls.set('por.ses', ses); pintarCabecera(); pintarNav(); } }
  if (r.veh && r.veh.length) guardarVeh(r.veh); if (r.per && r.per.length) guardarPer(r.per);
  if (!r.igual && r.vivo) { D.rev = r.rev; D.vivo = r.vivo; if (r.chapas) D.chapas = r.chapas; if (r.params) D.params = r.params; if (r.config) D.config = r.config; serieDatos++; guardarDatos(); alCambiarDatos(); }
  else guardarDatos();
}
let sincronizando = false;
async function sincronizar(forzar, ms) {
  if (!ses || sincronizando || !navigator.onLine || !cfg.endpoint) return false; sincronizando = true;
  try { const r = await api({ accion: 'sync', rev: forzar ? '' : D.rev }, { timeout: ms || 25000 }); aplicarEstado(r); return !!(r && r.ok); } catch (e) { return false; } finally { sincronizando = false; pintarRed(); }
}
function pintarRed() {
  const p = $('#net'); if (!p) return; const pend = cola.filter(x => !x.error).length, err = cola.filter(x => x.error).length; const on = navigator.onLine;
  p.className = 'pill net ' + (on ? 'online' : 'offline') + (pend || err ? ' pend' : '');
  p.textContent = err ? err + ' con error' : pend ? pend + (pend === 1 ? ' pendiente' : ' pendientes') : on ? 'En línea' : 'Sin señal';
}
window.addEventListener('online', () => { pintarRed(); enviarCola(); sincronizar(); });
window.addEventListener('offline', pintarRed);

/* ---------- cola de envío: nada de lo registrado se pierde si no hay señal ---------- */
const ACCION = { entrada: 'entrada', salida: 'salida', periodico: 'paso_periodico', persona: 'paso_persona' };
const alEnviar = {}; // id de la cola → función que recibe la respuesta del servidor (para la pantalla que está esperando)
async function encolar(tipo, cuerpo, id) { const it = { id: id, tipo: tipo, cuerpo: cuerpo, creado: Date.now(), intentos: 0 }; cola.push(it); serieDatos++; try { await idb.set('cola', it.id, it); } catch (e) { toast('No se pudo guardar en el teléfono: anote este registro en papel'); } pintarRed(); enviarCola(); return it; }
async function quitarDeCola(id) { cola = cola.filter(x => x.id !== id); serieDatos++; try { await idb.del('cola', id); } catch (e) {} }
let enviando = false, reintentoT = null, esperaReintento = 8000;
function reintentarLuego() { clearTimeout(reintentoT); reintentoT = setTimeout(enviarCola, esperaReintento); esperaReintento = Math.min(esperaReintento * 1.6, 90000); }
async function enviarCola() {
  if (enviando || !ses || !cfg.endpoint) return; if (!navigator.onLine) { pintarRed(); return; }
  enviando = true; clearTimeout(reintentoT);
  try {
    for (;;) {
      const it = cola.filter(x => !x.error)[0]; if (!it) break;
      const cuerpo = JSON.parse(JSON.stringify(it.cuerpo)); if (it.tipo === 'entrada') cuerpo.mov.enviado_ms = Date.now(); else cuerpo.enviado_ms = Date.now();
      // Salida sin entrada y sin chapa: el servidor pide una nota de quién sale; si el portero cargó el nombre o la cédula, va como nota.
      if (it.tipo === 'salida' && cuerpo.sin_entrada && !cuerpo.chapa && !String(cuerpo.salida_obs || '').trim()) cuerpo.salida_obs = ['Sin chapa', cuerpo.conductor_nombre, cuerpo.conductor_ci ? 'CI ' + cuerpo.conductor_ci : '', (TIPOS.find(t => t[0] === cuerpo.tipo) || [])[1]].filter(Boolean).join(' · ');
      let r = null; it.intentos++;
      try { r = await api(Object.assign({ accion: ACCION[it.tipo] }, cuerpo), { timeout: 70000 }); } catch (e) { reintentarLuego(); break; }
      if (r && r.ok) { esperaReintento = 8000; await quitarDeCola(it.id); aplicarEstado(r); if (alEnviar[it.id]) { try { alEnviar[it.id](r); } catch (e) {} delete alEnviar[it.id]; } continue; }
      if (r && r.sesion_invalida) break;
      if (!r || r.interno) { reintentarLuego(); break; }
      it.error = r.error || 'el servidor lo rechazó'; serieDatos++; try { await idb.set('cola', it.id, it); } catch (e) {}
      toast('No se pudo registrar: ' + it.error, 6000); alCambiarDatos();
    }
  } finally { enviando = false; pintarRed(); }
}

/* ---------- fotos ---------- */
function comprimir(archivo, lado, calidad) {
  return new Promise((res, rej) => { const url = URL.createObjectURL(archivo); const img = new Image();
    img.onload = () => { let w = img.naturalWidth, hh = img.naturalHeight; const s = Math.min(1, lado / Math.max(w, hh)); w = Math.max(1, Math.round(w * s)); hh = Math.max(1, Math.round(hh * s)); const c = document.createElement('canvas'); c.width = w; c.height = hh; c.getContext('2d').drawImage(img, 0, 0, w, hh); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', calidad)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No se pudo leer la foto')); }; img.src = url; });
}
function achicar(dataUrl, lado, calidad) { return new Promise(res => { const img = new Image(); img.onload = () => { const s = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', calidad)); }; img.onerror = () => res(''); img.src = dataUrl; }); }
/* Cámara dentro del app, con un dibujo de guía para encuadrar. Devuelve la foto ya achicada (o null si se canceló).
   Si el teléfono no deja abrir la cámara dentro del app, ofrece la cámara del propio teléfono (sin guía). */
const TRAZO = 'fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="9 7"';
const GUIAS = {
  auto: { txt: 'De frente: que se vean la chapa y las personas que van adentro', svg: '<svg viewBox="0 0 300 240" aria-hidden="true"><g ' + TRAZO + '><path d="M70 96 L90 40 Q94 30 106 30 L194 30 Q206 30 210 40 L230 96"/><rect x="38" y="96" width="224" height="92" rx="18"/><path d="M84 92 L100 46 L200 46 L216 92 Z"/><rect x="20" y="86" width="20" height="13" rx="4"/><rect x="260" y="86" width="20" height="13" rx="4"/><rect x="52" y="112" width="42" height="20" rx="8"/><rect x="206" y="112" width="42" height="20" rx="8"/><rect x="112" y="150" width="76" height="24" rx="3"/><rect x="52" y="188" width="34" height="26" rx="7"/><rect x="214" y="188" width="34" height="26" rx="7"/><circle cx="122" cy="68" r="9"/><path d="M106 90 Q122 74 138 90"/><circle cx="178" cy="68" r="9"/><path d="M162 90 Q178 74 194 90"/></g><text x="150" y="167" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" font-family="sans-serif">CHAPA</text></svg>' },
  doc: { txt: 'La cédula entera dentro del marco, sin reflejos', svg: '<svg viewBox="0 0 300 240" aria-hidden="true"><g ' + TRAZO + '><rect x="22" y="38" width="256" height="162" rx="12"/><rect x="40" y="68" width="62" height="78" rx="5"/><path d="M122 80 H250 M122 104 H250 M122 128 H210"/></g></svg>' },
  chapa: { txt: 'De cerca: la chapa entera dentro del marco, que se lean las letras y los números', svg: '<svg viewBox="0 0 300 240" aria-hidden="true"><g ' + TRAZO + '><rect x="28" y="72" width="244" height="96" rx="10"/><path d="M28 96 H272"/><path d="M60 136 H240"/></g></svg>' },
  rostro: { txt: 'La cara de frente, sin gorra ni lentes oscuros', svg: '<svg viewBox="0 0 300 240" aria-hidden="true"><g ' + TRAZO + '><ellipse cx="150" cy="104" rx="58" ry="74"/><path d="M58 236 Q66 180 150 178 Q234 180 242 236"/></g></svg>' },
  moto: { txt: 'De frente y un poco de costado: que se vean el faro, el guardabarros y el tanque', svg: '<svg viewBox="0 0 300 240" aria-hidden="true"><g ' + TRAZO + '><circle cx="78" cy="176" r="40"/><circle cx="228" cy="176" r="40"/><path d="M78 176 L112 92 M96 82 L130 74 M112 100 Q150 78 178 104 L228 112 M178 104 L150 170 L78 176 M150 170 L228 176"/><circle cx="98" cy="104" r="12"/></g></svg>' },
  libre: { txt: 'Que se vea entero, con las personas', svg: '<svg viewBox="0 0 300 240" aria-hidden="true"><g ' + TRAZO + ' stroke-dasharray="none"><path d="M24 62 V24 H62 M238 24 H276 V62 M276 178 V216 H238 M62 216 H24 V178"/></g></svg>' }
};
let camCerrar = null;
function sacarFoto(guia) {
  const g = GUIAS[guia] || GUIAS.libre;
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'cam'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Cámara');
    el.innerHTML = '<video playsinline autoplay muted></video><div class="cam-guia">' + g.svg + '</div><div class="cam-txt">' + h(g.txt) + '</div><div class="cam-est" role="status"><span class="spin"></span> Abriendo la cámara…</div><div class="cam-pie"><button type="button" class="cam-b" data-c="cancelar">Cancelar</button><button type="button" class="cam-disp" data-c="disparar" aria-label="Sacar la foto" disabled></button><button type="button" class="cam-b" data-c="luz" style="visibility:hidden">Luz</button></div>';
    document.body.appendChild(el);
    let stream = null, hecho = false, luz = false; const video = $('video', el), est = $('.cam-est', el);
    const cerrar = v => { if (hecho) return; hecho = true; try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (e) {} el.remove(); camCerrar = null; res(v); };
    camCerrar = () => cerrar(null);
    const sinCamara = msg => { est.innerHTML = '<p>' + h(msg) + '</p><button type="button" class="btn primary" data-c="archivo">Usar la cámara del teléfono</button>'; };
    const porArchivo = () => { const inp = $('#camara'); inp.value = ''; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; try { cerrar(await comprimir(f, 1600, .82)); } catch (e) { toast(e.message); } }; inp.click(); };
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c;
      if (c === 'cancelar') cerrar(null);
      else if (c === 'archivo') porArchivo();
      else if (c === 'luz') { luz = !luz; try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: luz }] }); b.classList.toggle('on', luz); } catch (err) {} }
      else if (c === 'disparar') {
        const w0 = video.videoWidth, h0 = video.videoHeight; if (!w0 || !h0) return;
        const k = Math.min(1, 1600 / Math.max(w0, h0)); const cv = document.createElement('canvas'); cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k); cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
        cerrar(cv.toDataURL('image/jpeg', .82));
      }
    });
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { sinCamara('Este teléfono no deja abrir la cámara dentro del app.'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }).then(st => {
      if (hecho) { st.getTracks().forEach(t => t.stop()); return; }
      stream = st; video.srcObject = st;
      video.onloadedmetadata = () => { video.play().catch(() => {}); est.remove(); $('.cam-disp', el).disabled = false;
        try { const cap = st.getVideoTracks()[0].getCapabilities ? st.getVideoTracks()[0].getCapabilities() : {}; if (cap.torch) $('[data-c="luz"]', el).style.visibility = 'visible'; } catch (e) {} };
    }).catch(() => sinCamara('No se pudo abrir la cámara dentro del app (falta el permiso o está en uso).'));
  });
}
const fotosMem = new Map();
async function fotoGuardar(id, data) { fotosMem.set(id, data); try { await idb.set('fotos', id, { t: Date.now(), d: data }); } catch (e) {} }
async function fotoTraer(id) {
  if (!id) return null; if (CARAS.get(id)) return CARAS.get(id); if (fotosMem.has(id)) return fotosMem.get(id);
  try { const v = await idb.get('fotos', id); if (v && v.d) { fotosMem.set(id, v.d); return v.d; } } catch (e) {}
  if (!navigator.onLine) return null;
  try { const r = await api({ accion: 'foto', id: id }, { timeout: 40000 }); if (r && r.ok && r.imagen) { fotoGuardar(id, r.imagen); return r.imagen; } } catch (e) {}
  return null;
}
async function podarFotos() { try { const ks = await idb.claves('fotos'); if (ks.length < 260) return; const todas = []; for (const k of ks) { const v = await idb.get('fotos', k); todas.push([k, (v && v.t) || 0]); } todas.sort((a, b) => a[1] - b[1]); for (const x of todas.slice(0, todas.length - 180)) await idb.del('fotos', x[0]); } catch (e) {} }
/* Pone en la página las fotos que se piden con data-foto="id" (primero las del teléfono, si no las del servidor).
   Las de las tarjetas se cargan recién cuando entran en pantalla y de a cuatro, para no saturar al servidor. */
const colaFotos = []; let fotosActivas = 0;
function ponerFoto(el, d) {
  if (d) { if (el.tagName === 'IMG') { el.src = d; el.classList.remove('hidden'); const ph = el.nextElementSibling; if (ph && ph.classList.contains('fotoph')) ph.remove(); } else { el.style.backgroundImage = 'url(' + d + ')'; el.textContent = ''; } }
  else { const ph = el.nextElementSibling; if (ph && ph.classList.contains('fotoph')) ph.textContent = navigator.onLine ? 'La foto no está disponible' : 'Sin señal: la foto se verá al volver la conexión'; }
}
function atenderFotos() { while (fotosActivas < 4 && colaFotos.length) { const el = colaFotos.shift(); if (!el.isConnected) continue; fotosActivas++; fotoTraer(el.dataset.foto).then(d => { if (el.isConnected) ponerFoto(el, d); }, () => {}).then(() => { fotosActivas--; atenderFotos(); }); } }
const obsFotos = ('IntersectionObserver' in window) ? new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) { obsFotos.unobserve(e.target); colaFotos.push(e.target); } }); atenderFotos(); }, { rootMargin: '300px' }) : null;
function cargarFotos(raiz) {
  $$('[data-foto]', raiz || document).forEach(el => { if (!el.dataset.foto || el.dataset.cargada) return; el.dataset.cargada = '1';
    if (fotosMem.has(el.dataset.foto)) ponerFoto(el, fotosMem.get(el.dataset.foto)); else if (obsFotos && el.tagName !== 'IMG') obsFotos.observe(el); else colaFotos.push(el); });
  atenderFotos();
}

/* ---------- escala fija: sin zoom con dos dedos ni con doble toque ---------- */
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches && e.touches.length > 1 && !e.target.closest('.visor')) e.preventDefault(); }, { passive: false });
let ultimoToque = 0; document.addEventListener('touchend', e => { const t = Date.now(); if (t - ultimoToque < 320 && !e.target.closest('input, textarea, select, button, [data-a]')) e.preventDefault(); ultimoToque = t; }, { passive: false });
document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

/* ---------- navegación ---------- */
const VISTAS = {}; const ACC = {}; const INP = {}; const pila = [];
const vistaActual = () => pila[pila.length - 1] || null;
function pintar(conservarScroll) {
  const v = vistaActual(); if (!v) return; const def = VISTAS[v.nombre]; const y = window.scrollY;
  $('#vista').innerHTML = def.html(v.args || {}); pintarCabecera(); pintarNav();
  $$('#vista .back').forEach(b => b.remove()); // el botón de volver vive en la cabecera fija
  window.scrollTo(0, conservarScroll ? y : 0); if (def.listo) def.listo(v.args || {}); cargarFotos();
}
function ir(nombre, args) { pila.push({ nombre: nombre, args: args || {} }); try { history.pushState({ n: pila.length }, ''); } catch (e) {} pintar(); }
function reemplazar(nombre, args) { pila[pila.length - 1] = { nombre: nombre, args: args || {} }; pintar(); }
function raiz(nombre, args) { pila.length = 0; pila.push({ nombre: nombre, args: args || {} }); pintar(); }
function volver() { if (pila.length > 1) { pila.pop(); pintar(); } else if (ses) raiz(tabInicial()); }
/* Antes de dejar una pantalla con datos a medio cargar se pregunta; si se sale, la pantalla limpia lo suyo. */
async function puedeSalir() { const v = vistaActual(); const def = v && VISTAS[v.nombre]; if (!def) return true; if (def.sucio && def.sucio(v.args) && !(await confirmar('Hay datos cargados que todavía no se registraron. ¿Descartarlos?', 'Descartar', 'Seguir cargando'))) return false; if (def.limpiar) def.limpiar(v.args); return true; }
const quedarse = () => { try { history.pushState({}, ''); } catch (e) {} };
window.addEventListener('popstate', () => { if (camCerrar) { camCerrar(); quedarse(); return; } if ($('.visor')) { $('.visor').remove(); quedarse(); return; } if ($('.modal')) { cerrarModal(); quedarse(); return; } const v = vistaActual(); const def = v && VISTAS[v.nombre]; if (def && def.sucio && def.sucio(v.args)) { quedarse(); ACC.volver(); return; } if (def && def.limpiar) def.limpiar(v.args); volver(); });
function alCambiarDatos() { const v = vistaActual(); if (!v) return; const def = VISTAS[v.nombre]; if (def.alCambiar) def.alCambiar(v.args || {}); pintarNav(); revisarAlertas(); cargarFotos(); }
const TABS = () => [esPortero() ? ['porton', 'Portón', '🚧'] : null, ['adentro', 'Adentro', '📋'], esPortero() ? null : ['periodicos', 'Periódicos', '🪪'], ['historial', 'Historial', '🗂️'], ['mas', 'Más', '☰']].filter(Boolean);
function pintarNav() {
  const nav = $('#nav'); if (!ses) { nav.classList.add('hidden'); return; } nav.classList.remove('hidden');
  const base = pila[0] ? pila[0].nombre : ''; const nAl = adentro().filter(enAlerta).length, nPer = perPendientes();
  $('.in', nav).innerHTML = TABS().map(t => '<button type="button" data-a="tab" data-tab="' + t[0] + '" class="' + (base === t[0] ? 'on' : '') + '"' + (base === t[0] ? ' aria-current="page"' : '') + '><span class="i" aria-hidden="true">' + t[2] + '</span>' + t[1] + (t[0] === 'adentro' && nAl ? '<span class="badge">' + nAl + '</span>' : t[0] === 'periodicos' && nPer ? '<span class="badge" aria-label="' + nPer + ' por autorizar">' + nPer + '</span>' : '') + '</button>').join('');
}
function pintarCabecera() {
  const c = $('#cab'); if (!ses) { c.classList.add('hidden'); document.body.classList.remove('con-cab'); return; } c.classList.remove('hidden');
  document.body.classList.add('con-cab'); $('#cab-volver').classList.toggle('hidden', pila.length < 2);
  $('#cab-titulo').textContent = 'Portería'; $('#cab-quien').textContent = ses.usuario.nombre + ' · ' + (ROL_TXT[ses.usuario.rol] || '');
  const p = $('#cab-porton'); if (esPortero()) { p.classList.remove('hidden'); p.textContent = porton() ? '🚧 ' + porton() : 'Elegir portón'; } else p.classList.add('hidden');
  pintarRed();
}
ACC.tab = async el => { const t = el.dataset.tab; if (!(await puedeSalir())) return; raiz(t); };
ACC.mot = el => { if (el.dataset.v === '1') { const t = String(($('#mot-txt') || {}).value || '').trim(); if (t.length < 5) { const hi = $('#mot-hint'); if (hi) hi.textContent = 'Escriba el motivo (al menos unas palabras).'; return; } const r = motivoRes; motivoRes = null; cerrarModal(); if (r) r(t); } else cerrarModal(); };
ACC.conf = el => { const r = confirmarRes; confirmarRes = null; cerrarModal(); if (r) r(el.dataset.v === '1'); };
let volviendo = false;
ACC.volver = async () => { if (volviendo) return; volviendo = true; try { if (await puedeSalir()) volver(); } finally { volviendo = false; } };
ACC['ver-foto'] = async el => { const src = el.dataset.src || (el.tagName === 'IMG' ? el.src : '') || (el.dataset.foto ? await fotoTraer(el.dataset.foto) : ''); if (src) verFoto(src); };
ACC['ver-foto-id'] = async el => { const d = await fotoTraer(el.dataset.id); if (d) verFoto(d); else toast('La foto no está disponible ahora'); };
ACC['cerrar-modal'] = cerrarModal;
ACC['elegir-porton'] = () => {
  modal('<div class="stack"><h2>¿En qué portón está de guardia?</h2><p class="hint">Queda guardado en este teléfono. Cada entrada y salida se registra con el portón elegido.</p>' + D.config.portones.map(p => '<button type="button" class="btn big' + (porton() === p ? ' primary' : '') + '" data-a="fijar-porton" data-p="' + h(p) + '">🚧 ' + h(p) + '</button>').join('') + '</div>');
};
ACC['fijar-porton'] = el => { cfg.porton = el.dataset.p; guardarCfg(); cerrarModal(); pintarCabecera(); const v = vistaActual(); if (v && v.nombre === 'porton') pintar(); };
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; const fn = ACC[el.dataset.a]; if (fn) { if (el.tagName !== 'INPUT') e.preventDefault(); fn(el, e); } });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-a]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('input', e => { const el = e.target.closest('[data-i]'); if (!el) return; const fn = INP[el.dataset.i]; if (fn) fn(el, e); });
document.addEventListener('submit', e => { const f = e.target.closest('form[data-s]'); if (!f) return; e.preventDefault(); const fn = ACC[f.dataset.s]; if (fn) fn(f, e); });

/* ---------- reloj: tiempos que corren y alertas de "de paso" ---------- */
const avisados = new Set(ls.get('por.avisados', []));
function revisarAlertas() {
  if (!ses) return; const al = adentro().filter(enAlerta); let nuevos = 0;
  al.forEach(m => { if (!avisados.has(m.id)) { avisados.add(m.id); nuevos++; toast('⚠ ' + (m.chapa ? fmtChapa(m.chapa) : 'Sin chapa') + ' superó su tiempo límite (' + limiteTxt(m) + ')', 7000); } });
  if (nuevos) { sonar(); ls.set('por.avisados', Array.from(avisados).slice(-300)); pintarNav(); const v = vistaActual(); const def = v && VISTAS[v.nombre]; if (def && def.alCambiar) def.alCambiar(v.args || {}); }
}
const hastaTxt = hasta => { const f = hasta - ahora(); return f > 0 ? 'le quedan ' + fmtDur(f) : 'pasó el límite hace ' + fmtDur(-f); };
function tictac() {
  const t = ahora();
  $$('[data-t0]').forEach(el => { const t0 = Number(el.dataset.t0); if (!t0) return; const ms = t - t0; el.textContent = fmtDur(ms, el.dataset.largo === '1'); const lim = Number(el.dataset.lim); if (lim) { const tarde = ms > lim; const caja = el.closest('.reloj, .mov'); if (caja) caja.classList.toggle(caja.classList.contains('reloj') ? 'tarde' : 'alerta', tarde); } });
  $$('[data-hasta]').forEach(el => { el.textContent = hastaTxt(Number(el.dataset.hasta)); });
}
setInterval(() => { tictac(); }, 1000);
setInterval(revisarAlertas, 15000);
setInterval(() => { if (document.visibilityState === 'visible') { sincronizar(); enviarCola(); } }, 45000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sincronizar(); enviarCola(); buscarActualizacion(); } });

/* ---------- sesión ---------- */
function sesionVencida(msg) { if (YC && window.YpotiCampo && window.YpotiCampo.renovar) { window.YpotiCampo.renovar(msg || ''); return; } ses = null; ls.del('por.ses'); D = D_VACIO(); ls.del('por.datos'); VEH_IX = {}; ls.del('por.veh'); olvidarPer(); serieDatos++; raiz('ingreso', { error: msg || 'La sesión terminó' }); }
async function entrarCon(token) {
  const t = String(token || '').trim(); if (t.replace(/[^A-Za-z0-9]/g, '').length < 10) throw new Error('Escriba el código de acceso completo');
  const previo = ses; ses = { token: t, usuario: { nombre: '', rol: '' } };
  let r; try { r = await api({ accion: 'entrar', pd: 0 }, { timeout: 40000, sinCorte: true }); } catch (e) { ses = previo; throw new Error('No hay conexión con el servidor: ' + e.message); }
  if (!r || !r.ok) { ses = previo; throw new Error((r && r.error) || 'No se pudo entrar'); }
  ses = { token: t, usuario: r.usuario }; ls.set('por.ses', ses); D = D_VACIO(); olvidarPer(); aplicarEstado(r); if (!D.params.limites) D.params.limites = {};
  if (r.usuario.porton && !cfg.porton) { cfg.porton = r.usuario.porton; guardarCfg(); }
}
function tabInicial() { return esPortero() ? 'porton' : 'adentro'; }
