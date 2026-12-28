/* ================= ingreso ================= */
VISTAS.ingreso = {
  html: a => '<div class="stack loose" style="padding-top:7vh">' +
    '<div class="center stack tight"><img src="icono-192.png" alt="" width="84" height="84" style="margin:0 auto;border-radius:20px"><h1 style="font-size:32px">Portería</h1><p class="muted">Portones Arroyito y Azotey<br>Ypoti · Itavera · Guayevi</p></div>' +
    '<form data-s="entrar" class="stack">' +
    (cfg.endpoint ? '' : '<label class="f"><span>Dirección del servidor</span><input type="text" id="srv" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"><span class="hint">Solo hace falta la primera vez, mientras el app no la trae configurada.</span></label>') +
    '<label class="f"><span>Código de acceso</span><input type="text" id="tok" class="chapa" style="font-size:21px" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX" aria-describedby="tok-ayuda"></label>' +
    '<p class="hint" id="tok-ayuda">Es personal y sirve de usuario y contraseña. Se lo entrega el administrador; no lo comparta.</p>' +
    '<div id="ing-error" role="alert">' + (a.error ? '<div class="card bad"><div class="aviso">' + h(a.error) + '</div></div>' : '') + '</div>' +
    '<button type="submit" class="btn primary big" id="ing-btn">Entrar</button>' +
    '</form><p class="center small muted">Versión ' + APP_VERSION + '</p></div>',
  listo: () => { const t = $('#tok'); if (t && cfg.endpoint) t.focus(); }
};
ACC.entrar = async () => {
  const btn = $('#ing-btn'), err = $('#ing-error'); err.innerHTML = '';
  const srv = $('#srv'); if (srv) { const u = srv.value.trim(); if (!/^https:\/\/\S+$/.test(u)) { err.innerHTML = '<div class="card bad"><div class="aviso">La dirección del servidor tiene que empezar con https://</div></div>'; return; } cfg.endpoint = u; cfg.endpoint_manual = true; guardarCfg(); }
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Entrando…';
  try { await entrarCon($('#tok').value); await cargarCola(); irAlInicio(); }
  catch (e) { err.innerHTML = '<div class="card bad"><div class="aviso">' + h(e.message) + '</div></div>'; btn.disabled = false; btn.textContent = 'Entrar'; }
};
let enlacePendiente = '';
function irAlInicio() { raiz(tabInicial()); if (enlacePendiente) { const id = enlacePendiente; enlacePendiente = ''; ir('detalle', { id: id }); } if (esPortero() && !porton()) ACC['elegir-porton'](); }

/* ================= portón (pantalla del portero) ================= */
let periodicoT = null, ultimoPeriodico = { chapa: '', t: 0 };
const tarjetaMov = (m, opc) => {
  opc = opc || {}; const al = enAlerta(m); const t = TIPO[m.tipo] || TIPO.otro; const per = m.periodico === 'si'; const dest = per ? 'Periódico' : m.destino || '';
  const lim = limiteMsDe(m);
  const tiempo = m.estado === 'adentro' ? '<span class="tiempo" data-t0="' + m.entrada_ms + '"' + (lim ? ' data-lim="' + lim + '"' : '') + '>' + fmtDur(ahora() - m.entrada_ms) + '</span>' : '<span class="tiempo muted">' + (m.estado === 'anulado' ? 'anulado' : m.salida_ms && m.entrada_ms ? fmtMin((m.salida_ms - m.entrada_ms) / 60000) : m.salida_ms ? 'salió ' + fmtHora(m.salida_ms) : '') + '</span>';
  const alertas = String(m.alertas || '').split(',').filter(Boolean).filter(x => (x !== 'paso_demora' && x !== 'tiempo_excedido') || !al);
  const texto = m.persona ? [m.conductor_nombre, String(m.motivo_detalle || '').split(' · ')[0]] : per ? [m.motivo_detalle, m.conductor_nombre] : [m.conductor_nombre, m.motivo === dest ? '' : m.motivo, m.descripcion];
  // La foto del vehículo acompaña la tarjeta: la miniatura va con la base viva y, en el historial, se trae cuando la tarjeta entra en pantalla.
  return '<div class="card mov tap ' + claseDestino(m) + (al ? ' alerta' : '') + (m._pend ? ' pend' : '') + '" data-a="' + (opc.accion || 'abrir-mov') + '" data-id="' + h(m.id) + '" role="button" tabindex="0">' +
    '<div class="mini"' + (m.mini ? ' style="background-image:url(' + h(m.mini) + ')"' : m.foto_mini ? ' data-foto="' + h(m.foto_mini) + '"' : '') + ' aria-hidden="true">' + (m.mini ? '' : t.ico) + '</div><div class="cuerpo">' +
    '<div class="l1">' + (m.chapa ? '<span class="placa">' + h(fmtChapa(m.chapa)) + '</span>' + banderaChapa(m.chapa, m.chapa_pais) : '<span class="placa sin">' + h(t.txt) + ' sin chapa</span>') + tiempo + '</div>' +
    '<div class="l2">' + (per ? '<span class="tag fill d-periodico">Periódico</span>' + marcaEst(m.destino) : marcaEst(m.destino) || (dest ? '<span class="tag fill ' + claseDestino(m) + '">' + h(dest) + '</span>' : '')) + '<span class="tx">' + h(texto.filter(Boolean).join(' · ') || t.txt) + '</span></div>' +
    '<div class="l3">' + (m.personas ? '<span>👤 ' + h(m.personas) + '</span>' : '') + (m.carga === 'si' ? '<span>📦 con carga</span>' : '') + '<span>' + (m.entrada_ms ? '🚧 ' + h(m.entrada_porton || '') + ' ' + fmtFechaHora(m.entrada_ms) : 'sin entrada registrada') + '</span>' +
    (al ? '<span class="tag bad">' + (m.destino === PASO() ? 'De paso con demora' : 'Tiempo límite superado') + '</span>' : '') + alertas.map(x => '<span class="tag ' + (['sin_documento', 'entrada_repetida', 'foto_dudosa', 'revisar_ia', 'cerrado_ia'].indexOf(x) >= 0 ? 'warn' : 'bad') + '">' + h(ALERTA_TXT[x] || x) + '</span>').join('') + (m._pend ? '<span class="tag warn">Sin enviar</span>' : '') + (opc.pie || '') + '</div></div></div>';
};
function bannerAlertas() { const al = adentro().filter(enAlerta); if (!al.length) return ''; return '<button type="button" class="card bad tap" style="text-align:left;width:100%;font:inherit;color:inherit" data-a="ver-alertas"><div class="aviso"><span><b>' + (al.length === 1 ? 'Un vehículo superó' : al.length + ' vehículos superaron') + ' su tiempo límite.</b><br><span class="small">' + al.map(m => m.chapa ? fmtChapa(m.chapa) : 'sin chapa').join(' · ') + ' — tocar para ver</span></span></div></button>'; }
ACC['ver-alertas'] = () => raiz('adentro', { filtro: 'alerta' });
const periodicoTxt = l => [l.categoria, l.titular, l.estancia].filter(Boolean).join(' · ');
const avisoVencida = c => { const v = c ? chapaVencida(c) : null; return v ? '<div class="card warn"><div class="aviso"><span><b>Era periódico' + (v.categoria ? ' (' + h(v.categoria) + ')' : '') + ' hasta el ' + h(fmtFecha(v.hasta)) + ': el plazo venció.</b> Se registra como cualquier vehículo, con foto y datos.</span></div></div>' : ''; };
function sugerencias(c) {
  if (c.length < 2) return '';
  const lista = chapaLista(c); let out = c.length >= 5 ? '<p class="hint pais">' + lineaPais(c) + '</p>' : '';
  if (lista && lista.tipo === 'periodico') out += '<div class="card ok"><b>Periódico' + (periodicoTxt(lista) ? ' · ' + h(periodicoTxt(lista)) : '') + '.</b> Pasa sin verificación' + (lista.hasta ? ' (vale hasta el ' + h(fmtFecha(lista.hasta)) + ')' : '') + '.</div>';
  if (!lista && c.length >= 5) { const pc = perPorChapa(c); if (pc.length) out += '<h3>Tiene credencial: tocar para registrar el paso</h3>' + pc.map(perFila).join(''); }
  out += avisoVencida(c);
  const hay = adentro().filter(m => m.chapa && (m.chapa.indexOf(c) >= 0 || mismaChapa(m.chapa, c))).slice(0, 5);
  if (hay.length) out += '<h3>Está adentro: tocar para registrar la salida</h3>' + hay.map(m => tarjetaMov(m, { accion: 'abrir-salida' })).join('');
  // Chapa mal anotada a la entrada: si lo escrito no figura adentro pero hay una casi igual (un carácter distinto), se ofrece corregirla y registrar la salida.
  if (c.length >= 5 && !hay.some(m => mismaChapa(m.chapa, c)) && !(lista && lista.tipo === 'periodico')) {
    const par = adentro().filter(m => m.chapa && m.periodico !== 'si' && casiIgual(m.chapa, c)).slice(0, 3);
    if (par.length) out += '<h3>¿Se anotó mal a la entrada? Casi igual adentro</h3>' + par.map(m => tarjetaMov(m, { accion: 'salida-parecida' })).join('');
  }
  return out;
}
/** En la salida sin entrada: ¿la chapa se anotó distinto a la entrada? Las casi iguales que figuran adentro, para unirlas en vez de dejar dos registros sueltos. */
function parecidasHtml(c) {
  if (!c || c.length < 4) return '';
  const par = adentro().filter(m => m.chapa && m.periodico !== 'si' && (casiIgual(m.chapa, c) || (c.length <= 5 && m.chapa.indexOf(c) === 0))).slice(0, 4);
  return par.length ? '<div class="stack tight"><h3>¿Es alguno de estos? Figuran adentro con una chapa casi igual</h3>' + par.map(m => tarjetaMov(m, { accion: 'salida-parecida' })).join('') + '<p class="hint">Si es uno de ellos, tóquelo: se corrige la chapa y se registra su salida, sin dejar una salida suelta.</p></div>' : '';
}
/** Dos chapas que difieren en un solo carácter (cambiado, de más, de menos o dos vecinos invertidos). */
function casiIgual(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) { const d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i); return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]); }
  const [l, c] = a.length > b.length ? [a, b] : [b, a]; for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === c) return true; return false;
}
ACC['salida-parecida'] = el => {
  const m = movPorId(el.dataset.id), c = normChapa(($('#pc') || {}).value || (SS && SS.chapa)); if (!m || c.length < 3) return;
  // ¿Se anotó mal a la entrada o ahora? El portero mira la placa y elige; en los dos casos se registra la salida de ese vehículo.
  modal('<div class="stack"><h2>¿Es el mismo vehículo?</h2><p>Entró anotado como <span class="placa">' + h(fmtChapa(m.chapa)) + '</span> a las ' + h(fmtHora(m.entrada_ms)) + (m.conductor_nombre ? ', ' + h(m.conductor_nombre) : '') + '. Se registra su salida.</p>' +
    '<span class="lbl">Mire la placa: ¿cuál es la correcta?</span><button type="button" class="btn primary" data-a="par-ok" data-v="ent" data-id="' + h(m.id) + '">La de la entrada: ' + h(fmtChapa(m.chapa)) + '</button>' +
    '<button type="button" class="btn" data-a="par-ok" data-v="esc" data-id="' + h(m.id) + '" data-c="' + h(c) + '">La que escribí ahora: ' + h(fmtChapa(c)) + '</button><button type="button" class="btn" data-a="cerrar-modal">No es este vehículo</button></div>');
};
ACC['par-ok'] = async el => {
  const id = el.dataset.id, c = el.dataset.c; cerrarModal(); const salir = () => { SS = null; if ((vistaActual() || {}).nombre === 'salidasin') reemplazar('salida', { id: id }); else ir('salida', { id: id }); };
  if (el.dataset.v !== 'esc') return salir();
  const ip = infoChapa(c);
  try { const r = await pedir({ accion: 'chapa_corregir', id: id, chapa: c, pais: ip ? ip.pais : '', motivo: 'corregida a la salida' }); aplicarEstado(r); toast('Chapa corregida: ' + fmtChapa(c)); salir(); }
  catch (e) { toast('No se pudo corregir la chapa (' + e.message + '). Se registra igual la salida; la chapa se corrige después desde la ficha.', 6000); salir(); }
};
const ultimosPorton = () => { const p = porton(); const f = vivo().filter(m => m.entrada_porton === p || m.salida_porton === p).sort((a, b) => Math.max(b.entrada_ms || 0, b.salida_ms || 0) - Math.max(a.entrada_ms || 0, a.salida_ms || 0)).slice(0, 6); return f.length ? f.map(m => tarjetaMov(m)).join('') : '<p class="hint">Todavía no hay movimientos en las últimas 24 horas.</p>'; };
VISTAS.porton = {
  html: () => {
    if (!esPortero()) return '<div class="card">Esta pantalla es del portero de guardia.</div>';
    return '<div class="stack loose"><div id="pb-alertas">' + bannerAlertas() + '</div>' + (verMin(D.sv, '1.23.0') ? '<button type="button" class="btn primary enorme stackb" data-a="leer-qr">▣ Leer el QR del funcionario<span class="sub">entra o sale con solo mostrar su credencial</span></button>' : '') +
      '<div class="card stack inicio"><label class="f"><span>Chapa del vehículo</span><input type="text" id="pc" class="chapa" data-i="pchapa" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="AAAA 123"></label>' +
      '<div id="pb-sug" class="stack tight"></div><button type="button" class="btn primary big" data-a="p-continuar" id="pb-cont">Continuar</button>' + (enFase() ? '<button type="button" class="btn stackb" data-a="p-sale-sin">Está SALIENDO sin entrada registrada<span class="sub">escriba la chapa y toque acá (vacío: sin chapa)</span></button>' : '') + '</div>' +
      '<button type="button" class="btn enorme stackb" data-a="p-sin-chapa">Registrar vehículo sin chapa<span class="sub">a pie, bicicleta, moto o máquina sin chapa</span></button></div>';
  },
  listo: () => { const i = $('#pc'); if (i) i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ACC['p-continuar'](); } }); },
  alCambiar: () => { const a = $('#pb-alertas'); if (a) a.innerHTML = bannerAlertas(); const i = $('#pc'), s = $('#pb-sug'); if (i && s) s.innerHTML = sugerencias(normChapa(i.value)); }
};
INP.pchapa = el => {
  const c = normChapa(el.value); $('#pb-sug').innerHTML = sugerencias(c); clearTimeout(periodicoT);
  // Mientras escribe se pide lo último al servidor, sin hacer esperar: la decisión se toma con lo que ya está en el teléfono.
  if (navigator.onLine && Date.now() - (D.ultSync || 0) > 10000) sincronizar();
  // Chapa periódica escrita completa: pasa sola, sin tocar nada más.
  const lista = chapaLista(c); if (lista && lista.tipo === 'periodico' && !periodicoPideBaul(lista)) periodicoT = setTimeout(() => { if (normChapa(($('#pc') || {}).value) === c) pasoPeriodico(c); }, 700);
};
ACC['p-continuar'] = () => { const i = $('#pc'); const c = normChapa(i.value); if (c.length < 3) { toast('Escriba la chapa'); i.focus(); return; } clearTimeout(periodicoT); resolver(c); };
/* Un periódico sale igual que entra: con la chapa alcanza, sin preguntas. */
ACC['abrir-salida'] = el => { const m = movPorId(el.dataset.id); if (m && m.persona && PER[m.persona] && perVale(PER[m.persona]) && esPortero() && m.estado === 'adentro') { if (exigirPorton()) perConfirmar(PER[m.persona]); return; } if (m && m.periodico === 'si' && m.chapa && !m.persona && esPortero() && m.estado === 'adentro') return irPeriodico(m.chapa); ir('salida', { id: el.dataset.id }); };
/* Fase de implementación: muchos salen sin haber registrado la entrada. Con la chapa escrita se va directo a esa salida. */
ACC['p-sale-sin'] = () => { if (!exigirPorton()) return; const c = normChapa(($('#pc') || {}).value); clearTimeout(periodicoT); if (c.length < 3) return ir('sinchapa', { sentido: 'salida' });
  const lista = chapaLista(c); if (lista && lista.tipo === 'periodico') return irPeriodico(c); const m = abiertoPorChapa(c); if (m) return ir('salida', { id: m.id }); ir('salidasin', { chapa: c }); };
ACC['p-sin-chapa'] = () => { if (!exigirPorton()) return; ir('sinchapa', {}); };
function exigirPorton() { if (porton()) return true; ACC['elegir-porton'](); return false; }

/* Vehículos conocidos: lo que se cargó la última vez vuelve solo, para no escribir todo de nuevo. El índice lo manda el
   servidor (vale para los dos portones) y queda en el teléfono; se suma lo que este teléfono registró y todavía no volvió. */
let conocidos = ls.get('por.conocidos', {});
function recordarConocido(mov) { if (!mov.chapa) return; conocidos[mov.chapa] = { chapa: mov.chapa, tipo: mov.tipo, descripcion: mov.descripcion, destino: mov.destino, motivo: mov.motivo, motivo_detalle: mov.motivo_detalle, conductor_nombre: mov.conductor_nombre, conductor_ci: mov.conductor_ci, sin_documento: mov.sin_documento ? 'si' : '', otras_personas: mov.otras_personas, carga: mov.carga ? 'si' : 'no', carga_detalle: mov.carga_detalle, foto_ci: mov.foto_ci || '', entrada_ms: mov.hora_tel_ms + (D.desfase || 0), t: Date.now() };
  const ks = Object.keys(conocidos); if (ks.length > 250) ks.sort((a, b) => conocidos[a].t - conocidos[b].t).slice(0, ks.length - 200).forEach(k => delete conocidos[k]); ls.set('por.conocidos', conocidos); }
function conocido(c) {
  const o = otraOrden(c), x = VEH_IX[c] || (o && VEH_IX[o]), l = conocidos[c] || (o && conocidos[o]); let ant = null, hist = null;
  if (x && x.n > 0) { hist = { visitas: x.n, ultima_entrada: x.ue, ultimo_destino: x.de, ultimo_motivo: x.m, ultimo_conductor: x.cn, ultima_ci: x.ci, ultimo_tipo: x.t, ultima_descripcion: x.d };
    if (x.m !== 'Periódico') ant = { chapa: c, tipo: x.t, descripcion: x.d, destino: x.de, motivo: x.m, motivo_detalle: x.md, conductor_nombre: x.cn, conductor_ci: x.ci, otras_personas: x.o, carga: x.ca, carga_detalle: x.cd, foto_ci: x.fc, foto_mini: x.fm, foto_vehiculo: x.fv, entrada_ms: x.e }; }
  if (l && (!ant || l.entrada_ms > (ant.entrada_ms || 0))) ant = l;
  if (!hist && D.ultSync) hist = { visitas: 0 };
  return { ant: ant, hist: hist };
}
/* Con la chapa escrita, el app decide al instante con lo que tiene en el teléfono: periódico → pasa; está adentro → salida;
   si no → entrada (reingreso si ya vino). En la pantalla siguiente el portero puede corregir el sentido. */
function resolver(c) {
  if (!exigirPorton()) return;
  const lista = chapaLista(c); if (lista && lista.tipo === 'periodico') return irPeriodico(c);
  const pc = perPorChapa(c); if (pc.length === 1) return perConfirmar(pc[0]); if (pc.length) { toast('Hay ' + pc.length + ' personas con esa chapa: toque a quien es'); return; }
  const m = abiertoPorChapa(c); if (m) return ir('salida', { id: m.id });
  irEntrada(c);
}
function irEntrada(c, opc) {
  opc = opc || {}; const k = conocido(c); const a = { chapa: c, ant: k.ant, hist: k.hist };
  // Conocido y con el conductor identificado: una foto de hoy y confirmar. En alta seguridad siempre va la entrada completa.
  const vista = k.ant && k.ant.conductor_nombre && k.ant.conductor_ci && !restricto() ? 'reingreso' : 'entrada';
  (opc.reemplazar ? reemplazar : ir)(vista, a);
}

/* ---------- sin chapa: primero si entra o sale, después qué es ---------- */
const TIPOS_SIN = [['a_pie', 'A pie', '🚶'], ['bicicleta', 'Bicicleta', '🚲'], ['moto', 'Moto', '🏍️'], ['maquinaria', 'Máquina agrícola', '🚜'], ['otro', 'Otro vehículo', '❔']];
const tiposSin = () => '<div class="tipos2">' + TIPOS_SIN.map(t => '<button type="button" class="btn" data-a="sc-tipo" data-v="' + t[0] + '"><span class="e" aria-hidden="true">' + t[2] + '</span>' + t[1] + '</button>').join('') + '</div>';
/* Quien sale sin chapa se reconoce por la foto: grilla de fotos grandes, primero los que entraron hoy; los de más de un día van plegados (casi siempre ya salieron). */
const SCQ = { q: '', viejos: false };
const fotoSin = m => { const t = TIPO[m.tipo] || TIPO.otro; return '<button type="button" class="fsin" data-a="sc-es" data-id="' + h(m.id) + '"><span class="ph"' + (m.mini ? ' style="background-image:url(' + h(m.mini) + ')"' : m.foto_mini ? ' data-foto="' + h(m.foto_mini) + '"' : '') + '>' + (m.mini ? '' : t.ico) + '</span><b>' + h(m.conductor_nombre || t.txt) + '</b><span>' + (ahora() - m.entrada_ms > 86400000 ? fmtFechaHora(m.entrada_ms) : fmtHora(m.entrada_ms)) + '</span></button>'; };
function grillaSin() {
  const q = SCQ.q.trim().toUpperCase(); const l = adentro().filter(m => !m.chapa && (!q || (String(m.conductor_nombre || '') + ' ' + String(m.descripcion || '') + ' ' + (TIPO[m.tipo] || TIPO.otro).txt + ' ' + String(m.conductor_ci || '')).toUpperCase().indexOf(q) >= 0)).sort((x, y) => y.entrada_ms - x.entrada_ms);
  const hoy = l.filter(m => ahora() - m.entrada_ms <= 86400000), viejos = l.filter(m => ahora() - m.entrada_ms > 86400000);
  if (!l.length) return '<div class="card">' + (q ? 'Nadie coincide con esa búsqueda.' : 'No hay nadie adentro registrado sin chapa.') + '</div>';
  return (hoy.length ? '<div class="gsin">' + hoy.map(fotoSin).join('') + '</div>' : '<div class="card">Nadie entró sin chapa en las últimas 24 horas.</div>') +
    (viejos.length ? (SCQ.viejos || q ? '<p class="lbl">Entraron hace más de un día</p><div class="gsin">' + viejos.map(fotoSin).join('') + '</div>' : '<button type="button" class="btn" data-a="sc-viejos">Ver ' + viejos.length + ' que ' + (viejos.length === 1 ? 'entró' : 'entraron') + ' hace más de un día</button>') : '');
}
VISTAS.sinchapa = {
  html: a => {
    if (!a.sentido) return '<div class="stack loose"><h2>Sin chapa · ' + h(porton()) + '</h2><p class="lbl">¿Entra o sale?</p><button type="button" class="btn primary enorme" data-a="sc-sentido" data-v="entrada">ENTRA</button><button type="button" class="btn enorme" data-a="sc-sentido" data-v="salida">SALE</button></div>';
    if (a.sentido === 'entrada') return '<div class="stack loose"><h2>Entra sin chapa</h2><p class="lbl">¿Qué es?</p>' + tiposSin() + '</div>';
    return '<div class="stack"><h2>Sale sin chapa</h2>' + biHtml() + '<p class="lbl">Toque la foto de quien está saliendo</p><input type="search" data-i="sc-q" placeholder="Buscar por nombre o color de la moto" aria-label="Buscar por nombre o color de la moto" value="' + h(SCQ.q) + '">'+'<div id="sc-lista" class="stack">' + grillaSin() + '</div>' +
      '<p class="lbl" style="margin-top:8px">No lo encuentra: registre la salida igual. ¿Qué es?</p>' + tiposSin() + '</div>';
  },
  alCambiar: a => { const c = $('#sc-lista'); if (a.sentido === 'salida' && c) c.innerHTML = grillaSin(); }
};
INP['sc-q'] = el => { SCQ.q = el.value; $('#sc-lista').innerHTML = grillaSin(); cargarFotos(); };
ACC['sc-viejos'] = () => { SCQ.viejos = true; $('#sc-lista').innerHTML = grillaSin(); cargarFotos(); };
/* Al tocar SALE se saca la foto primero y la IA la compara mientras el portero mira la grilla: enseguida aparecen las parecidas y después se
   confirman. Solo sugiere; nunca hace esperar, y la foto queda con la salida se encuentre o no la entrada. */
let BI = null; // { sid, foto: {data, id}, mini, estado: 'elige' | 'confirma' | 'listo' | 'error', ids, conf: {id: {parecido, coincide}}, problema }
const buscaIA = () => esPortero() && verMin(D.sv, '1.22.0');
async function biSacar() {
  const d = await sacarFoto('moto'); if (!d) return; const x = BI = { sid: nuevoId('s'), foto: { data: d, id: '', estado: 'ok' }, mini: '', estado: 'elige', ids: [], conf: {}, tipo: '', problema: '' };
  achicar(d, 150, .5).then(m => { x.mini = m; if (SS && SS.foto === x.foto) SS.mini = m; }); if (SS && SS.tomada) { SS.foto = x.foto; SS.sid = x.sid; if ($('#blk-ss-foto')) $('#blk-ss-foto').outerHTML = bloqueSSFoto(); } biPintar(); if (!navigator.onLine) { x.estado = 'error'; x.problema = 'Sin señal: busque en las fotos.'; return biPintar(); }
  try {
    const chica = await achicar(d, 1200, .8); const r = await api({ accion: 'buscar_sin_chapa', paso: 1, sal_id: x.sid, imagen: chica || d }, { timeout: 45000 }); if (!r || !r.ok) throw new Error((r && r.error) || 'el servidor no respondió');
    if (r.foto) { x.foto.id = r.foto; fotoGuardar(r.foto, d); } if (!r.ia) throw new Error('la IA no está disponible');
    x.tipo = r.tipo || ''; if (r.foto_ok === false) { x.estado = 'error'; x.problema = 'La foto no sirve para comparar: ' + r.problema + '.'; return biPintar(x); }
    x.ids = r.parecidas || []; if (!x.ids.length) { x.estado = 'listo'; return biPintar(x); } x.estado = 'confirma'; biPintar(x);
    const q = await api({ accion: 'buscar_sin_chapa', paso: 2, sal_id: x.sid, foto: r.foto, ids: x.ids }, { timeout: 60000 }); if (!q || !q.ok || !q.ia) throw new Error('no se pudo confirmar');
    (q.candidatos || []).forEach(c => { x.conf[c.id] = c; }); x.ids = (q.candidatos || []).map(c => c.id); x.estado = 'listo';
  } catch (e) { x.estado = x.ids.length ? 'listo' : 'error'; x.problema = x.ids.length ? '' : 'La búsqueda automática no respondió: busque en las fotos.'; }
  biPintar(x);
}
const PARECIDO = { alto: ['ok', 'Muy parecida'], medio: ['warn', 'Podría ser'] };
function biHtml() {
  const x = BI; if (!x) return '<div id="bi">' + (buscaIA() ? '<button type="button" class="btn primary" data-a="bi-foto">📷 Sacar la foto y buscar</button>' : '') + '</div>';
  const l = x.ids.map(movPorId).filter(m => m && m.estado === 'adentro').slice(0, 3), busca = x.estado === 'elige' || x.estado === 'confirma';
  const txt = x.estado === 'elige' ? '<span class="spin"></span> <b>Buscando las parecidas…</b>' : x.estado === 'confirma' ? '<span class="spin"></span> <b>Mirando los detalles…</b>' : x.estado === 'error' ? h(x.problema) : l.length ? '<b>' + (l.length === 1 ? 'Se parece a esta' : 'Se parece a estas') + '</b>' : '<b>Ninguna se parece lo suficiente.</b>';
  const ficha = m => { const c = x.conf[m.id], p = c && PARECIDO[c.parecido]; return fotoSin(m).replace('<b>', (p ? '<span class="tag ' + p[0] + '">' + p[1] + '</span>' : '') + '<b>'); };
  return '<div id="bi" class="card stack tight"><div class="bi-cab"><div class="ph" role="button" tabindex="0" aria-label="Ver la foto que sacó" data-a="ver-foto" data-src="' + h(x.foto.data) + '" style="background-image:url(' + h(x.foto.data) + ')"></div><div class="stack tight"><div role="status">' + txt + '</div>' + (vistaActual().nombre === 'salidasin' ? '' : '<button type="button" class="btn chico" data-a="bi-foto">Repetir la foto</button>') + '</div></div>' +
    (l.length || busca ? '<div class="gsin' + (x.estado === 'confirma' ? ' dudando' : '') + '">' + (l.length ? l.map(ficha).join('') : '<span class="fsin hueco"></span>'.repeat(3)) + '</div>' : '') + '</div>';
}
function biPintar(x) { if (x && x !== BI) return; const e = $('#bi'); if (!e) return; const y = window.scrollY, h0 = e.offsetHeight, abajo = e.getBoundingClientRect().bottom < 60; e.outerHTML = biHtml(); cargarFotos();
  if (abajo) { window.scrollTo(0, y + $('#bi').offsetHeight - h0); if (BI && BI.estado === 'listo' && BI.ids.length) toast('La búsqueda encontró ' + (BI.ids.length === 1 ? 'una parecida' : BI.ids.length + ' parecidas') + ': está arriba'); } } // la grilla no se mueve bajo el dedo
ACC['bi-foto'] = () => { biSacar(); };
/* Tocar una foto (sugerida o de la grilla) abre su salida, con la foto recién sacada. */
ACC['sc-es'] = el => { const x = BI, id = el.dataset.id, m = movPorId(id); if (!m) return; const c = x && x.conf[id]; if (x) S = { id: id, personas: null, obs: '', doc: false, baul: false, docs: [], fx: { frente: x.foto }, tocado: false, ia: c ? c.parecido : '', coincide: c ? c.coincide : '', dela: x.foto }; ir('salida', { id: id }); };
ACC['sc-sentido'] = el => { SCQ.q = ''; SCQ.viejos = false; BI = null; const v = el.dataset.v; ir('sinchapa', { sentido: v }); if (v === 'salida' && buscaIA()) biSacar(); };
ACC['sc-tipo'] = el => { const a = vistaActual().args; if (a.sentido === 'entrada') ir('entrada', { sinChapa: true, tipo: el.dataset.v }); else ir('salidasin', { tipo: el.dataset.v, busqueda: !!BI }); };

/* ---------- periódico ---------- */
/* Los directores pasan con la chapa. Los demás periódicos que van en un vehículo con baúl sacan la foto del baúl abierto en cada paso. */
const esDirector = l => String((l && l.categoria) || '').toLowerCase() === 'director';
const periodicoPideBaul = l => baulOn() && !esDirector(l) && (!l.vehiculo || tieneBaul(l.vehiculo));
function irPeriodico(c) { const l = chapaLista(c); if (!l || !periodicoPideBaul(l)) return pasoPeriodico(c); if (!exigirPorton()) return; ir('periodico', { chapa: c }); }
let PE = null;
const TIPOS_PER = [['auto', 'Auto'], ['camioneta', 'Camioneta'], ['camion', 'Camión'], ['moto', 'Moto'], ['otro', 'Otro']];
VISTAS.periodico = {
  html: a => {
    const l = chapaLista(a.chapa) || {}; if (!PE || PE.de !== a) PE = { de: a, chapa: a.chapa, sid: nuevoId('p'), fx: {}, vehiculo: l.vehiculo || '', tocado: false };
    const sale = !!abiertoPorChapa(a.chapa); const pide = baulOn() && tieneBaul(PE.vehiculo);
    return '<div class="stack"><h2>Periódico · ' + (sale ? 'SALE' : 'ENTRA') + ' · ' + h(porton()) + '</h2><div class="center"><span class="placa xl">' + h(fmtChapa(a.chapa)) + '</span>' + banderaChapa(a.chapa) + '</div>' +
      '<div class="card ok"><b>' + h(periodicoTxt(l) || 'Periódico') + '</b>' + (l.hasta ? '<br><span class="hint">Vale hasta el ' + h(l.hasta.split('-').reverse().join('/')) + '</span>' : '') + '</div>' +
      (l.vehiculo ? '' : '<div class="stack tight"><span class="lbl">¿Qué vehículo es? (se pregunta una sola vez)</span><div class="chips">' + TIPOS_PER.map(t => '<button type="button" class="chip' + (PE.vehiculo === t[0] ? ' on' : '') + '" aria-pressed="' + (PE.vehiculo === t[0]) + '" data-a="pe-veh" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div>') +
      (pide ? slotHtml('baul', 'pe') : baulOn() && !PE.vehiculo ? '<p class="hint">Si es auto o camioneta se pide la foto del baúl abierto.</p>' : '<p class="hint">La foto del baúl se pide solo en auto o camioneta.</p>') +
      '<div id="pe-faltan" role="alert"></div><button type="button" class="btn primary big" data-a="pe-registrar">Registrar ' + (sale ? 'la salida' : 'la entrada') + ' y abrir</button></div>';
  },
  sucio: () => !!(PE && PE.tocado), limpiar: () => { PE = null; }
};
ACC['pe-veh'] = el => { PE.vehiculo = el.dataset.v; PE.tocado = true; pintar(true); };
ACC['pe-registrar'] = async el => {
  const x = PE; if (!x) return; const fl = []; const l = chapaLista(x.chapa) || {};
  if (!l.vehiculo && !x.vehiculo) fl.push('qué vehículo es');
  if (baulOn() && tieneBaul(x.vehiculo || l.vehiculo) && !x.fx.baul) fl.push('la foto del baúl abierto');
  if (fl.length) { $('#pe-faltan').innerHTML = '<div class="card bad"><b>Falta:</b> ' + fl.map(h).join('; ') + '.</div>'; return; }
  const dud = dudosas([['baúl', x.fx.baul]]); if (!(await confirmarDudosas(dud))) return;
  el.disabled = true; const extra = { vehiculo: l.vehiculo ? '' : x.vehiculo }; if (dud.length) extra.ia_revision = 'Paso registrado igual con fotos dudosas · ' + dudTxt(dud); const f = x.fx.baul; if (f) { if (f.id) extra.foto_baul = f.id; else extra.fotos = { baul: f.data }; }
  PE = null; await pasoPeriodico(x.chapa, extra, true); if (vistaActual() && vistaActual().nombre === 'periodico') { PE = x; el.disabled = false; }
};
async function pasoPeriodico(c, extra, reemplazando) {
  if (!exigirPorton()) return; clearTimeout(periodicoT);
  if (!(await conIdentidad('Registrar el paso del periódico'))) return;
  if (ultimoPeriodico.chapa === c && Date.now() - ultimoPeriodico.t < 4000) return; // solo evita el doble toque
  ultimoPeriodico = { chapa: c, t: Date.now() };
  const lista = chapaLista(c) || {}; const pid = nuevoId('p'); const sentido = abiertoPorChapa(c) ? 'salida' : 'entrada';
  const args = { tipo: 'periodico', chapa: c, sentido: sentido, pid: pid, quien: periodicoTxt(lista), hasta: lista.hasta || '', hora: ahora(), movId: '' };
  alEnviar[pid] = r => { args.sentido = r.sentido || args.sentido; args.movId = r.mov_id || ''; const v = vistaActual(); if (v && v.nombre === 'ok' && v.args === args) pintar(true); };
  await encolar('periodico', Object.assign({ pid: pid, chapa: c, porton: porton(), hora_tel_ms: Date.now() }, extra || {}), pid);
  (reemplazando ? reemplazar : ir)('ok', args);
}
ACC['periodico-corregir'] = async el => {
  const v = vistaActual(); const a = v && v.args; if (!a || !a.movId) { toast('Todavía no se envió: espere la señal para corregir'); return; }
  el.disabled = true; try { const r = await pedir({ accion: 'periodico_corregir', id: a.movId, sentido: el.dataset.s, porton: porton() }); aplicarEstado(r); a.sentido = r.sentido; a.movId = r.mov_id; a.corregido = true; pintar(true); } catch (e) { toast(e.message); el.disabled = false; }
};

/* ================= confirmación: abrir el portón ================= */
VISTAS.ok = {
  html: a => {
    let cuerpo = '';
    if (a.tipo === 'periodico') cuerpo = '<div class="gran">PERIÓDICO<br>ABRIR EL PORTÓN</div><div><span class="placa xl">' + h(fmtChapa(a.chapa)) + '</span>' + banderaChapa(a.chapa) + '</div>' + (a.quien ? '<div>' + h(a.quien) + '</div>' : '') +
      '<div class="muted">' + (a.sentido === 'salida' ? 'Salida' : 'Entrada') + ' registrada · ' + fmtHora(a.hora) + ' · ' + h(porton()) + (a.hasta ? '<br>Su pase vale hasta el ' + h(fmtFecha(a.hasta)) : '') + '</div>';
    else cuerpo = '<div class="gran">' + (a.tipo === 'salida' ? 'SALIDA' : 'ENTRADA') + ' REGISTRADA<br>ABRIR EL PORTÓN</div><div>' + (a.chapa ? '<span class="placa xl">' + h(fmtChapa(a.chapa)) + '</span>' + banderaChapa(a.chapa, a.pais) : '<span class="placa sin">Sin chapa</span>') + '</div>' + (a.lineas || []).map(l => '<div>' + l + '</div>').join('');
    return '<div class="stack"><div class="okscreen' + (a.cuidado ? ' cuidado' : '') + '" role="status"><div class="ico" aria-hidden="true">' + (a.cuidado ? '!' : '✓') + '</div>' + cuerpo + '</div>' +
      (a.avisos && a.avisos.length ? '<div class="card bad stack tight">' + a.avisos.map(x => '<div class="aviso">' + x + '</div>').join('') + '</div>' : '') +
      '<button type="button" class="btn primary big" data-a="ok-listo">Listo</button>' +
      (a.tipo === 'periodico' ? '<p class="center"><button type="button" class="linkbtn" data-a="periodico-corregir" data-s="' + (a.sentido === 'salida' ? 'entrada' : 'salida') + '">' + (a.corregido ? 'Corregido. ¿Volver a cambiar? ' : '') + 'En realidad estaba ' + (a.sentido === 'salida' ? 'ENTRANDO' : 'SALIENDO') + '</button></p>' : '') + '</div>';
  },
  listo: a => { clearTimeout(VISTAS.ok.t); if (a.tipo === 'periodico') VISTAS.ok.t = setTimeout(() => { const v = vistaActual(); if (v && v.nombre === 'ok' && v.args === a) raiz('porton'); }, 25000); }
};
ACC['ok-listo'] = () => raiz(tabInicial());

/* ================= revisión de las fotos por la IA =================
   Cada foto que se saca con señal pasa por la IA, que dice si sirve: el baúl tiene que estar abierto, la cédula legible,
   la cara visible, el vehículo identificable, sin oscuridad ni movimiento. Si no sirve se avisa debajo de la foto; se puede
   registrar igual, pero el registro queda marcado para revisar. */
/* Una foto que la IA marca como mal sacada no deja registrar: hay que sacarla de nuevo. Si al segundo intento sigue mal
   (de noche, un camión que no se puede abrir), se puede registrar escribiendo el motivo, y el registro queda marcado. */
const INTENTOS_FOTO = 2;
const oscura = p => /oscur|luz|noche/i.test(p || '');
const revAviso = f => f && f.rev && !f.rev.ok ? '<div class="card bad small rev" role="alert"><b>La IA revisó la foto y no sirve:</b> ' + h(f.rev.problema) + '. ' + ((f.fallas || 1) >= INTENTOS_FOTO ? 'Sáquela de nuevo; si no se puede sacar mejor, al registrar se pide el motivo.' : '<b>Sáquela de nuevo.</b>') + (oscura(f.rev.problema) ? ' Use la luz de la cámara (botón 🔦).' : '') + '</div>' : '';
const revDe = r => r && r.revision ? { ok: r.revision.ok !== false, problema: r.revision.problema || 'la foto no sirve' } : null;
/** Pone la revisión de la IA en la foto y cuenta cuántas veces seguidas salió mal en ese lugar. */
function ponerRev(foto, prev, r) { foto.rev = revDe(r); foto.fallas = (prev && prev.rev && !prev.rev.ok ? prev.fallas || 1 : 0) + (foto.rev && !foto.rev.ok ? 1 : 0); }
const dudosas = pares => { const l = pares.filter(p => p[1] && p[1].rev && !p[1].rev.ok); const out = l.map(p => p[0] + ': ' + p[1].rev.problema); out.bloquea = srv118() ? l.filter(p => (p[1].fallas || 1) < INTENTOS_FOTO).map(p => p[0]) : []; return out; }; // con el servidor viejo (baúl y carga juzgados igual) solo avisa
const dudTxt = d => d.join('; ') + (d.motivo ? ' · motivo del portero: ' + d.motivo : '');
async function confirmarDudosas(l) {
  if (!l.length) return true;
  if (l.bloquea && l.bloquea.length) { await new Promise(res => { modal('<div class="stack"><p><b>La IA dice que ' + (l.bloquea.length === 1 ? 'esta foto no sirve' : 'estas fotos no sirven') + ':</b></p><p>' + l.map(h).join('<br>') + '</p><p>Sáquela de nuevo antes de registrar' + (l.some(oscura) ? ' (si está oscuro, use la luz de la cámara)' : '') + '.</p><button type="button" class="btn primary" data-a="conf" data-v="0">Sacar de nuevo</button></div>'); confirmarRes = res; }); return false; }
  const m = await motivoFotos('La IA sigue diciendo que ' + (l.length === 1 ? 'una foto no sirve' : l.length + ' fotos no sirven') + ' (' + l.join('; ') + '). Si de verdad no se puede sacar mejor, escriba por qué. El registro queda marcado para revisar.', 'Registrar igual');
  if (!m) return false; l.motivo = m; return true;
}
const docsDudosas = (g, n, quien) => docsDe(g, n).map((d, i) => [(d.sin ? 'rostro de ' : 'cédula de ') + quien(i), d.foto]);

/* ================= documentos de los ocupantes (modo restricto y protocolo de salida) ================= */
let F = null, S = null, SS = null;
const GR = { f: () => F, s: () => S, ss: () => SS, pe: () => PE };
const REPINTA = { f: () => rb('acomp'), s: () => pintarSal(), ss: () => { const e = $('#blk-ss'); if (e) e.outerHTML = bloqueSS(); } };
function docsDe(g, n) { const o = GR[g](); while (o.docs.length < n) o.docs.push({ foto: null, nombre: '', ci: '', sin: false }); return o.docs.slice(0, n); }
function docsHtml(g, n, tituloTxt, etiqueta, extra) {
  if (!(n > 0)) return '';
  return '<div class="stack tight docs"><span class="lbl">' + tituloTxt + '</span>' + docsDe(g, n).map((d, i) => {
    const f = d.foto; const at = ' data-g="' + g + '" data-ix="' + i + '"';
    const est = d.sin ? (f && f.estado === 'leyendo' ? '<span class="spin"></span> Revisando la foto…' : f ? 'Foto del rostro guardada.' : 'Sin documento: foto de la cara, de frente.') : f && f.estado === 'leyendo' ? '<span class="spin"></span> Leyendo la cédula…' : f && f.error ? h(f.error) : f ? (d.ci ? 'Datos leídos: verifique.' : 'Foto guardada: escriba los datos.') : '';
    return '<div class="card flat doc stack tight"><div class="foto"><div class="img" role="button" tabindex="0" aria-label="' + (f ? 'Ver la foto' : d.sin ? 'Sacar la foto del rostro' : 'Sacar la foto de la cédula') + '" data-a="' + (f ? 'ver-foto' : 'doc-foto') + '"' + at + (f ? ' data-src="' + h(f.data) + '" style="background-image:url(' + h(f.data) + ')"' : '') + '>' + (f ? '' : d.sin ? '🙂' : '🪪') + '</div>' +
      '<div class="info stack tight"><b>' + etiqueta(i) + '</b>' + (extra ? extra(d) : '') + '<button type="button" class="btn small ' + (f ? '' : 'primary') + '" data-a="doc-foto"' + at + '>📷 ' + (f ? 'Repetir la foto' : d.sin ? 'Foto del rostro' : 'Foto de la cédula') + '</button>' + (est ? '<span class="hint" role="status">' + est + '</span>' : '') + '</div></div>' + revAviso(f) +
      (d.sin ? '<label class="f"><span>Nombre (si lo da)</span><input type="text" data-i="doc"' + at + ' data-k="nombre" maxlength="120" autocomplete="off" autocapitalize="words" value="' + h(d.nombre) + '"></label>' : '<div class="row"><label class="f"><span>Nº de cédula</span><input type="text" inputmode="numeric" data-i="doc"' + at + ' data-k="ci" maxlength="20" autocomplete="off" value="' + h(d.ci) + '"></label><label class="f" style="flex:2 1 160px"><span>Nombre y apellido</span><input type="text" data-i="doc"' + at + ' data-k="nombre" maxlength="120" autocomplete="off" autocapitalize="words" value="' + h(d.nombre) + '"></label></div>') +
      '<label class="check"><input type="checkbox" data-a="doc-sin"' + at + (d.sin ? ' checked' : '') + '> No presentó documento</label></div>'; }).join('') + '</div>';
}
const docsFaltan = (g, n) => docsDe(g, n).filter(d => !d.foto).length; // sin documento: foto del rostro
const docsLeyendo = (g, n) => docsDe(g, n).some(d => d.foto && d.foto.estado === 'leyendo' && Date.now() - d.foto.t < 12000);
function docsPayload(g, n, fotos, pref) { return docsDe(g, n).map((d, i) => { if (d.foto && !d.foto.id) fotos[pref + (i + 1)] = d.foto.data; return { nombre: String(d.nombre).trim(), ci: d.sin ? '' : String(d.ci).trim(), sin: d.sin, foto: d.foto && d.foto.id ? d.foto.id : '' }; }); }
INP.doc = el => { const o = GR[el.dataset.g](); if (!o) return; const ix = Number(el.dataset.ix); docsDe(el.dataset.g, ix + 1)[ix][el.dataset.k] = el.value; o.tocado = true; };
ACC['doc-sin'] = el => { const g = el.dataset.g, o = GR[g](); if (!o) return; const ix = Number(el.dataset.ix); const d = docsDe(g, ix + 1)[ix]; d.sin = el.checked; d.foto = null; o.tocado = true; REPINTA[g](); };
ACC['doc-foto'] = async el => {
  const g = el.dataset.g, ix = Number(el.dataset.ix), o = GR[g](); if (!o) return; const d = docsDe(g, ix + 1)[ix];
  const data = await sacarFoto(d.sin ? 'rostro' : 'doc'); if (!data || GR[g]() !== o) return; o.tocado = true;
  const prev = d.foto; const foto = { data: data, id: '', estado: 'ok', t: Date.now() }; d.foto = foto; const rep = () => { if (GR[g]() === o) REPINTA[g](); };
  if (!navigator.onLine) { rep(); return; }
  foto.estado = 'leyendo'; rep();
  let r = null; try { r = await api({ accion: 'ia_foto', clase: (g === 'f' ? 'doc' : 'sdoc') + (ix + 1), rostro: d.sin, mov_id: o.sid || o.id, imagen: data }, { timeout: 45000 }); } catch (e) {}
  if (d.foto !== foto) return; foto.estado = 'ok';
  if (r && r.ok) { foto.id = r.foto; ponerRev(foto, prev, r); fotoGuardar(r.foto, data); const l = r.lectura; if (d.sin) { rep(); return; }
    if (l) { if (l.numero) d.ci = l.numero; const nom = titulo([l.nombres, l.apellidos].filter(Boolean).join(' ')); if (nom) d.nombre = nom; }
    else if (r.ia_error) foto.error = 'No se pudo leer (' + r.ia_error + '): escriba los datos.'; }
  rep();
};

/* ================= entrada ================= */
function nuevaF(a) {
  const f = { id: nuevoId('m'), chapa: a.chapa || '', sinChapa: !!a.sinChapa, tipo: a.tipo || '', destino: '', motivo: '', motivo_detalle: '', conductor_nombre: '', conductor_ci: '', sin_documento: false, otras: 0, carga: null, carga_detalle: '', docs: [], fotos: { vehiculo: null, ci: null, carga: null }, chapa_ia: '', ci_ia: '', descripcion: '', mini: '', hist: a.hist || null, lista: a.chapa ? chapaLista(a.chapa) : null, conocido: false, iaPers: null, vence: '', tocado: false, ant: null };
  const x = a.ant;
  if (x) { // vuelve un vehículo conocido: todo lo de la última visita queda cargado y el portero solo confirma
    f.ant = x; f.tipo = TIPO[x.tipo] ? x.tipo : f.tipo; f.descripcion = x.descripcion || ''; f.destino = D.config.estancias.concat([PASO()]).indexOf(x.destino) >= 0 ? x.destino : '';
    f.motivo = MOTIVOS().indexOf(x.motivo) >= 0 ? x.motivo : ''; f.motivo_detalle = x.motivo_detalle || ''; f.conductor_nombre = x.conductor_nombre || ''; f.conductor_ci = x.conductor_ci || '';
    f.otras = Math.max(0, Number(x.otras_personas) || 0); f.carga = x.carga === 'si' ? true : x.carga === 'no' ? false : null; f.carga_detalle = x.carga_detalle || ''; f.conocido = !!(x.conductor_nombre && x.conductor_ci) && !restricto();
  }
  return f;
}
const guiaDe = clase => clase === 'chapa' ? 'chapa' : clase === 'ci' ? 'doc' : clase === 'rostro' ? 'rostro' : clase === 'vehiculo' && F && !F.sinChapa && ['auto', 'camioneta', 'camion', 'otro', ''].indexOf(F.tipo) >= 0 ? 'auto' : 'libre';
const ciSinCambio = f => !!(f.ant && f.ant.conductor_ci && String(f.conductor_ci).replace(/\W/g, '').toUpperCase() === String(f.ant.conductor_ci).toUpperCase());
function aplicarLecturaVehiculo(f, l) { if (!(f.fotos.chapa && f.fotos.chapa.leida)) { f.chapa_ia = l.chapa || ''; f.chapa_pais_ia = l.pais || ''; } /* la foto de cerca de la chapa manda sobre la del vehículo */ if (l.chapa && !f.chapa && !f.sinChapa) f.chapa = l.chapa; if (l.tipo && !f.tipo) f.tipo = l.tipo; if (l.descripcion) f.descripcion = l.descripcion; f.iaPers = l.personas_visibles; if ((f.tipo === 'bicicleta' || f.tipo === 'a_pie') && !f.chapa) f.sinChapa = true; }
const titulo = s => String(s || '').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const BL = {
  hist: () => {
    let out = ''; const ab = F.chapa && !F.sinChapa ? abiertoPorChapa(F.chapa) : null;
    if (ab) out += '<div class="card ' + (enFase() ? 'warn' : 'bad') + ' stack tight"><div class="aviso"><span><b>Esta chapa figura adentro desde ' + fmtFechaHora(ab.entrada_ms) + '.</b> Si de verdad está entrando, faltó registrar su salida: al registrar esta entrada, la visita anterior se cierra' + (enFase() ? ' (fase de implementación: sin alerta).' : ' y queda con alerta.') + '</span></div><button type="button" class="btn small" data-a="f-es-salida">No, está saliendo: ir a la salida</button></div>';
    if (F.lista && F.lista.tipo === 'observado') out += '<div class="card bad"><div class="aviso"><span><b>Chapa en observación.</b> ' + h(F.lista.nota || 'Avise antes de dejar pasar.') + '</span></div></div>';
    out += avisoVencida(F.sinChapa ? '' : F.chapa);
    const x = F.hist; if (x && x.visitas) out += '<div class="card flat stack tight"><div class="aviso info"><span><b>Ya vino ' + x.visitas + (x.visitas === 1 ? ' vez' : ' veces') + '.</b> Última: ' + h(String(x.ultima_entrada || '').slice(0, 10).split('-').reverse().join('/')) + (x.ultimo_destino ? ', a ' + h(x.ultimo_destino) : '') + (x.ultimo_motivo ? ' (' + h(x.ultimo_motivo) + ')' : '') + (x.ultimo_conductor ? '. Conductor: ' + h(x.ultimo_conductor) : '') + '.</span></div>' + (x.ultimo_conductor && !F.conocido ? '<button type="button" class="btn small" data-a="f-usar-hist">Es el mismo conductor: usar sus datos</button>' : '') + '</div>';
    else if (x && !x.visitas && F.chapa.length >= 5) out += '<p class="hint">Primera vez que se registra esta chapa.</p>';
    return '<div id="blk-hist" class="stack tight">' + out + '</div>';
  },
  foto: (clase, tituloTxt, ayuda) => {
    const f = F.fotos[clase]; let estado = '';
    if (f && f.estado === 'leyendo') estado = '<span class="spin"></span> ' + (clase === 'carga' || clase === 'rostro' ? 'Revisando la foto…' : clase === 'chapa' ? 'Leyendo la chapa…' : 'Leyendo la foto…');
    else if (f && f.error) estado = h(f.error);
    else if (f && clase === 'chapa') estado = f.leida ? (F.chapa && !mismaChapa(f.leida, F.chapa) ? '<b>Atención:</b> en la foto la IA leyó <b class="mono">' + h(fmtChapa(f.leida)) + '</b> y la chapa escrita es <b class="mono">' + h(fmtChapa(F.chapa)) + '</b>. Mire la chapa real.' : 'La IA leyó <b class="mono">' + h(fmtChapa(f.leida)) + '</b>: coincide.') : f.ia ? 'La IA no pudo leer la chapa en la foto.' : 'Foto guardada.';
    else if (f && clase === 'vehiculo' && F.chapa_ia && F.chapa && !F.sinChapa && !mismaChapa(F.chapa_ia, F.chapa) && !(F.fotos.chapa && F.fotos.chapa.leida)) estado = '<b>Atención:</b> en la foto la IA leyó <b class="mono">' + h(fmtChapa(F.chapa_ia)) + '</b> y la chapa escrita es <b class="mono">' + h(fmtChapa(F.chapa)) + '</b>. Mire la chapa real.';
    else if (f && clase === 'vehiculo') estado = F.chapa_ia ? 'La IA leyó <b class="mono">' + h(fmtChapa(F.chapa_ia)) + '</b>' + (F.descripcion ? ' · ' + h(F.descripcion) : '') + '. Verifique la chapa.' : f.ia ? 'No se pudo leer la chapa: escríbala.' : 'Foto guardada. Escriba la chapa.';
    else if (f && clase === 'ci') estado = F.ci_ia ? 'Datos leídos de la foto. <b>Verifique que estén bien.</b>' : f.ia ? 'No se pudieron leer los datos: escríbalos.' : 'Foto guardada. Escriba los datos.';
    else if (f) estado = 'Foto guardada.';
    return '<div id="blk-foto-' + clase + '" class="stack tight"><span class="lbl">' + tituloTxt + '</span><div class="foto"><div class="img" role="button" tabindex="0" aria-label="' + (f ? 'Ver la foto' : 'Sacar la foto') + '" data-a="' + (f ? 'ver-foto' : 'f-foto') + '" data-clase="' + clase + '"' + (f ? ' data-src="' + h(f.data) + '" style="background-image:url(' + h(f.data) + ')"' : '') + '>' + (f ? '' : '📷') + '</div><div class="info stack tight"><button type="button" class="btn ' + (f ? '' : 'primary') + '" data-a="f-foto" data-clase="' + clase + '">📷 ' + (f ? 'Repetir la foto' : 'Sacar la foto') + '</button><span class="hint" role="status">' + (estado || ayuda) + '</span></div></div>' + revAviso(f) + '</div>';
  },
  chapa: () => {
    if (F.sinChapa) return '<div id="blk-chapa"><span class="placa sin" style="font-size:17px;padding:6px 14px">' + h((TIPO[F.tipo] || TIPO.otro).txt) + ' sin chapa</span></div>';
    const dif = F.chapa_ia && F.chapa && !mismaChapa(F.chapa_ia, F.chapa);
    return '<div id="blk-chapa" class="stack tight"><label class="f"><span>Chapa</span><input type="text" id="f-chapa" class="chapa" data-i="f-chapa" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="AAAA 123" value="' + h(fmtChapa(F.chapa)) + '"></label><p class="hint pais" id="f-pais">' + lineaPais(F.chapa, F.chapa === F.chapa_ia ? F.chapa_pais_ia : '') + '</p>' +
      (dif ? '<div class="card warn"><div class="aviso"><span>La IA leyó <b class="mono">' + h(fmtChapa(F.chapa_ia)) + '</b> y está escrito <b class="mono">' + h(fmtChapa(F.chapa)) + '</b>. Mire la chapa real. <button type="button" class="linkbtn" data-a="f-usar-ia">Usar ' + h(fmtChapa(F.chapa_ia)) + '</button></span></div></div>' : '') + '</div>';
  },
  tipo: () => '<div id="blk-tipo" class="stack tight"><span class="lbl">Tipo</span><div class="chips">' + TIPOS.map(t => '<button type="button" class="chip' + (F.tipo === t[0] ? ' on' : '') + '" aria-pressed="' + (F.tipo === t[0]) + '" data-a="f-tipo" data-v="' + t[0] + '"><span aria-hidden="true">' + t[2] + '</span> ' + t[1] + '</button>').join('') + '</div></div>',
  desc: () => { const maq = F.tipo === 'maquinaria'; return '<div id="blk-desc">' + (maq || F.sinChapa ? '<label class="f"><span>' + (maq ? 'Qué máquina es' : 'Cómo es (para reconocerlo a la salida)') + '</span><input type="text" data-i="f" data-k="descripcion" maxlength="80" placeholder="' + (maq ? 'Tractor John Deere verde con rastra' : 'Bicicleta roja, moto negra…') + '" value="' + h(F.descripcion) + '"></label>' : '') + '</div>'; },
  destino: () => '<div id="blk-destino" class="stack tight"><span class="lbl">¿A dónde va?</span><div class="destinos">' + D.config.estancias.concat([PASO()]).map(d => '<button type="button" class="dest ' + (d === PASO() ? 'd-paso' : 'd-' + d + (marcaEst(d) ? ' conmarca' : '')) + (F.destino === d ? ' on' : '') + '" aria-pressed="' + (F.destino === d) + '" data-a="f-destino" data-v="' + h(d) + '">' + (d === PASO() ? 'Solo de paso' : marcaEst(d) + '<span>' + h(d) + '</span>') + '</button>').join('') + '</div>' +
    (F.destino === PASO() ? '<div class="card flat"><div class="aviso info">De paso: tiene <b>' + fmtMin(D.params.limite_paso_min || 40) + '</b> para salir por cualquiera de los dos portones. Si no sale, se avisa a todos.</div></div>' : '') + '</div>',
  motivo: () => '<div id="blk-motivo" class="stack tight">' + (F.destino === PASO() ? '' : '<span class="lbl">Motivo</span><div class="chips">' + MOTIVOS().map(m => '<button type="button" class="chip' + (F.motivo === m ? ' on' : '') + '" aria-pressed="' + (F.motivo === m) + '" data-a="f-motivo" data-v="' + h(m) + '">' + h(m) + '</button>').join('') + '</div>') +
    '<label class="f"><span>' + (F.destino === PASO() ? 'Hacia dónde va (opcional)' : 'Detalle: a quién busca o qué viene a hacer') + '</span><input type="text" data-i="f" data-k="motivo_detalle" maxlength="200" value="' + h(F.motivo_detalle) + '"></label></div>',
  ci: () => '<div id="blk-ci" class="stack tight">' + (F.sin_documento ? BL.foto('rostro', 'Foto del rostro del conductor', 'No presentó documento: foto de la cara, de frente.') : BL.foto('ci', 'Cédula del conductor', 'Foto del frente de la cédula: los datos se leen solos.')) +
    (F.vence && F.vence < fmtDia(ahora()) ? '<div class="card warn"><div class="aviso">El documento figura vencido (' + h(F.vence.split('-').reverse().join('/')) + ').</div></div>' : '') +
    (F.conocido ? '<p class="hint">Conductor ya registrado en la última visita: compruebe que sea la misma persona. Si es otra, cambie los datos y saque la foto de su cédula.</p>' : '') +
    '<div class="row"><label class="f"><span>Nº de cédula</span><input type="text" id="f-ci" inputmode="numeric" data-i="f" data-k="conductor_ci" maxlength="20" autocomplete="off" value="' + h(F.conductor_ci) + '"></label><label class="f" style="flex:2 1 200px"><span>Nombre y apellido</span><input type="text" id="f-nombre" data-i="f" data-k="conductor_nombre" maxlength="120" autocomplete="off" autocapitalize="words" value="' + h(F.conductor_nombre) + '"></label></div>' +
    '<label class="check"><input type="checkbox" data-a="f-sindoc"' + (F.sin_documento ? ' checked' : '') + '> No presentó documento</label></div>',
  acomp: () => '<div id="blk-acomp">' + (restricto() && F.otras > 0 ? docsHtml('f', F.otras, 'Alta seguridad: cédula de cada acompañante', i => 'Acompañante ' + (i + 1)) : '') + '</div>',
  personas: () => '<div id="blk-personas" class="stack tight"><span class="lbl">' + lblTotal(F.tipo, 'entran') + '</span><div class="stepper"><button type="button" data-a="f-menos" aria-label="Una persona menos">−</button><span class="n" aria-live="polite">' + (F.otras + 1) + '</span><button type="button" data-a="f-mas" aria-label="Una persona más">+</button><span class="muted">' + ayudaTotal(F.tipo) + '</span></div>' +
    (F.iaPers !== null && F.iaPers !== undefined && F.iaPers !== F.otras + 1 ? '<p class="hint">En la foto se ' + (F.iaPers === 1 ? 've 1 persona' : 'ven ' + F.iaPers + ' personas') + ': cuente bien.</p>' : '') + '</div>',
  carga: () => '<div id="blk-carga" class="stack tight"><span class="lbl">¿Lleva carga?</span><div class="chips"><button type="button" class="chip' + (F.carga === false ? ' on' : '') + '" aria-pressed="' + (F.carga === false) + '" data-a="f-carga" data-v="no">Sin carga</button><button type="button" class="chip' + (F.carga === true ? ' on' : '') + '" aria-pressed="' + (F.carga === true) + '" data-a="f-carga" data-v="si">📦 Con carga</button></div>' +
    (F.carga === true ? '<label class="f"><span>Qué lleva</span><input type="text" data-i="f" data-k="carga_detalle" maxlength="200" value="' + h(F.carga_detalle) + '"></label>' : '') + (tieneBaul(F.tipo) && (F.carga === true || baulObligatorio(F)) ? fotoCargaHtml() : '') + '</div>'
};
/* Alta seguridad: el baúl abierto (o la carga) se fotografía siempre a la entrada y a la salida. A pie, en bicicleta, en moto o en una máquina no hay baúl. */
/* Foto del baúl (chave del administrador): solo autos y camionetas, menos los directores. */
const tieneBaul = t => t === 'auto' || t === 'camioneta';
/* Personas: siempre el TOTAL, contando al conductor (antes se pedían «otras personas» y confundía). */
const lblTotal = (t, verbo) => t === 'a_pie' ? 'Total de personas que ' + verbo : 'Total de personas en el vehículo, contando al conductor';
const ayudaTotal = t => t === 'a_pie' ? 'todas las que pasan juntas' : 'conductor + acompañantes';
const pideBaul = t => baulOn() && tieneBaul(t);
const baulObligatorio = f => pideBaul(f.tipo);
const fotoCargaHtml = () => baulObligatorio(F) ? BL.foto('carga', 'Foto del baúl abierto o de la carga', 'Obligatoria. Con el baúl (o la caja) abierto, o la carga tal como entra.') : BL.foto('carga', 'Foto de la carga (opcional)', 'Sirve para comparar a la salida.');
const FOTO_AYUDA = 'De frente, que se vean la chapa y quienes van adentro. Esta foto acompaña al vehículo en todas las pantallas.';
/* La foto de cerca de la chapa va siempre que el vehículo tiene chapa: la IA la lee y comprueba que de verdad sea una chapa, y es la que se muestra en el panel. */
const fotoChapaHtml = () => F.sinChapa || !srv118() ? '<div id="blk-foto-chapa"></div>' : BL.foto('chapa', 'Foto de la chapa, de cerca', 'Que se lean las letras y los números. La IA la lee y la compara con lo escrito.');
function rb(n) { const fa = $('#f-faltan'); if (fa) fa.innerHTML = ''; const el = $('#blk-' + n); if (!el) return; const html = n.indexOf('foto-') === 0 ? (n === 'foto-chapa' ? fotoChapaHtml() : n === 'foto-vehiculo' ? BL.foto('vehiculo', 'Foto de frente, con las personas', FOTO_AYUDA) : n === 'foto-ci' ? BL.foto('ci', 'Cédula del conductor', 'Foto del frente de la cédula: los datos se leen solos.') : fotoCargaHtml()) : BL[n](); el.outerHTML = html; }
VISTAS.entrada = {
  html: a => {
    if (!F || a.nueva !== F.id) { F = nuevaF(a); a.nueva = F.id; }
    return '<div class="stack loose"><div><button type="button" class="back" data-a="volver">← Cancelar</button><h2>Nueva entrada · ' + h(porton()) + '</h2></div>' +
      BL.chapa() + fotoChapaHtml() + BL.hist() + BL.foto('vehiculo', 'Foto de frente, con las personas', FOTO_AYUDA) + BL.tipo() + BL.desc() + BL.destino() + BL.motivo() + BL.ci() + BL.personas() + BL.acomp() + BL.carga() +
      '<div class="card flat small">Hora de entrada: <b class="mono">' + fmtHora(ahora()) + '</b> (se toma sola al registrar).</div>' +
      '<div id="f-faltan" role="alert"></div><button type="button" class="btn primary big" data-a="f-registrar">Registrar la entrada</button>' + esSalidaBtn() +
      '</div>';
  },
  listo: () => { if (F.chapa && !F.hist) buscarHist(); },
  alCambiar: () => { const e = $('#blk-hist'); if (e && F) e.outerHTML = BL.hist(); },
  sucio: () => !!(F && F.tocado), limpiar: () => { F = null; }
};
/* El app mandó a la entrada porque la chapa no figura adentro; si en realidad está saliendo, el portero lo corrige acá. */
const esSalidaBtn = () => F.chapa && !F.sinChapa ? '<button type="button" class="btn stackb" data-a="f-es-salida">En realidad está SALIENDO<span class="sub">registrar la salida de esta chapa</span></button>' : '';
ACC['f-es-salida'] = () => { const c = F.chapa; F = null; const ab = abiertoPorChapa(c); if (ab) reemplazar('salida', { id: ab.id }); else reemplazar('salidasin', { chapa: c }); };
/* Reingreso: el vehículo ya vino. Una foto de hoy, los datos de la última visita a la vista y un solo toque para confirmar. */
VISTAS.reingreso = {
  html: a => {
    if (!F || a.nueva !== F.id) { F = nuevaF(a); a.nueva = F.id; }
    const x = F.ant; const t = TIPO[F.tipo] || TIPO.otro; const paso = F.destino === PASO(); const dias = Math.floor((ahora() - (x.entrada_ms || 0)) / 86400000);
    const fotoAnt = x.foto_mini || x.foto_vehiculo;
    return '<div class="stack loose"><div><button type="button" class="back" data-a="volver">← Cancelar</button><h2>Vuelve un vehículo conocido · ' + h(porton()) + '</h2></div>' +
      '<div class="center"><span class="placa xl">' + h(fmtChapa(F.chapa)) + '</span>' + banderaChapa(F.chapa, F.chapa === F.chapa_ia ? F.chapa_pais_ia : '') + '</div>' + BL.hist() +
      fotoChapaHtml() + BL.foto('vehiculo', 'Foto de hoy, de frente, con las personas', FOTO_AYUDA) +
      '<div class="card stack tight"><h3>Datos de la última visita' + (x.entrada_ms ? ' · ' + (dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : 'hace ' + dias + ' días') : '') + '</h3>' +
      '<dl class="datos"><dt>Conductor</dt><dd><b>' + h(F.conductor_nombre) + '</b> · CI ' + h(F.conductor_ci) + '</dd><dt>Vehículo</dt><dd>' + h(t.txt) + (F.descripcion ? ' · ' + h(F.descripcion) : '') + '</dd><dt>Va a</dt><dd>' + (F.destino ? (paso ? '<span class="tag fill d-paso">Solo de paso</span>' : marcaEst(F.destino) + '<b>' + h(F.destino) + '</b>') : '<span class="tag warn">falta elegir</span>') + '</dd>' + (paso ? '' : '<dt>Motivo</dt><dd>' + (F.motivo ? h(F.motivo) + (F.motivo_detalle ? ' · ' + h(F.motivo_detalle) : '') : '<span class="tag warn">falta elegir</span>') + '</dd>') + '</dl>' +
      (fotoAnt || x.foto_ci ? '<div class="antes">' + (fotoAnt ? '<div><div class="img" data-foto="' + h(fotoAnt) + '"' + (x.foto_vehiculo ? ' data-a="ver-foto-id" data-id="' + h(x.foto_vehiculo) + '" role="button" tabindex="0" aria-label="Ver la foto de la última visita"' : '') + '>' + t.ico + '</div><span class="hint">El vehículo la última vez</span></div>' : '') + (x.foto_ci ? '<div><div class="img" data-foto="' + h(x.foto_ci) + '" data-a="ver-foto" role="button" tabindex="0" aria-label="Ver la cédula registrada">🪪</div><span class="hint">Cédula registrada</span></div>' : '') + '</div><p class="hint">Toque una foto para verla grande y compare con el vehículo y con quien maneja hoy.</p>' : '') +
      '<button type="button" class="btn" data-a="re-cambiar">Cambió algo: otro conductor, destino o motivo</button></div>' +
      BL.personas() + BL.carga() + (paso ? '<div class="card flat"><div class="aviso info">De paso: tiene ' + fmtMin(D.params.limite_paso_min || 40) + ' para salir.</div></div>' : '') +
      '<div id="f-faltan" role="alert"></div><button type="button" class="btn primary big stackb" data-a="f-registrar">Sí, todo igual: registrar la entrada<span class="sub">mismo conductor, mismo destino y motivo</span></button>' + esSalidaBtn() + '</div>';
  },
  alCambiar: () => VISTAS.entrada.alCambiar(),
  sucio: () => !!(F && F.tocado), limpiar: () => { F = null; }
};
ACC['re-cambiar'] = () => { F.tocado = true; reemplazar('entrada', { nueva: F.id }); };
let histT = null;
function buscarHist() { if (!F) return; const c = F.sinChapa ? '' : F.chapa; F.lista = c ? chapaLista(c) : null; F.hist = c.length >= 5 ? conocido(c).hist : null; rb('hist'); }
INP['f-chapa'] = el => { F.chapa = normChapa(el.value); const fp = $('#f-pais'); if (fp) fp.innerHTML = lineaPais(F.chapa, F.chapa === F.chapa_ia ? F.chapa_pais_ia : ''); F.tocado = true; F.hist = null; F.conocido = false; clearTimeout(histT); histT = setTimeout(buscarHist, 300); };
INP.f = el => { F[el.dataset.k] = el.value; F.tocado = true; const fa = $('#f-faltan'); if (fa && fa.firstChild) fa.innerHTML = ''; };
ACC['f-usar-ia'] = () => { F.chapa = F.chapa_ia; rb('chapa'); buscarHist(); };
ACC['f-tipo'] = el => { F.tipo = el.dataset.v; F.tocado = true; rb('tipo'); rb('carga'); if ((F.tipo === 'bicicleta' || F.tipo === 'a_pie') && !F.chapa && !F.sinChapa) F.sinChapa = true; rb('chapa'); rb('foto-chapa'); rb('desc'); };
ACC['f-destino'] = el => { F.destino = el.dataset.v; F.tocado = true; rb('destino'); rb('motivo'); };
ACC['f-motivo'] = el => { F.motivo = el.dataset.v; F.tocado = true; rb('motivo'); };
ACC['f-sindoc'] = el => { F.sin_documento = el.checked; F.tocado = true; rb('ci'); };
ACC['f-mas'] = () => { F.otras = Math.min(99, F.otras + 1); F.tocado = true; rb('personas'); rb('acomp'); };
ACC['f-menos'] = () => { F.otras = Math.max(0, F.otras - 1); F.tocado = true; rb('personas'); rb('acomp'); };
ACC['f-carga'] = el => { F.carga = el.dataset.v === 'si'; F.tocado = true; rb('carga'); };
ACC['f-usar-hist'] = () => { const x = F.hist; if (!x) return; F.conocido = true; F.tocado = true; F.ant = F.ant || { conductor_ci: x.ultima_ci || '', conductor_nombre: x.ultimo_conductor || '', foto_ci: '' }; if (!F.tipo && x.ultimo_tipo) F.tipo = x.ultimo_tipo; F.conductor_nombre = x.ultimo_conductor || F.conductor_nombre; F.conductor_ci = x.ultima_ci || F.conductor_ci; if (!F.descripcion) F.descripcion = x.ultima_descripcion || ''; rb('hist'); rb('tipo'); rb('ci'); toast('Datos de la última visita cargados: verifique que sea la misma persona'); };
ACC['f-foto'] = async el => {
  const clase = el.dataset.clase; const d = await sacarFoto(guiaDe(clase)); if (!d || !F) return; const f = F; f.tocado = true;
  const prev = f.fotos[clase]; const foto = { data: d, id: '', estado: 'ok', ia: false, t: Date.now() }; f.fotos[clase] = foto;
  if (clase === 'vehiculo') { if (!(f.fotos.chapa && f.fotos.chapa.leida)) f.chapa_ia = ''; f.iaPers = null; achicar(d, 150, .5).then(m => { f.mini = m; }); }
  if (clase === 'ci') { f.ci_ia = ''; f.vence = ''; }
  if (clase === 'chapa') { f.chapa_ia = ''; f.chapa_pais_ia = ''; }
  const repintar = () => { if (F !== f) return; if (clase === 'ci' || clase === 'rostro') rb('ci'); else rb('foto-' + clase); if (clase === 'chapa') rb('chapa'); };
  if (!navigator.onLine) { repintar(); if (clase !== 'carga' && clase !== 'rostro') toast('Sin señal: escriba los datos; la foto se manda con el registro'); return; }
  foto.estado = 'leyendo'; repintar();
  let r = null; try { r = await api({ accion: 'ia_foto', clase: clase, tipo: f.tipo || '', baul: clase === 'carga' && baulObligatorio(f), mov_id: f.id, imagen: d }, { timeout: 45000 }); } catch (e) {}
  if (f.fotos[clase] !== foto) return; foto.estado = 'ok';
  if (r && r.ok) { foto.id = r.foto; foto.ia = !!r.ia; ponerRev(foto, prev, r); fotoGuardar(r.foto, d); const l = r.lectura;
    if (l && clase === 'chapa') { foto.leida = l.chapa || ''; if (l.chapa) { f.chapa_ia = l.chapa; f.chapa_pais_ia = l.pais || ''; if (!f.chapa && !f.sinChapa) { f.chapa = l.chapa; if (F === f) buscarHist(); } } }
    if (l && clase === 'vehiculo') { aplicarLecturaVehiculo(f, l); if (F === f) { rb('chapa'); rb('tipo'); rb('desc'); rb('personas'); if (!f.hist) buscarHist(); } }
    if (l && clase === 'ci') { f.ci_ia = [l.numero, l.nombres, l.apellidos].filter(Boolean).join(' '); f.vence = l.vencimiento || ''; if (l.numero) f.conductor_ci = l.numero; const nom = titulo([l.nombres, l.apellidos].filter(Boolean).join(' ')); if (nom) f.conductor_nombre = nom; }
    if (!l && r.ia_error && clase !== 'carga' && clase !== 'rostro' && clase !== 'chapa') foto.error = 'La IA no pudo leer la foto (' + r.ia_error + '): escriba los datos.'; }
  else if (clase !== 'carga' && clase !== 'rostro') foto.error = 'No se pudo enviar la foto para leerla: escriba los datos; la foto va con el registro.';
  repintar();
};
ACC['f-registrar'] = async el => {
  const f = F; const faltan = []; const paso = f.destino === PASO();
  const restr = restricto(); const leyendo = ['chapa', 'vehiculo', 'ci', 'carga', 'rostro'].some(k => f.fotos[k] && f.fotos[k].estado === 'leyendo' && Date.now() - f.fotos[k].t < 12000) || (restr && docsLeyendo('f', f.otras));
  if (leyendo) { toast('Espere un momento: se está leyendo la foto'); return; }
  if (!f.sinChapa && srv118() && !f.fotos.chapa) faltan.push(['foto-chapa', 'la foto de la chapa, de cerca']);
  if (!f.fotos.vehiculo) faltan.push(['foto-vehiculo', 'la foto de hoy, de frente, con las personas']);
  if (f.tipo === 'maquinaria' && !String(f.descripcion).trim()) faltan.push(['desc', 'qué máquina es']);
  if (!f.sinChapa && f.chapa.length < 5) faltan.push(['chapa', 'la chapa completa']);
  if (!f.tipo) faltan.push(['tipo', 'el tipo de vehículo']);
  if (!f.destino) faltan.push(['destino', 'a dónde va']);
  if (!paso && !f.motivo) faltan.push(['motivo', 'el motivo']);
  if (f.sin_documento && !f.fotos.rostro) faltan.push(['ci', 'la foto del rostro del conductor (no presentó documento)']);
  if (!f.sin_documento) { if (!f.fotos.ci && !(f.conocido && ciSinCambio(f) && !restr)) faltan.push(['ci', 'la foto de la cédula (o marcar que no presentó documento)']); if (!String(f.conductor_ci).trim()) faltan.push(['ci', 'el número de cédula']); if (!String(f.conductor_nombre).trim()) faltan.push(['ci', 'el nombre del conductor']); }
  if (restr && f.otras > 0 && docsFaltan('f', f.otras)) faltan.push(['acomp', 'la cédula de cada acompañante (o marcar que no presentó documento)']);
  if (f.carga === null) faltan.push(['carga', 'si lleva carga o no']);
  if (baulObligatorio(f) && !f.fotos.carga) faltan.push(['carga', 'la foto del baúl abierto o de la carga']);
  if (faltan.length) { $('#f-faltan').innerHTML = '<div class="card bad"><b>Falta:</b> ' + faltan.map(x => h(x[1])).join('; ') + '.</div>'; let b = $('#blk-' + faltan[0][0]); if (!b && vistaActual().nombre === 'reingreso') { reemplazar('entrada', { nueva: f.id }); $('#f-faltan').innerHTML = '<div class="card bad"><b>Falta:</b> ' + faltan.map(x => h(x[1])).join('; ') + '.</div>'; b = $('#blk-' + faltan[0][0]); } if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const dud = dudosas([['chapa', !f.sinChapa && f.fotos.chapa], ['vehículo', f.fotos.vehiculo], [f.sin_documento ? 'rostro del conductor' : 'cédula del conductor', f.sin_documento ? f.fotos.rostro : f.fotos.ci], ['baúl o carga', tieneBaul(f.tipo) && (f.carga === true || baulObligatorio(f)) && f.fotos.carga]].concat(restr ? docsDudosas('f', f.otras, i => 'acompañante ' + (i + 1)) : []));
  if (!(await confirmarDudosas(dud))) return;
  if (!exigirPorton()) return; el.disabled = true; if (!(await conIdentidad('Confirmar el registro'))) { el.disabled = false; return; }
  const chapa = f.sinChapa ? '' : f.chapa; const hora = Date.now();
  const mov = { id: f.id, tipo: f.tipo, chapa: chapa, destino: f.destino, motivo: paso ? 'De paso' : f.motivo, motivo_detalle: f.motivo_detalle.trim(), conductor_nombre: f.conductor_nombre.trim(), conductor_ci: String(f.conductor_ci).trim(), sin_documento: f.sin_documento, otras_personas: f.otras, carga: f.carga === true, carga_detalle: f.carga === true ? f.carga_detalle.trim() : '', porton: porton(), hora_tel_ms: hora, mini: f.mini || '', descripcion: String(f.descripcion || '').trim(), chapa_ia: f.chapa_ia, ci_ia: f.ci_ia, foto_chapa: '', foto_vehiculo: '', foto_ci: '', foto_carga: '', reingreso: !!f.ant };
  const fotos = {}; ['chapa', 'vehiculo', 'ci', 'carga'].forEach(k => { const x = f.fotos[k]; if (!x || (k === 'chapa' && f.sinChapa) || (k === 'carga' && (!tieneBaul(f.tipo) || (f.carga !== true && !baulObligatorio(f)))) || (k === 'ci' && f.sin_documento)) return; if (x.id) mov['foto_' + k] = x.id; else fotos[k] = x.data; });
  mov.acompanantes = restr ? docsPayload('f', f.otras, fotos, 'doc') : [];
  const yaAdentro = chapa ? abiertoPorChapa(chapa) : null;
  { const ip = chapa ? infoChapa(chapa, chapa === f.chapa_ia && f.chapa_pais_ia !== 'otro' ? f.chapa_pais_ia : '') : null; mov.chapa_pais = ip ? ip.pais : chapa && chapa === f.chapa_ia && f.chapa_pais_ia ? f.chapa_pais_ia : ''; }
  // Mismo conductor que la última vez y sin foto nueva de la cédula: vale la que ya está registrada.
  if (f.sin_documento && f.fotos.rostro) { if (f.fotos.rostro.id) mov.foto_ci = f.fotos.rostro.id; else fotos.ci = f.fotos.rostro.data; } // sin documento: la foto del rostro ocupa el lugar de la cédula
  if (dud.length) mov.ia_revision = 'Registrado igual con fotos dudosas · ' + dudTxt(dud);
  if (!mov.foto_ci && !fotos.ci && !f.sin_documento && ciSinCambio(f) && f.ant.foto_ci) mov.foto_ci = f.ant.foto_ci;
  recordarConocido(mov);
  await encolar('entrada', { mov: mov, fotos: fotos }, f.id); F = null;
  const lineas = [paso ? '<span class="tag fill d-paso">Solo de paso</span>' : marcaEst(mov.destino) + ' <b>' + h(mov.destino) + '</b>', (f.otras + 1) + (f.otras ? ' personas' : ' persona') + ' · ' + (mov.carga ? 'con carga' : 'sin carga')];
  if (paso) lineas.push('Tiene hasta las <b class="mono">' + fmtHora(ahora() + limiteMs()) + '</b> para salir');
  const avisos = []; if (f.lista && f.lista.tipo === 'observado') avisos.push('<span><b>Chapa en observación.</b> ' + h(f.lista.nota || '') + ' Se avisó a los directores.</span>');
  if (yaAdentro) { if (enFase()) lineas.push('<span class="tag warn">Figuraba adentro · fase de implementación: sin alerta</span>'); else avisos.push('<span><b>Figuraba adentro:</b> faltó registrar su salida. La visita anterior quedó cerrada con alerta.</span>'); }
  if (!navigator.onLine) lineas.push('<span class="tag warn">Sin señal: se envía al volver la conexión</span>');
  reemplazar('ok', { tipo: 'entrada', chapa: chapa, pais: mov.chapa_pais, lineas: lineas, avisos: avisos, cuidado: avisos.length > 0 });
};

/* ================= salida ================= */
function avisosDe(m) {
  const out = []; const ms = ahora() - m.entrada_ms; const al = String(m.alertas || '').split(',');
  if (m.periodico === 'si') return out;
  if (excedido(m)) out.push('<span><b>Superó el tiempo límite: lleva ' + fmtMin(ms / 60000) + '</b> (' + h(limiteTxt(m)) + '). <b>Protocolo obligatorio a la salida:</b> cédula de todos los que salen, ' + (tieneBaul(m.tipo) ? 'foto del baúl abierto y ' : '') + 'foto del frente del vehículo. Pregunte dónde estuvo.</span>');
  if (al.indexOf('chapa_observada') >= 0) out.push('<span><b>Chapa en observación.</b> Revise con cuidado antes de abrir.</span>');
  if (al.indexOf('sin_documento') >= 0) out.push('<span>Entró <b>sin presentar documento</b>.</span>');
  if (al.indexOf('entrada_repetida') >= 0) out.push('<span>Al entrar ya figuraba adentro: había una salida anterior sin registrar.</span>');
  return out;
}
function fichaMov(m, conFotos) {
  const t = TIPO[m.tipo] || TIPO.otro; const filas = [];
  if (m.periodico === 'si') filas.push(['Pase', '<span class="tag fill d-periodico">Periódico</span> ' + h(m.motivo_detalle || '') + (m.destino ? ' · ' + marcaEst(m.destino) + h(m.destino) : '')]); else if (m.destino) filas.push(['Destino', marcaEst(m.destino) ? marcaEst(m.destino) + '<b>' + h(m.destino) + '</b>' : '<span class="tag fill ' + claseDestino(m) + '">' + h(m.destino) + '</span>']);
  if (m.motivo && m.periodico !== 'si') filas.push(['Motivo', h(m.motivo) + (m.motivo_detalle ? ' · ' + h(m.motivo_detalle) : '')]);
  filas.push(['Vehículo', h(t.txt) + (m.descripcion ? ' · ' + h(m.descripcion) : '')]);
  if (m.personas) filas.push(['Entraron', '<b>' + h(m.personas) + (m.personas === '1' ? ' persona' : ' personas') + '</b>']);
  if (m.conductor_nombre || m.conductor_ci) filas.push(['Conductor', h(m.conductor_nombre || 'sin nombre') + (m.conductor_ci ? ' · CI ' + h(m.conductor_ci) : '') + (m.sin_documento === 'si' ? ' · <span class="tag warn">sin documento</span>' : '')]);
  else if (m.sin_documento === 'si') filas.push(['Conductor', '<span class="tag warn">no presentó documento</span>']);
  if (m.carga) filas.push(['Carga', m.carga === 'si' ? '<b>Con carga</b>' + (m.carga_detalle ? ': ' + h(m.carga_detalle) : '') : 'Sin carga']);
  if (m.entrada_ms) filas.push(['Entrada', fmtFechaHora(m.entrada_ms) + ' · ' + h(m.entrada_porton || '') + (m.entrada_por ? ' · ' + h(m.entrada_por) : '')]);
  if (m.salida_ms) filas.push(['Salida', fmtFechaHora(m.salida_ms) + ' · ' + h(m.salida_porton || '') + (m.salida_por ? ' · ' + h(m.salida_por) : '')]);
  if (m.salida_ms && m.personas_salida) filas.push(['Salieron', '<b>' + h(m.personas_salida) + (m.personas_salida === '1' ? ' persona' : ' personas') + '</b>' + (m.personas && m.personas_salida !== m.personas && m.periodico !== 'si' ? ' <span class="tag bad">entraron ' + h(m.personas) + '</span>' : '')]);
  if (m.minutos !== undefined && m.minutos !== '' && m.salida_ms && m.entrada_ms) filas.push(['Tiempo adentro', fmtMin(Number(m.minutos))]);
  const jl = t => { try { return JSON.parse(t || '[]') || []; } catch (e) { return []; } }; const ac = jl(m.acompanantes), ds = jl(m.docs_salida); const docTxt = d => h(d.nombre || 'sin nombre') + (d.ci ? ' · CI ' + h(d.ci) : '') + (d.sin ? ' · <span class="tag warn">sin documento: foto del rostro</span>' : '');
  if (ac.length) filas.push(['Acompañantes', ac.map(docTxt).join('<br>')]);
  if (ds.length) filas.push(['Documentos a la salida', ds.map(docTxt).join('<br>')]);
  if (m.limite_min) filas.push(['Tiempo límite', fmtMin(Number(m.limite_min)) + (m.protocolo ? ' · protocolo de salida ' + h(m.protocolo) : '')]);
  if (m.revisado) filas.push(['Revisado', h(String(m.revisado).split(',').map(x => x === 'baul' ? 'baúl o carga' : x).join(', '))]);
  if (m.salida_obs) filas.push(['Observación', h(m.salida_obs)]);
  if (m.ia_revision) filas.push(['Revisión de la IA', '<span class="tag warn">' + h(m.ia_revision) + '</span>']);
  if (m.chapa_corregida) filas.push(['Chapa corregida', h(String(m.chapa_corregida).split(' | ').map(x => x.split(' · ').filter((p, i) => i !== 2).join(' · ')).join('; '))]);
  if (m.estado === 'anulado') filas.push(['Anulado', h(m.anulado_por || '') + (m.anulado_motivo ? ': ' + h(m.anulado_motivo) : '')]);
  let fotos = '';
  if (conFotos) { const mf = Object.assign({}, m); ac.forEach((d, i) => { if (d.foto) mf['_a' + i] = d.foto; }); ds.forEach((d, i) => { if (d.foto) mf['_s' + i] = d.foto; });
    const fs = [['foto_vehiculo', 'Vehículo'], ['foto_ci', m.sin_documento === 'si' ? 'Rostro del conductor (sin documento)' : 'Cédula del conductor'], ['foto_carga', 'Baúl o carga a la entrada'], ['foto_salida', 'Frente a la salida'], ['foto_baul', 'Baúl o carga a la salida']].concat(ac.map((d, i) => ['_a' + i, (d.sin ? 'Rostro' : 'Cédula') + ' de acompañante ' + (i + 1)]), ds.map((d, i) => ['_s' + i, (d.sin ? 'Rostro' : 'Cédula') + ' a la salida ' + (i + 1)])).filter(x => mf[x[0]]);
    const img = (x, i) => '<div><img class="fotogrande' + (i === 0 && m.mini ? '' : ' hidden') + '" alt="Foto: ' + x[1] + '" data-foto="' + h(mf[x[0]]) + '" data-a="ver-foto"' + (i === 0 && m.mini ? ' src="' + h(m.mini) + '"' : '') + '>' + (i === 0 && m.mini ? '' : '<div class="fotoph">Cargando: ' + x[1].toLowerCase() + '…</div>') + '<p class="small muted center">' + x[1] + ' · tocar para ampliar</p></div>';
    if (fs.length) fotos = '<div class="fotoprin">' + img(fs[0], 0) + '</div>' + (fs.length > 1 ? '<div class="fotos2">' + fs.slice(1).map((x, i) => img(x, i + 1)).join('') + '</div>' : '');
    else if (m.mini) fotos = '<img class="fotogrande" alt="Foto del vehículo" src="' + h(m.mini) + '">' + (m._pend ? '<p class="small muted center">La foto completa se envía al volver la señal.</p>' : ''); }
  return fotos + '<dl class="datos">' + filas.map(f => '<dt>' + f[0] + '</dt><dd>' + f[1] + '</dd>').join('') + '</dl>';
}
function cabeceraMov(m) { const t = TIPO[m.tipo] || TIPO.otro; return '<div class="center stack tight">' + (m.chapa ? '<div><span class="placa xl">' + h(fmtChapa(m.chapa)) + '</span>' + banderaChapa(m.chapa, m.chapa_pais) + '</div>' : '<div><span class="placa sin" style="font-size:18px;padding:6px 14px">' + t.ico + ' ' + h(t.txt) + ' sin chapa</span></div>') + '</div>'; }
function relojMov(m) {
  if (!m.entrada_ms) return '<div class="reloj"><div class="t">Sin entrada registrada</div></div>';
  const lim = limiteMsDe(m); const ms = ahora() - m.entrada_ms;
  return '<div class="reloj' + (lim && ms > lim ? ' tarde' : '') + '"><div class="t" data-t0="' + m.entrada_ms + '" data-largo="1"' + (lim ? ' data-lim="' + lim + '"' : '') + '>' + fmtDur(ms, true) + '</div><div class="u">adentro · entró ' + fmtFechaHora(m.entrada_ms) + ' por ' + h(m.entrada_porton || '—') + (lim ? ' · <span data-hasta="' + (m.entrada_ms + lim) + '">' + hastaTxt(m.entrada_ms + lim) + '</span>' : '') + '</div></div>';
}
const SLOTS = { frente: ['Foto del frente del vehículo', 'De frente, con la chapa y las personas que salen.', 'auto', 'salida'], baul: ['Foto del baúl o de la carga', 'Con el baúl abierto, o la carga tal como sale.', 'libre', 'baul'] };
function slotHtml(k, g) { g = g || 's'; const o = GR[g](); const f = o.fx[k], t = SLOTS[k]; return '<div id="slot-' + g + '-' + k + '" class="stack tight"><span class="lbl">' + t[0] + '</span><div class="foto"><div class="img" role="button" tabindex="0" aria-label="' + (f ? 'Ver la foto' : 'Sacar la foto') + '" data-a="' + (f ? 'ver-foto' : 's-foto') + '" data-k="' + k + '" data-g="' + g + '"' + (f ? ' data-src="' + h(f.data) + '" style="background-image:url(' + h(f.data) + ')"' : '') + '>' + (f ? '' : '📷') + '</div><div class="info stack tight"><button type="button" class="btn ' + (f ? '' : 'primary') + '" data-a="s-foto" data-k="' + k + '" data-g="' + g + '">📷 ' + (f ? 'Repetir la foto' : 'Sacar la foto') + '</button><span class="hint">' + (f && f.estado === 'leyendo' ? '<span class="spin"></span> Revisando la foto…' : f ? 'Foto guardada.' : t[1]) + '</span></div></div>' + revAviso(f) + '</div>'; }
ACC['s-foto'] = async el => {
  const k = el.dataset.k, g = el.dataset.g || 's', x = GR[g](); if (!x) return; const d = await sacarFoto(SLOTS[k][2]); if (!d || GR[g]() !== x) return;
  const prev = x.fx[k]; const foto = { data: d, id: '' }; x.fx[k] = foto; x.tocado = true; const rp = () => { const e = $('#slot-' + g + '-' + k); if (e && GR[g]() === x) e.outerHTML = slotHtml(k, g); }; rp(); const fa = $(g === 's' ? '#s-faltan' : '#ss-faltan'); if (fa) fa.innerHTML = '';
  if (!navigator.onLine) return;
  foto.estado = 'leyendo'; rp();
  try { const r = await api({ accion: 'ia_foto', clase: SLOTS[k][3], tipo: x.tipo || x.vehiculo || (x.m && x.m.tipo) || '', mov_id: x.sid || x.id, imagen: d }, { timeout: 45000 }); if (r && r.ok && x.fx[k] === foto) { foto.id = r.foto; ponerRev(foto, prev, r); fotoGuardar(r.foto, d); } } catch (e2) {}
  if (x.fx[k] === foto) { foto.estado = 'ok'; rp(); }
};
/* Cédulas con las que entró (conductor y, si se registraron, acompañantes): sirve para comparar con las que salen. */
function cisEntrada(m) { let ac = []; try { ac = JSON.parse(m.acompanantes || '[]') || []; } catch (e) {} const cis = ac.map(d => d.ci).concat([m.conductor_ci]).filter(Boolean); return { cis: cis, completa: ac.length > 0 && ac.length + 1 >= Number(m.personas || 0) }; }
const bloqueSalida = () => {
  const m = movPorId(S.id); const n = S.personas; const dif = m && n !== null && m.personas && String(n) !== String(m.personas) && m.periodico !== 'si';
  const todos = m && (excedido(m) || restricto()); const ce = m ? cisEntrada(m) : { cis: [], completa: false }; const limpio = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return '<div id="blk-sal" class="stack"><span class="lbl">' + lblTotal(m && m.tipo, 'salen') + '</span><div class="stepper"><button type="button" data-a="s-menos" aria-label="Una persona menos">−</button><span class="n" aria-live="polite">' + (n === null ? '?' : n) + '</span><button type="button" data-a="s-mas" aria-label="Una persona más">+</button><span class="muted">' + (m && m.personas ? 'Entraron <b>' + h(m.personas) + '</b>' : '') + '</span></div>' +
    (dif ? '<div class="card bad"><div class="aviso"><span><b>Entraron ' + h(m.personas) + ' y salen ' + n + '.</b> Verifique los documentos de todos, pida abrir el baúl y anote qué pasó.</span></div></div>' : '') +
    (todos ? (n ? docsHtml('s', n, 'Cédula de cada persona que sale', i => 'Persona ' + (i + 1), d => { const c = limpio(d.ci); return !c ? '' : ce.cis.indexOf(c) >= 0 ? '<span class="tag ok">Figura en la entrada</span>' : ce.completa ? '<span class="tag bad">No figura entre los que entraron</span>' : ''; }) : '<p class="hint">Cuente las personas: se pide la foto de la cédula de cada una.</p>') : '') + '</div>';
};
VISTAS.salida = {
  html: a => {
    const m = movPorId(a.id); if (!m) return '<div class="stack"><div class="card">Ese registro ya no está en la base viva.</div></div>';
    if (m.estado !== 'adentro') return '<div class="stack">' + cabeceraMov(m) + '<div class="card ok">Ya tiene la salida registrada.</div>' + fichaMov(m, true) + '</div>';
    if (!S || S.id !== m.id) S = { id: m.id, personas: null, obs: '', doc: false, baul: false, docs: [], fx: {}, tocado: false };
    // Periódico: sale igual que entra, con un toque.
    if (m.periodico === 'si') return '<div class="stack">' + cabeceraMov(m) + relojMov(m) + fichaMov(m, false) + (esPortero() ? '<button type="button" class="btn primary big" data-a="s-periodico">Registrar la salida</button>' : '') + '</div>';
    const av = avisosDe(m); const exc = excedido(m), restr = restricto();
    return '<div class="stack">' + cabeceraMov(m) + relojMov(m) + compararHtml(m) +
      (av.length ? '<div class="card bad stack tight">' + av.map(x => '<div class="aviso">' + x + '</div>').join('') + '</div>' : '') + fichaMov(m, true) +
      (esPortero() ? '<h2 style="margin-top:6px">Registrar la salida · ' + h(porton()) + '</h2>' +
        (restr && !exc ? '<div class="card warn"><div class="aviso"><b>Alta seguridad:</b> foto de la cédula de cada persona que sale.</div></div>' : '') + bloqueSalida() +
        (exc ? slotHtml('frente') + (tieneBaul(m.tipo) ? slotHtml('baul') : '') : (pideBaul(m.tipo) ? slotHtml('baul') : '<label class="check"><input type="checkbox" data-a="s-check" data-k="baul"' + (S.baul ? ' checked' : '') + '> Revisé el baúl o la carga</label>') + (restr ? '' : '<label class="check"><input type="checkbox" data-a="s-check" data-k="doc"' + (S.doc ? ' checked' : '') + '> Verifiqué los documentos</label>')) +
        '<label class="f"><span>Observación' + (exc ? ': qué explicó sobre la demora' : ' (opcional)') + '</span><textarea data-i="s-obs" maxlength="300">' + h(S.obs) + '</textarea></label>' +
        '<div id="s-faltan" role="alert"></div><button type="button" class="btn primary big" data-a="s-registrar">Registrar la salida</button>' +
        (m.chapa ? '<button type="button" class="btn stackb" data-a="s-es-entrada">En realidad está ENTRANDO<span class="sub">faltó registrar su salida anterior</span></button>' : '') : '') + '</div>';
  },
  alCambiar: a => { const m = movPorId(a.id); if (!m || m.estado !== 'adentro') pintar(true); },
  sucio: () => !!(S && S.tocado), limpiar: () => { S = null; }
};
/* Con la foto recién sacada: las dos fotos juntas, para que el portero confirme que es el mismo vehículo. */
const compararHtml = m => { if (!S || !S.dela) return ''; const f = m.foto_vehiculo || m.foto_mini; return '<div class="card stack tight"><b>¿Es el mismo vehículo?</b><div class="bi-par"><figure><div class="ph" role="button" tabindex="0" aria-label="Ver la foto de la salida" data-a="ver-foto" data-src="' + h(S.dela.data) + '" style="background-image:url(' + h(S.dela.data) + ')"></div><figcaption>Sale ahora</figcaption></figure><figure><div class="ph" role="button" tabindex="0" aria-label="Ver la foto de la entrada" data-a="ver-foto" data-foto="' + h(f) + '"' + (m.mini ? ' style="background-image:url(' + h(m.mini) + ')"' : '') + '></div><figcaption>Al entrar · ' + fmtFechaHora(m.entrada_ms) + '</figcaption></figure></div>' + (S.coincide ? '<div><b>Coincide:</b> ' + h(S.coincide) + '</div>' : '') + '<button type="button" class="btn" data-a="volver">No es: volver a las fotos</button></div>'; };
const pintarSal = () => { const e = $('#blk-sal'); if (e) e.outerHTML = bloqueSalida(); const f = $('#s-faltan'); if (f) f.innerHTML = ''; };
ACC['s-mas'] = () => { S.personas = S.personas === null ? 1 : Math.min(99, S.personas + 1); pintarSal(); };
ACC['s-menos'] = () => { S.personas = S.personas === null ? 0 : Math.max(0, S.personas - 1); pintarSal(); };
ACC['s-check'] = el => { S[el.dataset.k] = el.checked; };
INP['s-obs'] = el => { S.obs = el.value; };
ACC['s-periodico'] = async () => { const m = S && movPorId(S.id); if (!m) return volver(); if (m.persona && PER[m.persona]) { if (!exigirPorton() || !(await conIdentidad('Registrar el paso del periódico'))) return; S = null; const f = await perPasar(PER[m.persona], 'salida', 'nombre'); return reemplazar('perpaso', { f: f }); } S = null; pasoPeriodico(m.chapa); };
/* El app mandó a la salida porque la chapa figura adentro; si en realidad está entrando, faltó registrar su salida anterior. */
ACC['s-es-entrada'] = () => { const m = S && movPorId(S.id); if (!m) return volver(); S = null; irEntrada(m.chapa, { reemplazar: true }); };
ACC['s-registrar'] = async el => {
  const m = movPorId(S.id); if (!m) return volver(); const x = S, faltan = []; const exc = excedido(m), todos = exc || restricto();
  if (x.personas === null) faltan.push('el total de personas en el vehículo');
  if (todos && x.personas > 0 && docsLeyendo('s', x.personas)) { toast('Espere un momento: se está leyendo la cédula'); return; }
  if (todos && x.personas > 0 && docsFaltan('s', x.personas)) faltan.push('la foto de la cédula de cada persona que sale (o marcar que no presentó documento)');
  if (exc && !x.fx.frente) faltan.push('la foto del frente del vehículo');
  if (((exc && tieneBaul(m.tipo)) || pideBaul(m.tipo)) && !x.fx.baul) faltan.push('la foto del baúl abierto o de la carga');
  if (faltan.length) { $('#s-faltan').innerHTML = '<div class="card bad"><b>Falta:</b> ' + faltan.map(h).join('; ') + '.</div>'; if (x.personas === null) $('#blk-sal').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const dud = dudosas([['frente', x.fx.frente], ['baúl o carga', x.fx.baul]].concat(todos ? docsDudosas('s', x.personas, i => 'persona ' + (i + 1)) : []));
  if (!(await confirmarDudosas(dud))) return;
  if (!exigirPorton()) return; el.disabled = true; if (!(await conIdentidad('Confirmar el registro'))) { el.disabled = false; return; }
  const sid = nuevoId('s'); const ms = ahora() - m.entrada_ms; const dif = m.periodico !== 'si' && m.personas && String(x.personas) !== String(m.personas);
  const fotos = {}; const cuerpo = { sal_id: sid, id: m.id, chapa: m.chapa, personas_salida: x.personas, busqueda_ia: x.ia || undefined, salida_obs: x.obs.trim(), revisado: [x.doc || todos ? 'documentos' : '', x.baul || x.fx.baul ? 'baul' : ''].filter(Boolean), porton: porton(), hora_tel_ms: Date.now(), foto_salida: '', foto_baul: '' };
  if (todos) cuerpo.docs_salida = docsPayload('s', x.personas, fotos, 'sdoc');
  if (dud.length) cuerpo.ia_revision = 'Salida registrada igual con fotos dudosas · ' + dudTxt(dud);
  [['frente', 'salida'], ['baul', 'baul']].forEach(p => { const f = x.fx[p[0]]; if (!f) return; if (f.id) cuerpo['foto_' + p[1]] = f.id; else fotos[p[1]] = f.data; });
  if (Object.keys(fotos).length) cuerpo.fotos = fotos;
  await encolar('salida', cuerpo, sid);
  const lineas = ['Estuvo <b>' + fmtMin(ms / 60000) + '</b> adentro', x.personas + (x.personas === 1 ? ' persona sale' : ' personas salen')]; const avisos = [];
  if (dif) avisos.push('<span><b>Entraron ' + h(m.personas) + ' y salieron ' + x.personas + '.</b> Queda registrado y se avisa a los directores.</span>');
  if (exc) avisos.push('<span><b>Superó el tiempo límite</b> (' + h(limiteTxt(m)) + '). Queda la alerta, con el protocolo de salida completo.</span>');
  if (!navigator.onLine) lineas.push('<span class="tag warn">Sin señal: se envía al volver la conexión</span>');
  S = null; reemplazar('ok', { tipo: 'salida', chapa: m.chapa, lineas: lineas, avisos: avisos, cuidado: avisos.length > 0 });
};
const bloqueSS = () => '<div id="blk-ss" class="stack tight"><span class="lbl">' + lblTotal(SS.tipo, 'salen') + '</span><div class="stepper"><button type="button" data-a="ss-menos" aria-label="Una persona menos">−</button><span class="n" aria-live="polite">' + (SS.personas === null ? '?' : SS.personas) + '</span><button type="button" data-a="ss-mas" aria-label="Una persona más">+</button></div>' + (restricto() && SS.personas > 0 ? docsHtml('ss', SS.personas, 'Alta seguridad: cédula de cada persona que sale', i => 'Persona ' + (i + 1)) : '') + '</div>';
const bloqueSSFoto = () => { const f = SS.foto; return '<div id="blk-ss-foto" class="stack tight"><span class="lbl">Foto de frente, con las personas' + (enFase() ? ' (opcional)' : '') + '</span><div class="foto"><div class="img" role="button" tabindex="0" aria-label="' + (f ? 'Ver la foto' : 'Sacar la foto') + '" data-a="' + (f ? 'ver-foto' : 'ss-foto') + '"' + (f ? ' data-src="' + h(f.data) + '" style="background-image:url(' + h(f.data) + ')"' : '') + '>' + (f ? '' : '📷') + '</div><div class="info stack tight"><button type="button" class="btn ' + (f ? '' : 'primary') + '" data-a="ss-foto">📷 ' + (f ? 'Repetir la foto' : 'Sacar la foto') + '</button><span class="hint">' + (f && f.estado === 'leyendo' ? '<span class="spin"></span> Revisando la foto…' : f ? 'Foto guardada.' : 'Es el único registro de quién salió: que se vean la chapa y las personas.') + '</span></div></div>' + revAviso(f) + '</div>'; };
VISTAS.salidasin = {
  html: a => {
    if (!SS || SS.de !== a) SS = { de: a, sid: nuevoId('s'), chapa: a.chapa || '', conChapa: !!a.chapa, tipo: a.tipo || '', personas: null, obs: '', nombre: '', ci: '', doc: false, baul: false, foto: null, mini: '', docs: [], fx: {} };
    if (a.busqueda && BI && SS.de === a && !SS.foto && !SS.tomada) { SS.sid = BI.sid; SS.foto = BI.foto; SS.mini = BI.mini; SS.tomada = true; } // la foto de la búsqueda sirve para esta salida
    const fase = enFase();
    return '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>Salida sin entrada registrada · ' + h(porton()) + '</h2>' +
      (SS.conChapa ? '<div class="center"><span class="placa xl">' + h(fmtChapa(SS.chapa)) + '</span>' + banderaChapa(SS.chapa) + '</div>' : '<div class="center"><span class="placa sin" style="font-size:17px;padding:6px 14px">' + h((TIPO[SS.tipo] || TIPO.otro).txt) + ' sin chapa</span></div>') +
      (fase ? '<div class="card warn"><div class="aviso"><b>No figura adentro.</b> Estamos en fase de implementación: la salida se registra igual y no genera alerta. Anote quién es, para que el app lo reconozca la próxima vez.</div></div>'
            : '<div class="card bad"><div class="aviso"><b>No figura adentro: alguien entró sin registro.</b> Antes de abrir el portón, pida los documentos de todos, revise el baúl o la carga y pregunte por dónde y cuándo entró. Queda una alerta y se avisa a los directores.</div></div>') +
      (a.busqueda && BI ? biHtml() : '') + parecidasHtml(SS.conChapa ? SS.chapa : '') +
      (SS.conChapa ? '<div class="stack tight"><span class="lbl">¿Qué vehículo es?</span><div class="chips">' + TIPOS_PER.map(t => '<button type="button" class="chip' + (SS.tipo === t[0] ? ' on' : '') + '" aria-pressed="' + (SS.tipo === t[0]) + '" data-a="ss-tipo" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div>' : '') +
      bloqueSSFoto() + bloqueSS() + (pideBaul(SS.tipo) ? slotHtml('baul', 'ss') : '') +
      '<div class="row"><label class="f"><span>Nº de cédula</span><input type="text" inputmode="numeric" data-i="ss" data-k="ci" maxlength="20" autocomplete="off" value="' + h(SS.ci) + '"></label><label class="f" style="flex:2 1 200px"><span>Nombre del conductor</span><input type="text" data-i="ss" data-k="nombre" maxlength="120" autocomplete="off" autocapitalize="words" value="' + h(SS.nombre) + '"></label></div>' +
      '<label class="check"><input type="checkbox" data-a="ss-check" data-k="doc"' + (SS.doc ? ' checked' : '') + '> Verifiqué los documentos</label>' + (pideBaul(SS.tipo) ? '' : '<label class="check"><input type="checkbox" data-a="ss-check" data-k="baul"' + (SS.baul ? ' checked' : '') + '> Revisé el baúl o la carga</label>') +
      '<label class="f"><span>' + (fase ? 'Observación (opcional)' : 'Qué explicó: por dónde y cuándo entró') + '</span><textarea data-i="ss" data-k="obs" maxlength="300">' + h(SS.obs) + '</textarea></label><div id="ss-faltan" role="alert"></div><button type="button" class="btn primary big" data-a="ss-registrar">Registrar la salida</button></div>';
  },
  limpiar: () => { SS = null; }
};
INP.ss = el => { SS[el.dataset.k] = el.value; };
ACC['ss-check'] = el => { SS[el.dataset.k] = el.checked; };
ACC['ss-tipo'] = el => { SS.tipo = el.dataset.v; SS.tocado = true; pintar(true); };
ACC['ss-mas'] = () => { SS.personas = SS.personas === null ? 1 : Math.min(99, SS.personas + 1); REPINTA.ss(); };
ACC['ss-menos'] = () => { SS.personas = SS.personas === null ? 0 : Math.max(0, SS.personas - 1); REPINTA.ss(); };
ACC['ss-foto'] = async () => {
  const x = SS; const d = await sacarFoto(x.chapa ? 'auto' : 'libre'); if (!d || SS !== x) return;
  const prev = x.foto; const foto = { data: d, id: '' }; x.foto = foto; achicar(d, 150, .5).then(m => { x.mini = m; }); const rp = () => { if ($('#blk-ss-foto') && SS === x) $('#blk-ss-foto').outerHTML = bloqueSSFoto(); }; rp();
  if (!navigator.onLine) return;
  foto.estado = 'leyendo'; rp();
  try { const r = await api({ accion: 'ia_foto', clase: 'salida', mov_id: x.sid, imagen: d }, { timeout: 45000 }); if (r && r.ok && x.foto === foto) { foto.id = r.foto; ponerRev(foto, prev, r); fotoGuardar(r.foto, d); } } catch (e) {}
  if (x.foto === foto) { foto.estado = 'ok'; rp(); }
};
ACC['ss-registrar'] = async el => {
  const x = SS, fase = enFase(), faltan = [];
  if (x.personas === null) faltan.push('el total de personas en el vehículo');
  if (!fase && !x.foto) faltan.push('la foto de frente, con las personas');
  if (!fase && !x.obs.trim()) faltan.push('qué explicó (por dónde y cuándo entró)');
  if (!x.chapa && !x.obs.trim() && !x.nombre.trim()) faltan.push('quién es o una observación para reconocerlo');
  const restr = restricto(); if (restr && x.personas > 0 && docsLeyendo('ss', x.personas)) { toast('Espere un momento: se está leyendo la cédula'); return; }
  if (restr && x.personas > 0 && docsFaltan('ss', x.personas)) faltan.push('la foto de la cédula de cada persona que sale (o marcar que no presentó documento)');
  if (x.conChapa && !x.tipo) faltan.push('qué vehículo es');
  if (pideBaul(x.tipo) && !x.fx.baul) faltan.push('la foto del baúl abierto o de la carga');
  if (faltan.length) { $('#ss-faltan').innerHTML = '<div class="card bad"><b>Falta:</b> ' + faltan.map(h).join('; ') + '.</div>'; return; }
  const ab = abiertoPorChapa(x.chapa); if (ab) { toast('Esa chapa sí figura adentro: abriendo su salida'); SS = null; return reemplazar('salida', { id: ab.id }); }
  const dud = dudosas([['frente', x.foto], ['baúl o carga', x.fx.baul]].concat(restr ? docsDudosas('ss', x.personas, i => 'persona ' + (i + 1)) : []));
  if (!(await confirmarDudosas(dud))) return;
  if (!exigirPorton()) return; el.disabled = true; if (!(await conIdentidad('Confirmar el registro'))) { el.disabled = false; return; }
  const cuerpo = { sal_id: x.sid, chapa: x.chapa, sin_entrada: true, personas_salida: x.personas, salida_obs: x.obs.trim(), conductor_nombre: x.nombre.trim(), conductor_ci: String(x.ci).trim(), revisado: [x.doc ? 'documentos' : '', x.baul || x.fx.baul ? 'baul' : ''].filter(Boolean), tipo: x.tipo || (x.chapa ? 'otro' : 'a_pie'), foto_baul: x.fx.baul && x.fx.baul.id ? x.fx.baul.id : '', porton: porton(), hora_tel_ms: Date.now(), mini: x.mini || '', foto_salida: x.foto && x.foto.id ? x.foto.id : '' };
  const fotos = {}; if (x.foto && !x.foto.id) fotos.salida = x.foto.data; if (x.fx.baul && !x.fx.baul.id) fotos.baul = x.fx.baul.data; if (restr) cuerpo.docs_salida = docsPayload('ss', x.personas, fotos, 'sdoc'); if (Object.keys(fotos).length) cuerpo.fotos = fotos;
  if (dud.length) cuerpo.ia_revision = 'Salida registrada igual con fotos dudosas · ' + dudTxt(dud);
  await encolar('salida', cuerpo, x.sid); SS = null;
  reemplazar('ok', fase ? { tipo: 'salida', chapa: x.chapa, lineas: ['Sin entrada registrada', '<span class="tag warn">Fase de implementación: sin alerta</span>'] }
                        : { tipo: 'salida', chapa: x.chapa, lineas: ['Salida sin entrada registrada'], avisos: ['<span>Queda marcada como <b>salida sin entrada</b> y se avisa a los directores.</span>'], cuidado: true });
};
