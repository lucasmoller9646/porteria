/* ================= página de autocadastro =================
   Una pregunta por pantalla. Las fotos se mandan apenas se sacan, para que la IA avise en el momento si no sirven y para llenar el
   nombre y la cédula solos. Al final la credencial sale al instante; queda guardada en el teléfono por si se vuelve a abrir el enlace. */
(function () {
'use strict';
const APP_VERSION = '__VERSION__';
const $ = s => document.querySelector(s), h = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const APPS_SCRIPT = 'https://script.google.com/macros/s/AKfycbynAgG_6_eQvthP-liz9LHLjK7mielKkScDTq08_Gq8eRBDwEFR9Vki77PZqgO-7_A/exec'; let endpoint = 'https://qrzziubrtdvlblukdtff.supabase.co/functions/v1/porteria-puente';
const TIPOS = [['moto', 'Moto', '🏍️'], ['auto', 'Auto', '🚗'], ['camioneta', 'Camioneta', '🛻'], ['camion', 'Camión', '🚚'], ['bicicleta', 'Bicicleta', '🚲'], ['a_pie', 'A pie', '🚶'], ['maquinaria', 'Máquina agrícola', '🚜'], ['otro', 'Otro', '❔']];
const TXT = {}; TIPOS.forEach(t => TXT[t[0]] = t[1]); const conChapa = t => t !== 'a_pie' && t !== 'bicicleta';
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
const normChapa = s => String(s || '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 12), titulo = s => String(s || '').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const nuevoRid = () => 'r' + Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => ('0' + b.toString(16)).slice(-2)).join('');
const par = new URLSearchParams(location.hash.slice(1)), K = String(par.get('k') || '').toUpperCase();
let ESTANCIAS = ['Ypoti', 'Itavera', 'Guayevi'];
const nueva = () => ({ rid: nuevoRid(), estancia: ESTANCIAS.indexOf(par.get('e')) >= 0 ? par.get('e') : '', ci: '', nombre: '', cargo: '', telefono: '', tipo: '', chapa: '', sinChapa: false, descripcion: '', acepta: false, fotos: { ci: null, rostro: null, vehiculo: null } });
let R = nueva(), paso = 0, enviando = false;

async function api(cuerpo, ms) {
  const o = () => { const c = new AbortController(); setTimeout(() => c.abort(), ms || 60000); return { method: 'POST', body: JSON.stringify(Object.assign({ k: K, appv: 'reg ' + APP_VERSION }, cuerpo)), redirect: 'follow', signal: c.signal }; };
  let res; try { res = await fetch(endpoint, o()); if (res.status !== 200) throw new Error('HTTP ' + res.status); } catch (e) { if (/\/\/localhost/.test(endpoint)) throw e; res = await fetch(APPS_SCRIPT, o()); }
  return JSON.parse(await res.text());
}
function leerImagen(f, lado, q) { return new Promise((ok, mal) => { const u = URL.createObjectURL(f), i = new Image(); i.onload = () => { const s = Math.min(1, lado / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * s); c.height = Math.round(i.naturalHeight * s); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', q)); }; i.onerror = () => { URL.revokeObjectURL(u); mal(new Error('No se pudo leer la foto')); }; i.src = u; }); }

/* ---------- fotos ---------- */
const FOTO = { ci: { i: '🪪', t: 'Sacar la foto de la cédula', a: 'El frente de la cédula, entera y sin reflejos.', inp: '#f-atras', lado: 1500 }, rostro: { i: '🤳', t: 'Sacarme la foto', a: 'De frente, con buena luz, sin casco, sin gorra y sin lentes oscuros. Es la foto de su credencial.', inp: '#f-frente', lado: 1100 }, vehiculo: { i: '📷', t: 'Sacar la foto', a: 'Que se vea entero y, si tiene, la chapa.', inp: '#f-atras', lado: 1300 } };
function sacar(clase) { const inp = $(FOTO[clase].inp); inp.value = ''; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; let d; try { d = await leerImagen(f, FOTO[clase].lado, .82); } catch (e) { return aviso(e.message); } await ponerFoto(clase, d); }; inp.click(); }
async function ponerFoto(clase, data) {
  const ant = R.fotos[clase], x = R.fotos[clase] = { data: data, estado: 'leyendo', problema: '', fallas: ant ? ant.fallas : 0 }, r0 = R; if (clase === 'rostro') x.cara = await CRED.cuadrada(data, 520, .85); pintar();
  let r = null; try { r = await api({ accion: 'registro_foto', rid: R.rid, clase: clase, imagen: data }); } catch (e) {}
  if (R !== r0 || R.fotos[clase] !== x) return; x.estado = 'ok';
  if (r && r.ok) { x.subida = true; if (r.ia && r.foto_ok === false) { x.estado = 'mal'; x.problema = r.problema; x.fallas++; }
    if (clase === 'ci' && r.ia) { if (r.numero) R.ci = r.numero; if (r.nombre) R.nombre = titulo(r.nombre); x.leida = !!(r.numero && r.nombre); }
    if (clase === 'vehiculo' && r.ia) { if (r.chapa && conChapa(R.tipo) && !R.sinChapa && !R.chapa) R.chapa = r.chapa; if (r.descripcion && !R.descripcion) R.descripcion = r.descripcion; } }
  else if (r && r.error) { x.problema = r.error; x.estado = 'mal'; }
  pintar();
}
/* Con dos fotos que la IA rechaza se deja seguir igual: quien autoriza ve la foto y el aviso. */
const sirve = c => { const x = R.fotos[c]; return !!x && (x.estado === 'ok' || (x.estado === 'mal' && x.fallas >= 2)); };
function fotoHtml(clase) {
  const x = R.fotos[clase], o = FOTO[clase]; const img = x && (x.cara || x.data);
  return '<button type="button" class="toma' + (clase === 'rostro' ? ' cara' : '') + (x ? ' con' : '') + '" data-foto="' + clase + '"' + (img ? ' style="background-image:url(' + img + ')" aria-label="Repetir la foto"' : '') + '>' + (x ? '' : '<span class="i" aria-hidden="true">' + o.i + '</span>' + o.t) + '</button>' +
    (x ? (x.estado === 'leyendo' ? '<p class="nota" role="status"><span class="spin"></span> Revisando la foto…</p>' : x.estado === 'mal' ? '<p class="nota mal" role="alert"><b>La foto no sirve:</b> ' + h(x.problema) + '. ' + (x.fallas >= 2 ? 'Puede repetirla o seguir así.' : 'Sáquela de nuevo.') + '</p>' : '') + '<button type="button" class="btn" data-foto="' + clase + '">Repetir la foto</button>' : '<p class="min">' + o.a + '</p>');
}

/* ---------- pantallas ---------- */
const campo = (k, t, v, x) => '<label class="f"><span>' + t + '</span><input type="text" data-k="' + k + '" value="' + h(v) + '" autocomplete="off" ' + (x || '') + '></label>';
const marca = e => { const c = CRED.est(e); return '<span class="m"' + (c.marca ? ' style="background-image:url(' + c.marca + ')"' : '') + ' aria-hidden="true">' + (c.marca ? '' : c.letra) + '</span>'; };
const PASOS = [
  { html: () => '<h2>¿En qué estancia trabaja?</h2>' + ESTANCIAS.map(e => '<button type="button" class="est' + (R.estancia === e ? ' on' : '') + '" style="--c:' + CRED.est(e).color + '" data-est="' + h(e) + '" aria-pressed="' + (R.estancia === e) + '">' + marca(e) + h(e) + '</button>').join('') + '<p class="min">Son 5 pasos cortos. Tenga a mano su cédula y su vehículo.</p>', falta: () => R.estancia ? '' : 'Elija la estancia' },
  { html: () => '<h2>Su cédula</h2>' + fotoHtml('ci') + (R.fotos.ci && R.fotos.ci.estado !== 'leyendo' ? '<p class="nota ' + (R.fotos.ci.leida ? 'ok' : '') + '">' + (R.fotos.ci.leida ? '<b>Leímos estos datos.</b> Revise que estén bien.' : 'Escriba los datos de su cédula.') + '</p>' + campo('ci', 'Número de cédula', R.ci, 'inputmode="numeric" maxlength="20"') + campo('nombre', 'Nombre y apellido', R.nombre, 'autocapitalize="words" maxlength="80"') : ''),
    falta: () => !R.fotos.ci ? 'Falta la foto de la cédula' : !sirve('ci') ? 'Saque de nuevo la foto de la cédula' : R.ci.replace(/\W/g, '').length < 5 ? 'Escriba el número de cédula' : !/\S+\s+\S+/.test(R.nombre.trim()) ? 'Escriba su nombre y su apellido' : '' },
  { html: () => '<h2>Su foto</h2>' + fotoHtml('rostro') + (R.fotos.rostro ? '<p class="min" style="text-align:center">Así va a salir en su credencial.</p>' : ''), falta: () => !R.fotos.rostro ? 'Falta su foto' : !sirve('rostro') ? 'Saque de nuevo su foto' : '' },
  { html: () => '<h2>¿En qué viene?</h2><div class="g2">' + TIPOS.map(t => '<button type="button" class="op' + (R.tipo === t[0] ? ' on' : '') + '" data-tipo="' + t[0] + '" aria-pressed="' + (R.tipo === t[0]) + '"><span class="i" aria-hidden="true">' + t[2] + '</span>' + t[1] + '</button>').join('') + '</div>' +
      (R.tipo && R.tipo !== 'a_pie' ? '<p class="lbl">Foto de su ' + h((TXT[R.tipo] === 'Otro' ? 'vehículo' : TXT[R.tipo]).toLowerCase()) + '</p>' + fotoHtml('vehiculo') + (conChapa(R.tipo) ? (R.sinChapa ? '' : '<label class="f"><span>Número de chapa</span><input type="text" class="chapa" data-k="chapa" value="' + h(R.chapa) + '" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="10" placeholder="AAAA 123"></label>') + '<label class="chk"><input type="checkbox" id="sin-chapa"' + (R.sinChapa ? ' checked' : '') + '><span>No tiene chapa</span></label>' : '') + campo('descripcion', 'Cómo es (marca y color)', R.descripcion, 'maxlength="80" placeholder="Honda negra"') : ''),
    falta: () => !R.tipo ? 'Elija en qué viene' : R.tipo === 'a_pie' ? '' : !R.fotos.vehiculo ? 'Falta la foto' : !sirve('vehiculo') ? 'Saque de nuevo la foto' : conChapa(R.tipo) && !R.sinChapa && normChapa(R.chapa).length < 5 ? 'Escriba la chapa, o marque que no tiene' : '' },
  { html: () => '<h2>Revise y termine</h2><div class="nota"><dl><dt>Estancia</dt><dd>' + h(R.estancia) + '</dd><dt>Nombre</dt><dd>' + h(R.nombre) + '</dd><dt>Cédula</dt><dd>' + h(R.ci) + '</dd><dt>Viene en</dt><dd>' + h(TXT[R.tipo]) + (R.descripcion ? ' · ' + h(R.descripcion) : '') + '</dd>' + (conChapa(R.tipo) ? '<dt>Chapa</dt><dd>' + (R.sinChapa ? 'No tiene' : h(normChapa(R.chapa))) + '</dd>' : '') + '</dl></div>' + campo('cargo', 'En qué trabaja', R.cargo, 'maxlength="40" autocapitalize="sentences" placeholder="Tractorista, peón, cocina…"') + '<label class="f"><span>Teléfono (opcional)</span><input type="tel" data-k="telefono" value="' + h(R.telefono) + '" autocomplete="tel" maxlength="20" placeholder="09…"></label>' +
      '<label class="chk"><input type="checkbox" id="acepta"' + (R.acepta ? ' checked' : '') + '><span>Acepto que la estancia guarde mi cédula, mi foto y los datos de mi vehículo para controlar quién entra y sale por los portones.</span></label><div id="err" role="alert"></div>', boton: 'Sacar mi credencial', falta: () => !R.cargo.trim() ? 'Escriba en qué trabaja' : !R.acepta ? 'Marque que acepta para poder terminar' : '' }
];
function aviso(t) { let n = $('#aviso'); if (!n) { n = document.createElement('p'); n.id = 'aviso'; n.className = 'nota mal'; n.setAttribute('role', 'alert'); $('#v').appendChild(n); } n.textContent = t; n.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
function pintar(arriba) {
  const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : ''; document.documentElement.style.setProperty('--est', R.estancia ? CRED.est(R.estancia).color : '#04522B'); $('#v').innerHTML = PASOS[paso].html(); $('#volver').classList.toggle('oculto', paso === 0); $('#avance').innerHTML = PASOS.map((p, i) => '<i class="' + (i <= paso ? 'on' : '') + '"></i>').join('');
  $('#pie').classList.toggle('oculto', paso === 0 && !R.estancia); $('#sig').textContent = PASOS[paso].boton || 'Continuar'; $('#sig').disabled = enviando; if (foco) { const e = $('[data-k="' + foco + '"]'); if (e) { e.focus(); try { e.setSelectionRange(e.value.length, e.value.length); } catch (x) {} } } if (arriba) window.scrollTo(0, 0);
}
function irPaso(n) { paso = n; try { history.pushState({ p: n }, ''); } catch (e) {} pintar(true); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-foto],[data-est],[data-tipo]'); if (!b) return;
  if (b.dataset.foto) sacar(b.dataset.foto); else if (b.dataset.est) { R.estancia = b.dataset.est; irPaso(1); }
  else { if (R.tipo !== b.dataset.tipo) { R.tipo = b.dataset.tipo; R.fotos.vehiculo = null; R.descripcion = ''; if (!conChapa(R.tipo)) { R.chapa = ''; R.sinChapa = false; } } pintar(); }
});
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.k; if (k) R[k] = e.target.value; const a = $('#aviso'); if (a) a.remove(); });
document.addEventListener('change', e => { if (e.target.id === 'sin-chapa') { R.sinChapa = e.target.checked; if (R.sinChapa) R.chapa = ''; pintar(); } if (e.target.id === 'acepta') R.acepta = e.target.checked; });
window.addEventListener('popstate', e => { if (listo) return; const p = e.state && typeof e.state.p === 'number' ? e.state.p : 0; paso = p; pintar(true); });
$('#volver').onclick = () => { if (paso > 0) history.back(); };
$('#sig').onclick = async () => {
  const x = ['ci', 'rostro', 'vehiculo'].map(c => R.fotos[c]).filter(Boolean).some(f => f.estado === 'leyendo'); const f = PASOS[paso].falta(); if (x && f) return aviso('Un momento: se está revisando la foto'); if (f) return aviso(f);
  if (paso < PASOS.length - 1) return irPaso(paso + 1); await enviar();
};
async function enviar() {
  if (enviando) return; enviando = true; $('#sig').disabled = true; $('#sig').innerHTML = '<span class="spin"></span> Generando su credencial…';
  const datos = { estancia: R.estancia, nombre: R.nombre.trim(), ci: R.ci, cargo: R.cargo.trim(), telefono: R.telefono, tipo: R.tipo, chapa: conChapa(R.tipo) && !R.sinChapa ? normChapa(R.chapa) : '', descripcion: R.tipo === 'a_pie' ? '' : R.descripcion.trim(), acepta: R.acepta };
  try {
    const mini = await CRED.cuadrada(R.fotos.rostro.data, 200, .7), base = { accion: 'registro_enviar', rid: R.rid, datos: datos, mini: mini }; let r = await api(base, 90000);
    if (r && !r.ok && r.faltan) { const fotos = {}; r.faltan.forEach(c => { if (R.fotos[c]) fotos[c] = R.fotos[c].data; }); r = await api(Object.assign({ fotos: fotos }, base), 120000); }
    if (!r || !r.ok) throw new Error((r && r.error) || 'el servidor no respondió');
    const cred = { codigo: r.codigo, nombre: r.nombre, estancia: r.estancia, cargo: r.cargo, fecha: r.fecha, cara: R.fotos.rostro.cara }; ls.set('por.credencial', cred); enviando = false; mostrar(cred, r.estado, true);
  } catch (e) { enviando = false; $('#sig').disabled = false; $('#sig').textContent = 'Sacar mi credencial'; $('#err').innerHTML = '<p class="nota mal"><b>No se pudo terminar:</b> ' + h(/abort|fetch|network|HTTP/i.test(e.message) ? 'no hay buena señal. Sus datos siguen acá: toque otra vez el botón cuando tenga señal.' : e.message) + '</p>'; $('#err').scrollIntoView({ block: 'center' }); }
}

/* ---------- la credencial ---------- */
let listo = false; const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // en el iPhone una descarga va a Archivos; con el menú de compartir va a Fotos
const ESTADO = {
  pendiente: ['ojo', c => '<b>Falta que la autoricen.</b> La administración de ' + h(c.estancia) + ' tiene que aprobarla. Hasta entonces, en el portón pase como siempre.'],
  activo: ['ok', () => '<b>Autorizada.</b> Muestre el QR en el portón, al entrar y al salir.'], baja: ['mal', () => '<b>Esta credencial fue dada de baja.</b> Consulte en la administración.'], rechazado: ['mal', () => '<b>No fue autorizada.</b> Consulte en la administración.'], vencida: ['mal', () => '<b>Esta credencial venció.</b> Consulte en la administración.'], desconocida: ['mal', () => '<b>Este QR ya no vale.</b> Pida la credencial nueva en la administración.'] };
async function mostrar(c, estado, recien) {
  listo = true; $('#volver').classList.add('oculto'); $('#pie').classList.add('oculto'); $('#avance').innerHTML = ''; document.documentElement.style.setProperty('--est', CRED.est(c.estancia).color); const est = e => { const x = ESTADO[e]; return x ? '<p class="nota ' + x[0] + '" id="est" role="status" data-e="' + e + '">' + x[1](c) + '</p>' : '<p class="nota" id="est" role="status"><span class="spin"></span> Consultando si ya está autorizada…</p>'; };
  $('#v').innerHTML = '<h2>' + (recien ? 'Listo. Guarde su credencial' : 'Su credencial') + '</h2>' + est(estado) + '<img class="cred" id="img" alt="Credencial de ' + h(c.nombre) + ' con su código QR"><button type="button" class="btn p" id="guardar">Guardar en mi teléfono</button><button type="button" class="btn oculto" id="compartir">Compartir</button><p class="min">' + (IOS ? 'Toque «Guardar» y elija «Guardar imagen»: queda en sus fotos y sirve sin internet.' : 'Guárdela en sus fotos: sirve sin internet.') + ' También se puede imprimir. Es personal: el portero ve su foto cuando lee el código.</p><button type="button" class="link" id="otra">Registrar a otra persona en este teléfono</button>'; window.scrollTo(0, 0);
  const lienzo = await CRED.dibujar(c); $('#img').src = lienzo.toDataURL('image/png'); $('#guardar').onclick = async () => { const r = await CRED.guardar(lienzo, c, !IOS); if (r) $('#guardar').textContent = 'Guardada ✓ (tocar para repetir)'; }; if (navigator.share && !IOS) { $('#compartir').classList.remove('oculto'); $('#compartir').onclick = () => CRED.guardar(lienzo, c); }
  $('#otra').onclick = () => { if (!K) return aviso('Para registrar a otra persona abra de nuevo el enlace que le mandaron.'); ls.del('por.credencial'); listo = false; R = nueva(); paso = 0; try { history.replaceState({ p: 0 }, ''); } catch (e) {} pintar(true); };
  const consultar = async () => { try { const r = await api({ accion: 'registro_estado', codigo: c.codigo }, 30000); if (r && r.ok && ESTADO[r.estado] && $('#est')) $('#est').outerHTML = est(r.estado); } catch (e) { if (!estado && $('#est') && !$('#est').dataset.e) $('#est').outerHTML = '<p class="nota" id="est">Sin señal: no se pudo consultar si ya está autorizada.</p>'; } };
  if (!recien) consultar(); clearInterval(mostrar.t); mostrar.t = setInterval(() => { const e = $('#est'); if (document.visibilityState === 'visible' && e && e.dataset.e === 'pendiente') consultar(); }, 60000);
}
(async function () {
  try { const r = await fetch('../config.json?v=' + Date.now(), { cache: 'no-store' }); const c = await r.json(); if (c && /^https:\/\/|^http:\/\/localhost/.test(c.endpoint || '')) endpoint = c.endpoint; } catch (e) {}
  try { history.replaceState({ p: 0 }, ''); } catch (e) {}
  const g = ls.get('por.credencial'); if (g && g.codigo) return mostrar(g, '', false);
  if (!K) { $('#v').innerHTML = '<h2>Falta el enlace completo</h2><p>Abra el enlace tal como se lo mandaron, o pida uno en la administración de su estancia.</p>'; return; }
  let r = null; try { r = await api({ accion: 'registro_info' }, 40000); } catch (e) {}
  if (r && !r.ok) { $('#v').innerHTML = '<h2>No se puede registrar</h2><p class="nota mal">' + h(r.error) + '</p>'; return; }
  if (!r) { $('#v').innerHTML = '<h2>Sin señal</h2><p>No se pudo abrir el registro. Pruebe de nuevo cuando tenga internet.</p><button type="button" class="btn p" onclick="location.reload()">Probar de nuevo</button>'; return; }
  if (r.estancias) ESTANCIAS = r.estancias; R = nueva(); if (R.estancia) paso = 1; if (paso) { history.replaceState({ p: 0 }, ''); history.pushState({ p: 1 }, ''); } pintar(true);
})();
window.__registro = { get R() { return R; } };
})();
