/* ================= credenciales con QR (v1.23) =================
   Portero: lee el QR del funcionario y es como escribir la chapa de un periódico. El teléfono tiene la lista de personas con la huella
   de su código, así decide al instante y también sin señal. Administración: autoriza, da de baja y vuelve a sacar credenciales. */
let PER = ls.get('por.per', {}), PERQ = null, perSerie = 0;
const perDesde = () => { let m = 0; for (const k in PER) if (PER[k].am > m) m = PER[k].am; return m; };
function guardarPer(l) { l.forEach(x => { if (!x || !x.i) return; if (x.x) PER[x.i] = { i: x.i, x: 1, am: x.am }; else PER[x.i] = x; }); PERQ = null; perSerie++; ls.set('por.per', PER); if (esPortero()) bajarCaras(); }
function olvidarPer() { PER = {}; PERQ = null; perSerie++; ls.del('por.per'); }
const personas = () => Object.keys(PER).map(k => PER[k]).filter(p => !p.x);
const perVencida = p => !!(p.h && p.h < fmtDia(ahora())); const perVale = p => p.e === 'activo' && !perVencida(p);
const porHuella = q => { if (!PERQ) { PERQ = {}; personas().forEach(p => { if (p.q) PERQ[p.q] = p; }); } return PERQ[q] || null; };
const perPorChapa = c => c ? personas().filter(p => perVale(p) && p.ch && mismaChapa(p.ch, c)) : [];
/* La visita abierta de la persona: la de su credencial; si no, una cargada a mano con su cédula o su chapa (nunca la de otra credencial). */
function perAbierto(p) { const l = adentro(); return l.filter(m => m.persona === p.i)[0] || l.filter(m => !m.persona && p.c && m.conductor_ci === p.c)[0] || l.filter(m => !m.persona && p.ch && mismaChapa(m.chapa, p.ch))[0] || null; }
const esDirPer = p => /^director/i.test(p.cg || ''); const perPideBaul = p => baulOn() && tieneBaul(p.t) && !esDirPer(p);
const perVeh = p => (TIPO[p.t] || TIPO.otro).txt + (p.ch ? ' ' + fmtChapa(p.ch) : p.t === 'a_pie' || p.t === 'bicicleta' ? '' : ' sin chapa') + (p.d ? ' · ' + p.d : '');
async function huellaDe(codigo) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('qr|' + codigo.toUpperCase().replace(/^YP:/, '').replace(/[^A-Z0-9]/g, ''))); return Array.from(new Uint8Array(b)).map(x => ('0' + x.toString(16)).slice(-2)).join('').slice(0, 20); }

/* Las caras se bajan de a poco y quedan en el teléfono (en su propia base), para que aparezcan apenas se lee el QR. */
const CARAS = new Map(); let carasDb = null, bajandoCaras = false;
function abrirCaras() { if (carasDb) return carasDb; carasDb = new Promise(res => { try { const rq = indexedDB.open('porteria-caras', 1); rq.onupgradeneeded = () => { rq.result.createObjectStore('c'); }; rq.onsuccess = () => { const db = rq.result; try { const s = db.transaction('c').objectStore('c'), ks = s.getAllKeys(), vs = s.getAll(); vs.onsuccess = () => { (ks.result || []).forEach((k, i) => CARAS.set(k, vs.result[i])); res(db); }; vs.onerror = () => res(db); } catch (e) { res(db); } }; rq.onerror = () => res(null); } catch (e) { res(null); } }); return carasDb; }
/* Al cerrar la sesión no quedan caras en el teléfono; y se borran las de quienes ya no están en la lista. */
function borrarCaras(ids) { ids = ids || Array.from(CARAS.keys()); ids.forEach(i => CARAS.delete(i)); abrirCaras().then(db => { if (db) try { const s = db.transaction('c', 'readwrite').objectStore('c'); ids.forEach(i => s.delete(i)); } catch (e) {} }); }
async function bajarCaras() {
  if (bajandoCaras || !navigator.onLine) return; bajandoCaras = true;
  try { const db = await abrirCaras(); let vueltas = 0; const l = personas(); if (l.length) { const sirven = {}; l.forEach(p => { if (p.fm && p.e !== 'rechazado') sirven[p.fm] = 1; }); const sobran = Array.from(CARAS.keys()).filter(i => !sirven[i]); if (sobran.length) borrarCaras(sobran); }
    for (;;) { const f = personas().filter(p => p.fm && p.e !== 'rechazado' && !CARAS.has(p.fm)).slice(0, 10).map(p => p.fm); if (!f.length || !ses || !navigator.onLine || ++vueltas > 60) break;
      let r = null; try { r = await api({ accion: 'fotos', ids: f }, { timeout: 60000 }); } catch (e) {} if (!r || !r.ok || !r.fotos) break; f.forEach(id => CARAS.set(id, r.fotos[id] || ''));
      if (db) try { const s = db.transaction('c', 'readwrite').objectStore('c'); f.forEach(id => { if (r.fotos[id]) s.put(r.fotos[id], id); }); } catch (e) {} await new Promise(x => setTimeout(x, 700)); }
  } finally { bajandoCaras = false; }
}
const caraHtml = (p, clase) => '<div class="cara ' + (clase || '') + '"' + (CARAS.get(p.fm) ? ' style="background-image:url(' + CARAS.get(p.fm) + ')"' : p.fm ? ' data-foto="' + h(p.fm) + '"' : '') + ' role="img" aria-label="Foto de ' + h(p.n) + '">' + (p.fm ? '' : '🙂') + '</div>';

/* ---------- el paso ---------- */
/** Registra el paso y devuelve la ficha que se muestra. Se encola: sin señal también sirve. */
async function perPasar(p, sentido, via, extra) {
  const pid = nuevoId('p'), f = { p: p, pid: pid, sentido: sentido, via: via || 'qr', hora: ahora(), movId: '', extra: extra || {} };
  alEnviar[pid] = r => { f.movId = r.mov_id || ''; f.sentido = r.sentido || f.sentido; f.vale = r.vale !== false; fichaCambia(f); };
  await encolar('persona', Object.assign({ pid: pid, persona: p.i, porton: porton(), sentido: sentido, via: f.via, hora_tel_ms: Date.now() }, f.extra), pid); return f;
}
const fichaPaso = f => { const p = f.p, sale = f.sentido === 'salida';
  return '<div class="lec-f ok ' + (sale ? 'sale' : 'entra') + '" role="status" data-pid="' + h(f.pid) + '"><div class="lec-l">' + caraHtml(p, 'g') + '<div class="lec-d"><span class="lec-s">' + (sale ? 'SALE' : 'ENTRA') + '</span><b>' + h(p.n) + '</b><span>' + marcaEst(p.es) + h(p.es) + '</span><span class="muted">' + h(perVeh(p)) + '</span><span class="muted">' + fmtHora(f.hora) + ' · ' + h(porton()) + (f.movId ? '' : navigator.onLine ? '' : ' · sin señal') + '</span></div></div>' +
    '<div class="row nw"><button type="button" class="btn danger" data-a="per-noes">No es esta persona</button><button type="button" class="btn" data-a="per-sentido">En realidad ' + (sale ? 'ENTRA' : 'SALE') + '</button></div>' + (baulOn() && !tieneBaul(f.vehiculo || p.t) && !esDirPer(p) ? '<button type="button" class="linkbtn" data-a="per-auto">Hoy vino en auto o camioneta: foto del baúl</button>' : '') + '</div>'; };
let FP = null; // última ficha en pantalla
function fichaCambia(f) { if (FP !== f) return; const e = $('.lec-f[data-pid="' + f.pid + '"]'); if (e) { e.outerHTML = fichaPaso(f); cargarFotos(); } }
function ponerFicha(html) { const e = $('#lec-ficha'); if (e) { e.innerHTML = html; cargarFotos(e); } }
ACC['per-noes'] = async () => {
  const f = FP; if (!f) return; if (!(await confirmar('¿Quien muestra el QR no es ' + f.p.n + '? Se borra este paso y se avisa a la administración. No abra el portón: regístrelo como a cualquier visita.', 'No es: borrar el paso', 'Sí es'))) return;
  if (FP === f) FP = null; if (!f.movId && cola.some(x => x.id === f.pid)) { await quitarDeCola(f.pid); alCambiarDatos(); } else { try { aplicarEstado(await pedir({ accion: 'persona_no_es', id: f.movId || f.pid })); } catch (e) { toast(e.message); } }
  toast('Paso borrado'); if ((vistaActual() || {}).nombre === 'escaner') { LEC.visto = {}; ponerFicha(lecEspera()); } else raiz('porton');
};
ACC['per-sentido'] = async el => {
  const f = FP; if (!f) return; const nuevo = f.sentido === 'salida' ? 'entrada' : 'salida'; el.disabled = true;
  if (!f.movId && cola.some(x => x.id === f.pid)) { await quitarDeCola(f.pid); delete alEnviar[f.pid]; FP = await perPasar(f.p, nuevo, f.via, f.extra); const e = $('.lec-f'); if (e) e.outerHTML = fichaPaso(FP); cargarFotos(); return; }
  try { const r = await pedir({ accion: 'periodico_corregir', id: f.movId || f.pid, sentido: nuevo, porton: porton() }, { confirmado: true }); aplicarEstado(r); f.sentido = r.sentido; f.movId = r.mov_id; fichaCambia(f); } catch (e) { toast(e.message); el.disabled = false; }
};
ACC['per-auto'] = () => { const f = FP; if (!f) return; if (!f.movId) { toast('Espere un momento: el paso todavía se está enviando'); return; } lecParar(); ir('perbaul', { id: f.p.i, sentido: f.sentido, via: f.via, mov: f.movId }); };
VISTAS.perpaso = { html: a => { FP = a.f; return '<div class="stack"><div id="lec-ficha">' + fichaPaso(a.f) + '</div><button type="button" class="btn primary big" data-a="' + (a.lector ? 'per-seguir' : 'ok-listo') + '">' + (a.lector ? 'Leer el siguiente' : 'Listo') + '</button></div>'; }, limpiar: () => { FP = null; } };
ACC['per-seguir'] = () => { raiz('porton'); ir('escaner'); };

/* Auto o camioneta: como con los demás periódicos, la foto del baúl abierto en cada paso. */
VISTAS.perbaul = {
  html: a => { const p = PER[a.id] || {}; if (!PE || PE.de !== a) PE = { de: a, sid: nuevoId('p'), fx: {}, vehiculo: tieneBaul(p.t) ? p.t : 'auto', tocado: false };
    const ops = [['auto', 'Auto'], ['camioneta', 'Camioneta']].concat(a.mov || tieneBaul(p.t) ? [['moto', 'Moto'], ['otro', 'Otro']] : []);
    return '<div class="stack"><h2>' + (a.sentido === 'salida' ? 'SALE' : 'ENTRA') + ' · ' + h(porton()) + '</h2><div class="card lec-l">' + caraHtml(p) + '<div class="lec-d"><b>' + h(p.n) + '</b><span>' + marcaEst(p.es) + h(p.es) + '</span><span class="muted">' + h(perVeh(p)) + '</span></div></div>' +
      '<div class="stack tight"><span class="lbl">¿En qué viene hoy?</span><div class="chips">' + ops.map(t => '<button type="button" class="chip' + (PE.vehiculo === t[0] ? ' on' : '') + '" aria-pressed="' + (PE.vehiculo === t[0]) + '" data-a="pe-veh" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div>' + (tieneBaul(PE.vehiculo) ? slotHtml('baul', 'pe') : '') +
      '<div id="pe-faltan" role="alert"></div><button type="button" class="btn primary big" data-a="per-baul-ok">' + (a.mov ? 'Guardar' : 'Registrar ' + (a.sentido === 'salida' ? 'la salida' : 'la entrada') + ' y abrir') + '</button></div>'; },
  sucio: () => !!(PE && PE.tocado), limpiar: () => { PE = null; }
};
ACC['per-baul-ok'] = async el => {
  const x = PE, a = x && x.de; if (!x) return; const p = PER[a.id], con = tieneBaul(x.vehiculo); if (con && !x.fx.baul) { $('#pe-faltan').innerHTML = '<div class="card bad"><b>Falta:</b> la foto del baúl abierto.</div>'; return; }
  const dud = con ? dudosas([['baúl', x.fx.baul]]) : []; if (!(await confirmarDudosas(dud))) return; el.disabled = true;
  const extra = { vehiculo: x.vehiculo }, f = con && x.fx.baul; if (f) { if (f.id) extra.foto_baul = f.id; else extra.fotos = { baul: f.data }; } if (dud.length) extra.ia_revision = 'Paso registrado igual con fotos dudosas · ' + dudTxt(dud);
  if (a.mov) { try { aplicarEstado(await pedir(Object.assign({ accion: 'persona_vehiculo', id: a.mov, sentido: a.sentido }, extra), { timeout: 60000 })); PE = null; toast('Guardado'); ACC['per-seguir'](); } catch (e) { toast(e.message); el.disabled = false; } return; }
  PE = null; const fi = await perPasar(p, a.sentido, a.via, extra); fi.vehiculo = x.vehiculo; pitido(true); reemplazar('perpaso', { f: fi, lector: a.via === 'qr' });
};

/* ---------- lector: queda abierto y lee uno tras otro ---------- */
const LEC = { modo: 'auto', visto: {}, stream: null, t: null, det: null, nativo: null, ocupado: false, luz: false, ac: null };
const LEC_MODOS = [['auto', 'Automático'], ['entrada', 'Todos ENTRAN'], ['salida', 'Todos SALEN']];
const lecEspera = () => '<div class="lec-f vacia"><b>Acerque el teléfono al código QR</b><span class="muted">Lee solo, uno tras otro. Mire que la cara coincida con la foto.</span></div>';
function pitido(ok) { try { if (navigator.vibrate) navigator.vibrate(ok ? 80 : [200, 90, 200]); const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const a = LEC.ac = LEC.ac || new C(); (ok ? [[1040, 0, .13]] : [[300, 0, .2], [240, .24, .3]]).forEach(n => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = n[0]; o.type = ok ? 'sine' : 'square'; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(ok ? .2 : .1, a.currentTime + n[1]); o.start(a.currentTime + n[1]); o.stop(a.currentTime + n[1] + n[2]); }); } catch (e) {} }
/* El lector en JavaScript se baja aparte (pesa) y queda guardado para usarlo sin señal. Donde el navegador trae el suyo, se usa ese. */
let jsqrP = null; const cargarJsQR = () => jsqrP || (jsqrP = new Promise((ok, mal) => { if (window.jsQR) return ok(window.jsQR); const s = document.createElement('script'); s.src = 'lector-qr.js'; s.onload = () => window.jsQR ? ok(window.jsQR) : mal(new Error('sin lector')); s.onerror = () => { jsqrP = null; s.remove(); mal(new Error('No se pudo cargar el lector: hace falta señal la primera vez')); }; document.head.appendChild(s); }));
async function lectorNativo() { if (LEC.nativo !== null) return LEC.nativo; LEC.nativo = false; try { if (!window.ReactNativeWebView && 'BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).indexOf('qr_code') >= 0) LEC.nativo = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { LEC.nativo = false; } return LEC.nativo; }
ACC['leer-qr'] = async () => { if (!exigirPorton()) return; if (!(await conIdentidad('Abrir el lector de credenciales'))) return; pitido.prep = LEC.ac = LEC.ac || (window.AudioContext || window.webkitAudioContext ? new (window.AudioContext || window.webkitAudioContext)() : null); ir('escaner'); };
VISTAS.escaner = {
  html: () => '<div class="stack tight"><div class="lector"><video playsinline autoplay muted></video><div class="lec-marco" aria-hidden="true"></div><div class="lec-est" role="status"><span class="spin"></span> Abriendo la cámara…</div><button type="button" class="cam-b lec-luz hidden" data-a="lec-luz">Luz</button></div>' +
    '<div class="seg" role="group" aria-label="Entran o salen">' + LEC_MODOS.map(m => '<button type="button" class="' + (LEC.modo === m[0] ? 'on' : '') + '" aria-pressed="' + (LEC.modo === m[0]) + '" data-a="lec-modo" data-v="' + m[0] + '">' + m[1] + '</button>').join('') + '</div><div id="lec-ficha">' + (FP ? fichaPaso(FP) : lecEspera()) + '</div>' +
    '<button type="button" class="btn" data-a="per-buscar">No tiene el QR: buscar por el nombre</button></div>',
  listo: () => { lecAbrir(); }, limpiar: () => { lecParar(); FP = null; }
};
ACC['lec-modo'] = el => { LEC.modo = el.dataset.v; $$('.seg button').forEach(b => { const on = b.dataset.v === LEC.modo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); };
ACC['lec-luz'] = async el => { LEC.luz = !LEC.luz; try { await LEC.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: LEC.luz }] }); el.classList.toggle('on', LEC.luz); } catch (e) {} };
function lecParar() { clearTimeout(LEC.t); LEC.t = null; try { if (LEC.stream) LEC.stream.getTracks().forEach(t => t.stop()); } catch (e) {} LEC.stream = null; LEC.luz = false; }
async function lecAbrir() {
  lecParar(); const est = $('.lec-est'); const falla = t => { if (est) { est.classList.remove('hidden'); est.innerHTML = '<p>' + h(t) + '</p><button type="button" class="btn" data-a="lec-otra">Probar de nuevo</button>'; } };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return falla('Este teléfono no deja abrir la cámara dentro del app. Busque a la persona por el nombre.');
  const nat = await lectorNativo(); if (!nat) { try { await cargarJsQR(); } catch (e) { return falla(e.message); } }
  let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); } catch (e) { return falla('No se pudo abrir la cámara (falta el permiso o está en uso).'); }
  const video = $('.lector video'); if (!video || (vistaActual() || {}).nombre !== 'escaner') { st.getTracks().forEach(t => t.stop()); return; } lecParar(); LEC.stream = st; video.srcObject = st; try { await video.play(); } catch (e) {} if (est) est.classList.add('hidden');
  try { const cap = st.getVideoTracks()[0].getCapabilities ? st.getVideoTracks()[0].getCapabilities() : {}; if (cap.torch) $('.lec-luz').classList.remove('hidden'); } catch (e) {} lecVuelta(video, nat);
}
ACC['lec-otra'] = () => lecAbrir();
const lecLienzo = document.createElement('canvas');
async function lecVuelta(video, nat) {
  if (!LEC.stream || (vistaActual() || {}).nombre !== 'escaner' || !document.body.contains(video)) return lecParar(); let t = '';
  if (!LEC.ocupado && !$('.modal') && video.readyState >= 2 && video.videoWidth) { try {
    if (nat) { const r = await nat.detect(video); if (r && r.length) t = r[0].rawValue; }
    else { const w = video.videoWidth, hh = video.videoHeight, l = Math.min(w, hh), k = Math.min(1, 520 / l), n = Math.round(l * k); lecLienzo.width = lecLienzo.height = n; const x = lecLienzo.getContext('2d', { willReadFrequently: true }); x.drawImage(video, (w - l) / 2, (hh - l) / 2, l, l, 0, 0, n, n); const r = window.jsQR(x.getImageData(0, 0, n, n).data, n, n, { inversionAttempts: 'dontInvert' }); if (r) t = r.data; }
  } catch (e) {} }
  if (t) { LEC.ocupado = true; try { await lecLeido(String(t).trim()); } catch (e) { toast(e.message); } finally { LEC.ocupado = false; } }
  if (LEC.stream) LEC.t = setTimeout(() => lecVuelta(video, nat), nat ? 90 : 130);
}
document.addEventListener('visibilitychange', () => { if ((vistaActual() || {}).nombre !== 'escaner') return; if (document.visibilityState === 'visible') lecAbrir(); else lecParar(); });
const HORAS_DUDA = 14;
async function lecLeido(t) {
  const v = LEC.visto[t], ya = Date.now(); LEC.visto[t] = ya; if (v && ya - v < 3500) return; // sigue delante de la cámara
  if (!/^YP:[A-Z0-9]{12}$/i.test(t)) { pitido(false); ponerFicha('<div class="lec-f mal"><b>Ese QR no es una credencial de la portería</b></div>'); FP = null; return; }
  const q = await huellaDe(t); let p = porHuella(q); if (!p && navigator.onLine) { ponerFicha('<div class="lec-f vacia"><span class="spin"></span> <b>Buscando la credencial…</b></div>'); await sincronizar(true, 15000); p = porHuella(q); }
  if (!p) { pitido(false); FP = null; ponerFicha('<div class="lec-f mal"><b>QR no reconocido</b><span>' + (navigator.onLine ? 'La credencial no existe o fue cambiada por otra. Regístrelo como a cualquier visita.' : 'Sin señal: si se registró hoy, este teléfono todavía no lo tiene. Regístrelo como a cualquier visita.') + '</span></div>'); return; }
  await perLeida(p, 'qr');
}
/** Con la persona encontrada (por el QR o por el nombre), decide qué mostrar. */
async function perLeida(p, via) {
  const ab = perAbierto(p), cab = '<div class="lec-l">' + caraHtml(p, 'g') + '<div class="lec-d"><b>' + h(p.n) + '</b><span>' + marcaEst(p.es) + h(p.es) + '</span><span class="muted">' + h(perVeh(p)) + '</span></div></div>', id = ' data-id="' + h(p.i) + '" data-via="' + via + '"';
  if (!perVale(p)) {
    pitido(false); FP = null; const pend = p.e === 'pendiente';
    ponerFicha('<div class="lec-f ' + (pend ? 'ojo' : 'mal') + '" role="alert"><b class="lec-t">' + (pend ? 'TODAVÍA NO ESTÁ AUTORIZADA' : p.e === 'activo' ? 'CREDENCIAL VENCIDA' : p.e === 'rechazado' ? 'NO FUE AUTORIZADA' : 'CREDENCIAL DADA DE BAJA') + '</b>' + cab + (pend ? '<span>La administración de ' + h(p.es) + ' tiene que aprobarla. Mientras tanto se registra como visita, con sus datos ya cargados.</span>' : p.mo ? '<span>' + h(p.mo) + '</span>' : '') +
      (ab ? '<button type="button" class="btn primary" data-a="per-salida-comun" data-id="' + h(ab.id) + '">Está adentro: registrar la salida</button>' : pend ? '<button type="button" class="btn primary" data-a="per-como-visita"' + id + '>Registrar la entrada con sus datos</button>' : '') + '</div>'); return;
  }
  const rec = PASOS_REC[p.i]; if (rec && Date.now() - rec.t < 90000 && cola.concat(D.vivo).some(x => x.id === rec.pid || x.id === rec.movId)) { ponerFicha('<div class="lec-f vacia">' + cab + '<b>Ya se registró recién su ' + (rec.sentido === 'salida' ? 'salida' : 'entrada') + '</b><button type="button" class="btn" data-a="per-ir"' + id + ' data-s="' + (rec.sentido === 'salida' ? 'entrada' : 'salida') + '">Registrar igual que ' + (rec.sentido === 'salida' ? 'entra' : 'sale') + '</button></div>'); return; }
  let s = via === 'qr' && LEC.modo !== 'auto' ? LEC.modo : ab ? 'salida' : 'entrada';
  // Figura adentro hace muchas horas: puede ser que ayer faltó registrar la salida. Se pregunta en vez de adivinar.
  if ((via !== 'qr' || LEC.modo === 'auto') && ab && ahora() - ab.entrada_ms > HORAS_DUDA * 3600000) { pitido(false); FP = null; ponerFicha('<div class="lec-f ojo">' + cab + '<b>Figura adentro desde ' + fmtFechaHora(ab.entrada_ms) + '. ¿Entra o sale?</b><div class="row nw"><button type="button" class="btn primary big" data-a="per-ir"' + id + ' data-s="entrada">ENTRA</button><button type="button" class="btn primary big" data-a="per-ir"' + id + ' data-s="salida">SALE</button></div></div>'); return; }
  await perIr(p, s, via);
}
const PASOS_REC = {};
async function perIr(p, s, via) {
  if (perPideBaul(p)) { pitido(true); lecParar(); (vistaActual().nombre === 'perbuscar' ? reemplazar : ir)('perbaul', { id: p.i, sentido: s, via: via }); return; }
  const f = await perPasar(p, s, via); PASOS_REC[p.i] = { t: Date.now(), pid: f.pid, get movId() { return f.movId; }, sentido: s }; pitido(true); FP = f; if (vistaActual().nombre === 'escaner') ponerFicha(fichaPaso(f)); else reemplazar('perpaso', { f: f, lector: false });
}
ACC['per-ir'] = async el => { const p = PER[el.dataset.id]; if (!p) return; el.disabled = true; delete PASOS_REC[p.i]; await perIr(p, el.dataset.s, el.dataset.via || 'qr'); };
ACC['per-salida-comun'] = el => { lecParar(); ir('salida', { id: el.dataset.id }); };
/* Sin autorizar: la entrada de siempre, con todo lo que cargó en su registro. Falta solo la foto de hoy. */
ACC['per-como-visita'] = el => { const p = PER[el.dataset.id]; if (!p) return; lecParar(); ir('entrada', { chapa: p.ch || '', sinChapa: !p.ch, tipo: p.t, hist: null, ant: { tipo: p.t, descripcion: p.d, destino: p.es, motivo: 'Trabajo', motivo_detalle: p.cg || '', conductor_nombre: p.n, conductor_ci: p.c, otras_personas: 0, carga: 'no', foto_ci: p.fc, foto_mini: p.fm, foto_vehiculo: p.fv, entrada_ms: 0 } }); };

/* Sin el QR a mano (sin batería, se lo olvidó): se busca por el nombre o la cédula y se confirma mirando la foto. */
const PB = { q: '' };
const perFila = p => '<button type="button" class="per-fila" data-a="per-elegir" data-id="' + h(p.i) + '">' + caraHtml(p) + '<span class="gr"><b>' + h(p.n) + '</b><span>' + marcaEst(p.es) + h([p.es, perVeh(p)].join(' · ')) + '</span></span></button>';
const sinTilde = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const perCoincide = (p, q) => !q || sinTilde(p.n + ' ' + p.c + ' ' + (p.ch || '') + ' ' + (p.d || '') + ' ' + (p.cg || '')).indexOf(sinTilde(q)) >= 0;
const perLista = () => { const q = PB.q.trim(); if (q.length < 2) return '<p class="hint">Escriba al menos dos letras del nombre o los números de la cédula.</p>'; const l = personas().filter(p => perVale(p) && perCoincide(p, q)).sort((a, b) => a.n.localeCompare(b.n)).slice(0, 25); return l.length ? l.map(perFila).join('') : '<div class="card">Nadie autorizado coincide. Regístrelo como a cualquier visita.</div>'; };
VISTAS.perbuscar = { html: () => '<div class="stack"><h2>Buscar a un funcionario · ' + h(porton()) + '</h2><input type="search" data-i="pb-q" placeholder="Nombre o cédula" aria-label="Nombre o cédula" value="' + h(PB.q) + '"><div id="pb-lista" class="stack tight">' + perLista() + '</div></div>', listo: () => { const i = $('[data-i="pb-q"]'); if (i) i.focus(); } };
INP['pb-q'] = el => { PB.q = el.value; $('#pb-lista').innerHTML = perLista(); cargarFotos(); };
ACC['per-buscar'] = () => { lecParar(); PB.q = ''; ir('perbuscar'); };
function perConfirmar(p) { const ab = perAbierto(p), id = ' data-id="' + h(p.i) + '" data-via="nombre"'; modal('<div class="stack"><div class="lec-l">' + caraHtml(p, 'g') + '<div class="lec-d"><b>' + h(p.n) + '</b><span>CI ' + h(p.c) + '</span><span>' + marcaEst(p.es) + h(p.es) + '</span><span class="muted">' + h(perVeh(p)) + '</span></div></div><p><b>¿Es esta persona?</b> ' + (ab ? 'Figura adentro desde ' + fmtFechaHora(ab.entrada_ms) + '.' : 'No figura adentro.') + '</p><div class="row nw"><button type="button" class="btn big' + (ab ? '' : ' primary') + '" data-a="per-nombre"' + id + ' data-s="entrada">ENTRA</button><button type="button" class="btn big' + (ab ? ' primary' : '') + '" data-a="per-nombre"' + id + ' data-s="salida">SALE</button></div><button type="button" class="btn" data-a="cerrar-modal">No es esta persona</button></div>'); cargarFotos(); }
ACC['per-elegir'] = el => { const p = PER[el.dataset.id]; if (p && exigirPorton()) perConfirmar(p); };
ACC['per-nombre'] = async el => { const p = PER[el.dataset.id]; if (!p) return; cerrarModal(); if (!(await conIdentidad('Registrar el paso del periódico'))) return; if (['perbuscar', 'escaner'].indexOf(vistaActual().nombre) < 0) ir('perbuscar'); await perIr(p, el.dataset.s, 'nombre'); };

/* ================= periódicos: gestión (administrador y visualizador de cada estancia) ================= */
const esGestor = () => esAdmin() || rol() === 'visor'; const PG = { f: 'pendiente', est: '', q: '' };
const misEstancias = () => { const l = (ses && ses.usuario && ses.usuario.estancias) || []; return esAdmin() || l.indexOf('*') >= 0 ? D.config.estancias : D.config.estancias.filter(e => l.indexOf(e) >= 0); };
const PG_F = [['pendiente', 'Por autorizar'], ['activo', 'Autorizados'], ['baja', 'De baja']]; const pgEn = (p, f) => f === 'baja' ? p.e === 'baja' || p.e === 'rechazado' : p.e === f;
const perPendientes = () => esGestor() ? personas().filter(p => p.e === 'pendiente').length : 0; const fechaTxt = s => fmtFecha(String(s || '').slice(0, 10));
const PER_EST = { pendiente: ['warn', 'Por autorizar'], activo: ['ok', 'Autorizada'], baja: ['bad', 'De baja'], rechazado: ['bad', 'No autorizada'] }; const perTag = p => { const t = p.e === 'activo' && perVencida(p) ? ['bad', 'Vencida'] : PER_EST[p.e]; return '<span class="tag ' + t[0] + '">' + t[1] + '</span>'; };
function pgLista() {
  const l = personas().filter(p => pgEn(p, PG.f) && (!PG.est || p.es === PG.est) && perCoincide(p, PG.q.trim())).sort((a, b) => PG.f === 'pendiente' ? String(a.cr).localeCompare(String(b.cr)) : a.n.localeCompare(b.n));
  if (!l.length) return '<div class="card muted">' + (PG.q ? 'Nadie coincide con esa búsqueda.' : PG.f === 'pendiente' ? 'No hay nadie esperando autorización.' : PG.f === 'activo' ? 'Todavía no hay nadie autorizado. Mande el enlace para que se registren.' : 'No hay credenciales dadas de baja.') + '</div>';
  if (PG.f === 'pendiente') return l.slice(0, 40).map(p => '<div class="card stack tight"><div class="lec-l tap" data-a="per-abrir" data-id="' + h(p.i) + '" role="button" tabindex="0">' + caraHtml(p) + '<div class="lec-d"><b>' + h(p.n) + '</b><span>' + marcaEst(p.es) + h([p.es, p.cg].filter(Boolean).join(' · ')) + '</span><span class="muted">CI ' + h(p.c) + ' · ' + h(perVeh(p)) + '</span></div></div>' + (p.av ? '<div class="aviso">' + h(p.av) + '</div>' : '') + '<div class="row nw"><button type="button" class="btn" data-a="per-abrir" data-id="' + h(p.i) + '">Ver las fotos</button><button type="button" class="btn primary" data-a="per-op" data-op="autorizar" data-id="' + h(p.i) + '">Autorizar</button></div></div>').join('') + (l.length > 40 ? '<p class="hint">Y ' + (l.length - 40) + ' más: aparecen a medida que autoriza.</p>' : '');
  return '<div class="card lista">' + l.slice(0, 300).map(p => '<div class="item" role="button" tabindex="0" data-a="per-abrir" data-id="' + h(p.i) + '">' + caraHtml(p, 'ch') + '<div class="gr"><b>' + h(p.n) + '</b><span>' + h([p.es, perVeh(p)].join(' · ')) + '</span></div>' + (p.av && p.e === 'activo' ? '<span class="tag warn">Revisar</span>' : '') + (PG.f === 'activo' && !perVencida(p) ? '' : perTag(p)) + '<span class="fl" aria-hidden="true">›</span></div>').join('') + '</div>';
}
const pgFiltros = () => '<div class="seg" role="group" aria-label="Estado">' + PG_F.map(f => '<button type="button" class="' + (PG.f === f[0] ? 'on' : '') + '" aria-pressed="' + (PG.f === f[0]) + '" data-a="pg-f" data-v="' + f[0] + '">' + f[1] + '<b>' + personas().filter(p => pgEn(p, f[0]) && (!PG.est || p.es === PG.est)).length + '</b></button>').join('') + '</div>' +
  (misEstancias().length > 1 ? '<div class="chips"><button type="button" class="chip sm' + (PG.est ? '' : ' on') + '" data-a="pg-est" data-v="">Todas</button>' + misEstancias().map(e => '<button type="button" class="chip sm' + (PG.est === e ? ' on' : '') + '" data-a="pg-est" data-v="' + h(e) + '">' + marcaEst(e) + h(e) + '</button>').join('') + '</div>' : '');
VISTAS.periodicos = {
  html: () => '<div class="stack"><h2>Periódicos</h2><button type="button" class="btn primary stackb" data-a="reg-enlace">Mandar el enlace para registrarse<span class="sub">cada funcionario carga sus datos y saca su credencial</span></button><div id="pg-filtros" class="stack tight">' + pgFiltros() + '</div><input type="search" data-i="pg-q" placeholder="Buscar por nombre, cédula o chapa" aria-label="Buscar" value="' + h(PG.q) + '"><div id="pg-lista" class="stack tight">' + pgLista() + '</div>' + (esAdmin() ? '<div class="card lista">' + item('ir-chapas', 'Periódicos por chapa', 'Directores, flota y chapas en observación') + '</div>' : '') + '</div>',
  alCambiar: () => { const a = $('#pg-filtros'), b = $('#pg-lista'); if (a) a.innerHTML = pgFiltros(); if (b) b.innerHTML = pgLista(); }
};
ACC['pg-f'] = el => { PG.f = el.dataset.v; VISTAS.periodicos.alCambiar(); cargarFotos(); }; ACC['pg-est'] = el => { PG.est = el.dataset.v; VISTAS.periodicos.alCambiar(); cargarFotos(); }; INP['pg-q'] = el => { PG.q = el.value; $('#pg-lista').innerHTML = pgLista(); cargarFotos(); };
ACC['per-abrir'] = el => ir('persona', { id: el.dataset.id });
const fotoPer = (id, t, alto) => id ? '<figure><div class="ph ' + (alto || '') + '" data-foto="' + h(id) + '" data-a="ver-foto" role="button" tabindex="0" aria-label="Ampliar: ' + t + '"></div><figcaption>' + t + '</figcaption></figure>' : '';
VISTAS.persona = {
  html: a => { const p = PER[a.id]; if (!p || p.x) return '<div class="card">Esa persona ya no está en su lista.</div>'; const b = (op, t, c) => '<button type="button" class="btn ' + (c || '') + '" data-a="per-op" data-op="' + op + '" data-id="' + h(p.i) + '">' + t + '</button>', viva = p.e === 'activo' || p.e === 'pendiente';
    return '<div class="stack"><div class="per-tit"><h2>' + h(p.n) + '</h2>' + perTag(p) + '</div>' + (p.av ? '<div class="card warn"><div class="aviso">' + h(p.av) + '</div></div>' : '') + (p.e === 'pendiente' ? '<p>Compare la cara con la foto de la cédula antes de autorizar.</p>' : '') +
      '<div class="per-fotos">' + fotoPer(p.fr, 'Su foto') + fotoPer(p.fc, 'Cédula') + fotoPer(p.fv, 'Vehículo') + '</div>' +
      (p.e === 'pendiente' ? '<div class="row nw">' + b('rechazar', 'No autorizar', 'danger') + b('autorizar', 'Autorizar', 'primary') + '</div>' : '') +
      '<div class="card"><dl class="datos"><dt>Estancia</dt><dd>' + marcaEst(p.es) + h(p.es) + '</dd><dt>Trabaja en</dt><dd>' + h(p.cg || '—') + '</dd><dt>Cédula</dt><dd>' + h(p.c) + '</dd>' + (p.te ? '<dt>Teléfono</dt><dd>' + h(p.te) + '</dd>' : '') + '<dt>Viene en</dt><dd>' + h(perVeh(p)) + '</dd>' + (p.h ? '<dt>Vale hasta</dt><dd>' + fechaTxt(p.h) + '</dd>' : '') + '<dt>Se registró</dt><dd>' + fechaTxt(p.cr) + '</dd>' + (p.ap && p.e === 'activo' ? '<dt>Autorizó</dt><dd>' + h(p.ap) + ' · ' + fechaTxt(p.ae) + '</dd>' : '') + (p.e === 'baja' || p.e === 'rechazado' ? '<dt>Motivo</dt><dd>' + h(p.mo) + ' · ' + h(p.bp || '') + ' · ' + fechaTxt(p.be) + '</dd>' : '') + '</dl></div>' +
      (viva ? '<button type="button" class="btn' + (p.e === 'activo' ? ' primary' : '') + '" data-a="per-cred" data-id="' + h(p.i) + '">Ver y mandar la credencial</button>' : b('reactivar', 'Volver a activar', 'primary')) +
      '<button type="button" class="btn" data-a="per-editar" data-id="' + h(p.i) + '">Corregir los datos</button>' + (p.e === 'pendiente' ? '' : '<button type="button" class="btn" data-a="per-pasos" data-id="' + h(p.i) + '">Ver sus entradas y salidas</button>') + (viva ? b('qr_nuevo', 'Cambiar el QR (el anterior deja de valer)') : '') + (p.e === 'activo' ? b('baja', 'Dar de baja', 'danger') : '') + '</div>'; },
  alCambiar: a => { const p = PER[a.id]; const s = JSON.stringify(p); if (a.s !== s && !$('.modal')) { a.s = s; pintar(true); } }, listo: a => { a.s = JSON.stringify(PER[a.id]); }
};
ACC['per-pasos'] = el => { const p = PER[el.dataset.id]; if (!p) return; Object.assign(HF, { desde: diaMenos(29), hasta: fmtDia(ahora()), destino: '', alerta: '', porton: '', periodico: '', q: p.c, filas: null, error: '' }); raiz('historial'); };
async function perOp(op, id, extra) {
  const r = await pedir(Object.assign({ accion: 'persona', op: op, id: id }, extra || {})); aplicarEstado(r); return r;
}
ACC['per-op'] = async el => {
  const op = el.dataset.op, p = PER[el.dataset.id]; if (!p) return; const enFicha = (vistaActual() || {}).nombre === 'persona';
  const hacer = async extra => { await perOp(op, p.i, extra); toast({ autorizar: p.n + ' ya puede pasar con su QR', rechazar: 'No autorizada', baja: 'Dada de baja: su QR ya no sirve', reactivar: 'Activada de nuevo', qr_nuevo: 'QR cambiado: mándele la credencial nueva' }[op]); if (op === 'qr_nuevo') return ir('credencial', { id: p.i }); if ($('.modal')) cerrarModal(); if (enFicha && op === 'baja') pintar(true); if (enFicha && (op === 'autorizar' || op === 'rechazar')) { const s = personas().filter(x => x.e === 'pendiente').sort((a, b) => String(a.cr).localeCompare(String(b.cr)))[0]; if (s) reemplazar('persona', { id: s.i }); else volver(); } };
  if (op === 'baja' || op === 'rechazar') return pedirMotivo(op === 'baja' ? 'Dar de baja a ' + h(p.n) : 'No autorizar a ' + h(p.n), op === 'baja' ? 'Su QR deja de valer en los dos portones apenas se guarda.' : 'Su QR no va a servir para pasar.', op === 'baja' ? 'Dar de baja' : 'No autorizar', t => hacer({ motivo: t }));
  if (op === 'qr_nuevo' && !(await confirmar('¿Cambiar el QR de ' + p.n + '? El que tiene ahora deja de valer y hay que mandarle la credencial nueva. Úselo si se lo pasó a otra persona. Si solo la perdió, alcanza con mandarle la misma credencial.', 'Cambiar el QR'))) return;
  el.disabled = true; try { await hacer(); } catch (e) { toast(e.message, 6000); el.disabled = false; }
};
/* La misma credencial de siempre, dibujada de nuevo: para quien la perdió o cambió de teléfono. */
let CR = null;
VISTAS.credencial = {
  html: a => { const p = PER[a.id] || {}; return '<div class="stack"><h2>Credencial de ' + h(p.n) + '</h2>' + (p.e === 'pendiente' ? '<div class="card warn">Todavía no está autorizada: el QR no la deja pasar.</div>' : '') + '<div id="cr-caja" class="cr-caja"><span class="spin"></span> Generando…</div><button type="button" class="btn primary" data-a="cr-mandar" disabled>Mandar por WhatsApp u otro medio</button><button type="button" class="btn" data-a="cr-bajar" disabled>Guardar la imagen</button></div>'; },
  listo: async a => { CR = null; try { const r = await pedir({ accion: 'credencial', id: a.id }, { timeout: 40000 }); const foto = await fotoTraer(r.foto); const d = { codigo: r.codigo, nombre: r.nombre, estancia: r.estancia, cargo: r.cargo, fecha: r.fecha, cara: foto || '' }, c = await CRED.dibujar(d); if ((vistaActual() || {}).args !== a) return; CR = { c: c, d: d }; $('#cr-caja').innerHTML = '<img alt="Credencial de ' + h(r.nombre) + '" src="' + c.toDataURL('image/png') + '">'; $$('[data-a="cr-mandar"],[data-a="cr-bajar"]').forEach(b => { b.disabled = false; }); } catch (e) { const c = $('#cr-caja'); if (c) c.textContent = e.message; } }
};
ACC['per-cred'] = el => ir('credencial', { id: el.dataset.id }); ACC['cr-mandar'] = async () => { if (CR && (await CRED.guardar(CR.c, CR.d)) === 'descargada') toast('Imagen guardada: mándela desde sus fotos'); }; ACC['cr-bajar'] = async () => { if (CR && await CRED.guardar(CR.c, CR.d, true)) toast('Imagen guardada'); };
/* Corregir los datos. */
let PX = null;
VISTAS.perseditar = {
  html: a => { const p = PER[a.id] || {}; if (!PX || PX.de !== a) PX = { de: a, tocado: false, d: { nombre: p.n, ci: p.c, estancia: p.es, cargo: p.cg || '', telefono: p.te || '', tipo: p.t, chapa: p.ch || '', descripcion: p.d || '', hasta: p.h || '' } }; const d = PX.d, c = (k, t, x) => '<label class="f"><span>' + t + '</span><input type="text" data-i="px" data-k="' + k + '" value="' + h(d[k]) + '" autocomplete="off" ' + (x || '') + '></label>';
    return '<form class="stack" data-s="px-ok"><h2>Corregir los datos</h2>' + c('nombre', 'Nombre y apellido', 'maxlength="80" autocapitalize="words"') + c('ci', 'Número de cédula', 'maxlength="20" inputmode="numeric"') + '<div class="stack tight"><span class="lbl">Estancia</span><div class="chips">' + misEstancias().map(e => '<button type="button" class="chip' + (d.estancia === e ? ' on' : '') + '" data-a="px-set" data-k="estancia" data-v="' + h(e) + '">' + marcaEst(e) + h(e) + '</button>').join('') + '</div></div>' + c('cargo', 'En qué trabaja', 'maxlength="40"') + c('telefono', 'Teléfono', 'maxlength="20" inputmode="tel"') +
      '<div class="stack tight"><span class="lbl">Viene en</span><div class="chips">' + TIPOS.map(t => '<button type="button" class="chip sm' + (d.tipo === t[0] ? ' on' : '') + '" data-a="px-set" data-k="tipo" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div>' + c('chapa', 'Chapa (vacío si no tiene)', 'maxlength="10" autocapitalize="characters" spellcheck="false"') + c('descripcion', 'Cómo es el vehículo', 'maxlength="80"') +
      '<label class="f"><span>Vale hasta (vacío: sin plazo)</span><input type="date" data-i="px" data-k="hasta" min="' + fmtDia(ahora()) + '" value="' + h(d.hasta) + '"></label><p class="hint">El nombre, la estancia y el trabajo salen en la credencial: si los cambia, mándele la imagen de nuevo. El QR sigue siendo el mismo.</p><div id="px-err" role="alert"></div><button type="submit" class="btn primary big">Guardar</button></form>'; },
  sucio: () => !!(PX && PX.tocado), limpiar: () => { PX = null; }
};
ACC['per-editar'] = el => ir('perseditar', { id: el.dataset.id }); INP.px = el => { PX.d[el.dataset.k] = el.value; PX.tocado = true; }; ACC['px-set'] = el => { PX.d[el.dataset.k] = el.dataset.v; PX.tocado = true; pintar(true); };
ACC['px-ok'] = async f => { const x = PX, b = $('button[type=submit]', f); b.disabled = true; try { await perOp('editar', x.de.id, { datos: x.d }); PX = null; toast('Guardado'); volver(); } catch (e) { $('#px-err').innerHTML = '<div class="card bad"><div class="aviso">' + h(e.message) + '</div></div>'; b.disabled = false; } };

/* ---------- el enlace de autocadastro ---------- */
let RE = null; const regUrl = e => new URL('registro/', location.origin + location.pathname.replace(/[^/]*$/, '')).href + '#k=' + RE.clave + (e ? '&e=' + e : '');
const regTexto = () => 'Registro para pasar por los portones Arroyito y Azotey con un código QR' + (RE.est ? ' · ' + RE.est : '') + '.\n\nAbra este enlace en su teléfono, cargue sus datos y guarde su credencial:\n' + regUrl(RE.est);
VISTAS.enlace = {
  html: () => { const es = misEstancias(); if (!RE) return '<div class="card" id="re-carga"><span class="spin"></span> Preparando el enlace…</div>'; const abierto = RE.abierto;
    return '<div class="stack"><h2>Enlace para registrarse</h2>' + (abierto ? '' : '<div class="card bad"><b>El registro está cerrado.</b> El enlace no abre hasta que el administrador lo encienda.</div>') + (es.length > 1 ? '<div class="stack tight"><span class="lbl">¿Para qué estancia?</span><div class="chips">' + [''].concat(es).map(e => '<button type="button" class="chip' + (RE.est === e ? ' on' : '') + '" data-a="re-est" data-v="' + h(e) + '">' + (e ? marcaEst(e) + h(e) : 'La elige cada uno') + '</button>').join('') + '</div></div>' : '') +
      '<div class="card center stack tight"><img class="re-qr" alt="QR del enlace de registro" src="' + CRED.qrImagen(regUrl(RE.est), 640) + '"><span class="hint">Se puede imprimir y pegar en la administración o en el comedor: cada uno lo lee con la cámara de su teléfono.</span></div>' +
      '<button type="button" class="btn primary" data-a="re-mandar">Mandar el enlace</button><button type="button" class="btn" data-a="re-copiar">Copiar el mensaje</button><button type="button" class="btn" data-a="re-bajar">Guardar el QR para imprimir</button>' +
      (esAdmin() ? '<h3>Administrador</h3><button type="button" class="btn" data-a="re-abrir">' + (abierto ? 'Cerrar el registro' : 'Abrir el registro') + '</button><button type="button" class="btn danger" data-a="re-nuevo">Cambiar el enlace (el anterior deja de abrir)</button>' : '') + '</div>'; },
  listo: async () => { if (RE) return; try { const r = await pedir({ accion: 'registro_enlace' }); RE = { clave: r.clave, abierto: r.abierto, est: misEstancias().length === 1 ? misEstancias()[0] : '' }; if ((vistaActual() || {}).nombre === 'enlace') pintar(); } catch (e) { const c = $('#re-carga'); if (c) c.textContent = e.message; } }, limpiar: () => { RE = null; }
};
ACC['reg-enlace'] = () => { RE = null; ir('enlace'); }; ACC['re-est'] = el => { RE.est = el.dataset.v; pintar(true); };
ACC['re-copiar'] = async () => { try { await navigator.clipboard.writeText(regTexto()); toast('Mensaje copiado'); } catch (e) { modal('<div class="stack"><p>Copie el enlace:</p><div class="token" style="font-size:15px">' + h(regUrl(RE.est)) + '</div><button type="button" class="btn" data-a="cerrar-modal">Cerrar</button></div>'); } };
ACC['re-mandar'] = async () => { if (navigator.share) { try { await navigator.share({ text: regTexto() }); } catch (e) { if (!e || e.name !== 'AbortError') ACC['re-copiar'](); } } else ACC['re-copiar'](); };
ACC['re-bajar'] = async () => { const i = await fetch(CRED.qrImagen(regUrl(RE.est), 1200)).then(r => r.blob()), u = URL.createObjectURL(i), a = document.createElement('a'); a.href = u; a.download = 'qr_registro' + (RE.est ? '_' + RE.est.toLowerCase() : '') + '.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); };
ACC['re-abrir'] = async el => { el.disabled = true; try { aplicarEstado(await pedir({ accion: 'param_guardar', clave: 'registro_abierto', valor: RE.abierto ? 'no' : 'si' })); RE.abierto = !RE.abierto; pintar(true); } catch (e) { toast(e.message); el.disabled = false; } };
ACC['re-nuevo'] = async () => { if (!(await confirmar('¿Cambiar el enlace? El que ya mandó deja de abrir para quienes todavía no se registraron. Las credenciales ya hechas siguen valiendo.', 'Cambiar el enlace'))) return; try { const r = await pedir({ accion: 'registro_enlace', renovar: true }); RE.clave = r.clave; pintar(true); toast('Enlace nuevo listo'); } catch (e) { toast(e.message); } };

