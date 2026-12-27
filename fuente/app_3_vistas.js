/* ================= adentro: la base viva ================= */
const AF = { dest: 'todos', motivo: '', q: '', salidos: false };
ACC['abrir-mov'] = el => ir('detalle', { id: el.dataset.id });
function filtrarVivo() {
  const q = AF.q.trim().toUpperCase(), qc = normChapa(q);
  return vivo().filter(m => {
    if (AF.dest === 'alerta') { if (!enAlerta(m)) return false; }
    else { if (AF.salidos ? m.estado !== 'salio' : m.estado !== 'adentro') return false;
      if (AF.dest === 'periodico') { if (m.periodico !== 'si') return false; } else if (AF.dest !== 'todos' && m.destino !== AF.dest) return false; }
    if (AF.motivo && m.motivo !== AF.motivo) return false;
    if (q && !((qc && String(m.chapa || '').indexOf(qc) >= 0) || String(m.conductor_nombre || '').toUpperCase().indexOf(q) >= 0 || (qc && String(m.conductor_ci || '').indexOf(qc) >= 0))) return false;
    return true;
  }).sort((a, b) => AF.salidos && AF.dest !== 'alerta' ? (b.salida_ms || 0) - (a.salida_ms || 0) : (enAlerta(b) - enAlerta(a)) || (a.entrada_ms || 0) - (b.entrada_ms || 0));
}
function cuentaVivo() {
  const a = adentro(), visitas = a.filter(m => m.periodico !== 'si'); const pers = visitas.reduce((s, m) => s + (Number(m.personas) || 0), 0);
  return '<div><b>' + visitas.length + '</b><span>Visitas</span></div><div><b>' + pers + '</b><span>Personas</span></div><div><b>' + visitas.filter(m => m.destino === PASO()).length + '</b><span>De paso</span></div><div class="' + (a.some(enAlerta) ? 'al' : '') + '"><b>' + a.filter(enAlerta).length + '</b><span>En alerta</span></div>';
}
function listaVivo() { const l = filtrarVivo(); return l.length ? l.map(m => tarjetaMov(m)).join('') : '<div class="card center muted">' + (AF.dest === 'alerta' ? 'Nadie superó su tiempo límite.' : AF.salidos ? 'Nadie salió en las últimas 24 horas con ese filtro.' : 'No hay nadie adentro con ese filtro.') + '</div>'; }
const chipsDest = () => { const a = adentro(); const n = d => d === 'todos' ? a.length : d === 'periodico' ? a.filter(m => m.periodico === 'si').length : d === 'alerta' ? a.filter(enAlerta).length : a.filter(m => m.destino === d).length;
  return [['todos', 'Todos']].concat(D.config.estancias.map(e => [e, e]), [[PASO(), 'De paso'], ['periodico', 'Periódicos'], ['alerta', '⚠ Alerta']]).map(x => '<button type="button" class="chip sm' + (AF.dest === x[0] ? ' on' : '') + '" aria-pressed="' + (AF.dest === x[0]) + '" data-a="ad-dest" data-v="' + h(x[0]) + '">' + marcaEst(x[0]) + h(x[1]) + (AF.salidos && x[0] !== 'alerta' ? '' : ' · ' + n(x[0])) + '</button>').join(''); };
VISTAS.adentro = {
  html: a => {
    if (a.filtro) { AF.dest = a.filtro; AF.salidos = false; a.filtro = ''; }
    const motivos = Array.from(new Set(vivo().map(m => m.motivo).filter(Boolean))).sort();
    return '<div class="stack"><div class="cuenta" id="ad-cuenta">' + cuentaVivo() + '</div><div class="chips" id="ad-chips">' + chipsDest() + '</div>' +
      '<div class="row nw"><input type="search" data-i="ad-q" placeholder="Buscar chapa, nombre o cédula" aria-label="Buscar chapa, nombre o cédula" value="' + h(AF.q) + '"><select data-i="ad-motivo" aria-label="Motivo" style="flex:0 1 150px"><option value="">Todo motivo</option>' + motivos.map(m => '<option' + (AF.motivo === m ? ' selected' : '') + '>' + h(m) + '</option>').join('') + '</select></div>' +
      '<div class="chips"><button type="button" class="chip sm' + (!AF.salidos ? ' on' : '') + '" aria-pressed="' + !AF.salidos + '" data-a="ad-salidos" data-v="0">Adentro ahora</button><button type="button" class="chip sm' + (AF.salidos ? ' on' : '') + '" aria-pressed="' + AF.salidos + '" data-a="ad-salidos" data-v="1">Salieron (últimas 24 h)</button></div>' +
      (esAdmin() ? '<button type="button" class="btn" data-a="ir-bajas">Dar de baja varios sin salida</button>' : '') + '<div id="ad-lista" class="stack tight">' + listaVivo() + '</div><p class="small muted center" id="ad-pie">' + pieSync() + ' · <button type="button" class="linkbtn" data-a="ad-refrescar">Actualizar</button></p></div>';
  },
  alCambiar: () => { const c = $('#ad-cuenta'); if (!c) return; c.innerHTML = cuentaVivo(); $('#ad-chips').innerHTML = chipsDest(); $('#ad-lista').innerHTML = listaVivo(); const p = $('#ad-pie'); if (p) p.firstChild.textContent = pieSync() + ' · '; }
};
const pieSync = () => D.ultSync ? 'Actualizado ' + fmtHora(D.ultSync + (D.desfase || 0)) + (navigator.onLine ? '' : ' (sin señal)') : 'Sin datos del servidor todavía';
ACC['ad-dest'] = el => { AF.dest = el.dataset.v; VISTAS.adentro.alCambiar(); };
ACC['ad-salidos'] = el => { AF.salidos = el.dataset.v === '1'; if (AF.dest === 'alerta') AF.dest = 'todos'; pintar(true); };
ACC['ad-refrescar'] = async () => { const ok = await sincronizar(true); toast(ok ? 'Actualizado' : 'No se pudo actualizar: sin conexión'); VISTAS.adentro.alCambiar(); };
INP['ad-q'] = el => { AF.q = el.value; $('#ad-lista').innerHTML = listaVivo(); };
INP['ad-motivo'] = el => { AF.motivo = el.value; $('#ad-lista').innerHTML = listaVivo(); };

/* ================= detalle de un registro ================= */
const DET = {}; // registros traídos del servidor (historial)
VISTAS.detalle = {
  html: a => {
    const m = movPorId(a.id) || DET[a.id];
    if (!m) return '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><div class="card" id="det-carga"><span class="spin"></span> Buscando el registro…</div></div>';
    const av = m.estado === 'adentro' ? avisosDe(m) : []; const al = String(m.alertas || '').split(',').filter(Boolean);
    return '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button>' + cabeceraMov(m) +
      (m.estado === 'adentro' ? relojMov(m) : '<div class="card ' + (m.estado === 'anulado' ? 'bad' : 'flat') + ' center"><b>' + (m.estado === 'anulado' ? 'Registro anulado' : al.indexOf('cerrado_admin') >= 0 ? 'Dado de baja por administración: la salida no se registró' : m.entrada_ms && m.salida_ms ? 'Estuvo ' + fmtMin((m.salida_ms - m.entrada_ms) / 60000) + ' adentro' : 'Salida sin entrada registrada') + '</b></div>') +
      (al.length ? '<div class="chips">' + al.map(x => '<span class="tag ' + (x === 'sin_documento' || x === 'entrada_repetida' || x === 'foto_dudosa' || x === 'revisar_ia' || x === 'cerrado_ia' ? 'warn' : 'bad') + '">' + h(ALERTA_TXT[x] || x) + '</span>').join('') + '</div>' : '') +
      (av.length ? '<div class="card bad stack tight">' + av.map(x => '<div class="aviso">' + x + '</div>').join('') + '</div>' : '') + fichaMov(m, true) +
      (m._pend ? '<div class="card warn">Este registro todavía no se pudo enviar al servidor.</div>' : '') +
      (esPortero() && m.estado === 'adentro' ? '<button type="button" class="btn primary big" data-a="abrir-salida" data-id="' + h(m.id) + '">Registrar la salida</button>' : '') +
      ((esAdmin() || esPortero()) && !m._pend && m.estado !== 'anulado' ? '<button type="button" class="btn" data-a="corregir-chapa" data-id="' + h(m.id) + '">' + (m.chapa ? 'Corregir la chapa' : 'Anotar la chapa') + '</button>' : '') +
      (m.chapa ? '<button type="button" class="btn" data-a="ver-vehiculo" data-chapa="' + h(m.chapa) + '">Todas las visitas de ' + h(fmtChapa(m.chapa)) + '</button>' : '') +
      (esAdmin() && !m._pend && m.estado !== 'anulado' ? '<div class="row nw">' + (m.estado === 'adentro' ? '<button type="button" class="btn" data-a="adm-cerrar" data-id="' + h(m.id) + '">Cerrar sin salida</button>' : '') + '<button type="button" class="btn danger" data-a="adm-anular" data-id="' + h(m.id) + '">Anular el registro</button></div>' : '') + '</div>';
  },
  listo: async a => { if (movPorId(a.id) || DET[a.id]) return; try { const r = await pedir({ accion: 'mov', id: a.id }); DET[a.id] = r.mov; const v = vistaActual(); if (v && v.nombre === 'detalle' && v.args === a) pintar(); } catch (e) { const c = $('#det-carga'); if (c) c.textContent = 'No se pudo abrir el registro: ' + e.message; } },
  alCambiar: a => { if (movPorId(a.id)) pintar(true); }
};
ACC['ver-vehiculo'] = el => ir('vehiculo', { chapa: el.dataset.chapa });
function pedirMotivo(tituloTxt, ayuda, boton, hacer) {
  const m = modal('<form class="stack" data-s="motivo-ok"><h2>' + tituloTxt + '</h2><p class="hint">' + ayuda + '</p><label class="f"><span>Motivo</span><textarea id="mot" maxlength="200" required></textarea></label><div class="row nw"><button type="button" class="btn" data-a="cerrar-modal">Cancelar</button><button type="submit" class="btn primary">' + boton + '</button></div></form>');
  ACC['motivo-ok'] = async () => { const t = $('#mot', m).value.trim(); if (!t) return; const b = $('button[type=submit]', m); b.disabled = true; try { await hacer(t); cerrarModal(); } catch (e) { toast(e.message); b.disabled = false; } };
  $('#mot', m).focus();
}
/* Chapa mal anotada: el portero o el administrador la corrigen; queda la anterior, quién y cuándo. */
ACC['corregir-chapa'] = el => {
  const id = el.dataset.id; const m0 = movPorId(id) || DET[id]; if (!m0) return;
  const md = modal('<form class="stack" data-s="chapa-ok"><h2>' + (m0.chapa ? 'Corregir la chapa' : 'Anotar la chapa') + '</h2>' + (m0.chapa ? '<p class="hint">Anotada: <span class="placa">' + h(fmtChapa(m0.chapa)) + '</span></p>' : '') +
    '<label class="f"><span>Chapa correcta</span><input type="text" id="cc-chapa" class="chapa" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" value="' + h(m0.chapa || '') + '"></label><div class="hint" id="cc-pais"></div>' +
    '<label class="f"><span>Observación (opcional)</span><input type="text" id="cc-mot" maxlength="120" autocomplete="off" placeholder="Ej.: se leyó mal un número"></label>' +
    '<p class="hint">Queda guardada la chapa anterior, quién la corrigió y cuándo.</p><div class="row nw"><button type="button" class="btn" data-a="cerrar-modal">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>');
  const inp = $('#cc-chapa', md), pais = () => { const c = normChapa(inp.value); $('#cc-pais', md).innerHTML = lineaPais(c); };
  inp.addEventListener('input', () => { const p = inp.selectionStart; inp.value = normChapa(inp.value); try { inp.setSelectionRange(p, p); } catch (e) {} pais(); });
  pais(); inp.focus(); try { inp.select(); } catch (e) {}
  ACC['chapa-ok'] = async () => {
    const c = normChapa(inp.value); if (c.length < 3) return toast('Escriba la chapa correcta');
    if (c === m0.chapa && !(m0.estado === 'salio' && !m0.entrada_ms)) return cerrarModal(); // una salida suelta con la chapa ya correcta se manda igual: se une a su entrada
    const b = $('button[type=submit]', md); b.disabled = true;
    try {
      const ip = infoChapa(c); const r = await pedir({ accion: 'chapa_corregir', id: id, chapa: c, pais: ip ? ip.pais : '', motivo: $('#cc-mot', md).value.trim() });
      if (m0.chapa && conocidos[m0.chapa]) { conocidos[c] = Object.assign({}, conocidos[m0.chapa], { chapa: c }); delete conocidos[m0.chapa]; ls.set('por.conocidos', conocidos); }
      aplicarEstado(r); delete DET[id];
      if (r.unida) { cerrarModal(); toast('Esa chapa figuraba adentro: la salida quedó unida a su entrada, que ya no figura adentro.', 7000); return reemplazar('detalle', { id: r.mov_id }); }
      if (DET[id] === undefined && !movPorId(id)) { try { DET[id] = (await pedir({ accion: 'mov', id: id })).mov; } catch (e) {} } cerrarModal(); toast('Chapa corregida: ' + fmtChapa(c)); pintar(true);
    } catch (e) { toast(e.message); b.disabled = false; }
  };
};
ACC['adm-anular'] = el => pedirMotivo('Anular el registro', 'El registro deja de contar, pero queda guardado con quién lo anuló y por qué.', 'Anular', async t => { const r = await pedir({ accion: 'anular', id: el.dataset.id, motivo: t }); delete DET[el.dataset.id]; aplicarEstado(r); toast('Registro anulado'); volver(); });
ACC['adm-cerrar'] = el => pedirMotivo('Cerrar sin salida', 'Para un vehículo que ya salió y al que no se le registró la salida. Queda marcado como cerrado por administración.', 'Cerrar', async t => { const r = await pedir({ accion: 'cerrar', id: el.dataset.id, motivo: t }); aplicarEstado(r); toast('Registro cerrado'); pintar(true); });

/* ================= baja de varios sin salida (administrador) =================
   Vehículos que ya salieron y quedaron figurando adentro. El administrador elige cuáles por los días que pasaron desde la entrada,
   desmarca los que sigan adentro de verdad y los cierra juntos: quedan en el historial como «Cerrado por administración». */
const BJ = { modo: 'mas', dias: 3, sinChapa: false, fuera: {}, motivo: 'Salió sin que se registrara la salida', andando: false, hechos: 0, total: 0 };
function bajasLista() {
  const corte = ahora() - Math.max(0, Number(BJ.dias) || 0) * 86400000;
  return adentro().filter(m => !m._pend && m.periodico !== 'si' && m.entrada_ms && (BJ.modo === 'mas' ? m.entrada_ms <= corte : m.entrada_ms >= corte) && (!BJ.sinChapa || !m.chapa)).sort((a, b) => a.entrada_ms - b.entrada_ms);
}
const bajasMarcadas = () => bajasLista().filter(m => !BJ.fuera[m.id]);
const bajasFila = m => '<label class="item baja"><input type="checkbox" data-i="bj-uno" data-id="' + h(m.id) + '"' + (BJ.fuera[m.id] ? '' : ' checked') + '><span class="ph"' + (m.mini ? ' style="background-image:url(' + h(m.mini) + ')"' : m.foto_mini ? ' data-foto="' + h(m.foto_mini) + '"' : '') + '></span><span class="gr"><b>' + h(m.chapa ? fmtChapa(m.chapa) : (TIPO[m.tipo] || TIPO.otro).txt + ' sin chapa') + (m.conductor_nombre ? ' · ' + h(m.conductor_nombre) : '') + '</b><span>' + fmtFechaHora(m.entrada_ms) + ' · ' + h(m.destino || '') + (m.descripcion ? ' · ' + h(m.descripcion) : '') + '</span></span><span class="small muted">' + (ahora() - m.entrada_ms >= 86400000 ? Math.floor((ahora() - m.entrada_ms) / 86400000) + ' d' : Math.floor((ahora() - m.entrada_ms) / 3600000) + ' h') + '</span></label>';
function bajasCuerpo() { const l = bajasLista(); return l.length ? '<div class="card lista">' + l.map(bajasFila).join('') + '</div>' : '<div class="card center muted">No hay nadie adentro con ese filtro.</div>'; }
function bajasBoton() { const n = bajasMarcadas().length; return BJ.andando ? 'Dando de baja… ' + BJ.hechos + ' de ' + BJ.total : n ? 'Dar de baja ' + n + (n === 1 ? ' vehículo' : ' vehículos') : 'Nadie marcado'; }
function bajasPintar(soloBoton) { if (!soloBoton) { const c = $('#bj-lista'); if (c) c.innerHTML = bajasCuerpo(); } const b = $('#bj-ok'); if (b) { b.textContent = bajasBoton(); b.disabled = BJ.andando || !bajasMarcadas().length; } }
VISTAS.bajas = {
  html: () => !esAdmin() ? '<div class="card">Solo para el administrador.</div>' : '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>Dar de baja sin salida</h2>' +
    '<p class="hint">Para vehículos que ya salieron y figuran adentro porque no se registró la salida. No se borra nada: quedan en el historial como cerrados por administración. Los periódicos no aparecen.</p>' +
    '<div class="card stack tight"><div class="chips">' + [['mas', 'Hace más de'], ['ult', 'En los últimos']].map(x => '<button type="button" class="chip sm' + (BJ.modo === x[0] ? ' on' : '') + '" aria-pressed="' + (BJ.modo === x[0]) + '" data-a="bj-modo" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    '<label class="f"><span>Días desde la entrada</span><input type="number" inputmode="numeric" min="0" max="365" step="1" data-i="bj-dias" value="' + h(BJ.dias) + '"></label>' +
    '<label class="chk"><input type="checkbox" data-i="bj-sc"' + (BJ.sinChapa ? ' checked' : '') + '> Solo los que no tienen chapa anotada</label></div>' +
    '<label class="f"><span>Motivo</span><input type="text" maxlength="180" data-i="bj-motivo" value="' + h(BJ.motivo) + '"></label>' +
    '<button type="button" class="btn primary big" id="bj-ok" data-a="bj-ok"' + (bajasMarcadas().length && !BJ.andando ? '' : ' disabled') + '>' + bajasBoton() + '</button>' +
    '<p class="small muted">Desmarque los que sigan adentro de verdad.</p><p class="small"><button type="button" class="linkbtn" data-a="bj-todos" data-v="1">Marcar todos</button> · <button type="button" class="linkbtn" data-a="bj-todos" data-v="0">Desmarcar todos</button></p><div id="bj-lista">' + bajasCuerpo() + '</div></div>',

  alCambiar: () => { if (!BJ.andando) bajasPintar(); }
};
ACC['ir-bajas'] = () => { BJ.fuera = {}; ir('bajas'); };
ACC['bj-modo'] = el => { if (BJ.andando) return; BJ.modo = el.dataset.v; pintar(true); };
ACC['bj-todos'] = el => { if (BJ.andando) return; bajasLista().forEach(m => { if (el.dataset.v === '1') delete BJ.fuera[m.id]; else BJ.fuera[m.id] = 1; }); bajasPintar(); };
INP['bj-dias'] = el => { BJ.dias = el.value === '' ? 0 : Math.max(0, Math.min(365, Math.floor(Number(el.value) || 0))); bajasPintar(); };
INP['bj-sc'] = el => { BJ.sinChapa = el.checked; bajasPintar(); };
INP['bj-uno'] = el => { if (el.checked) delete BJ.fuera[el.dataset.id]; else BJ.fuera[el.dataset.id] = 1; bajasPintar(true); };
INP['bj-motivo'] = el => { BJ.motivo = el.value; };
ACC['bj-ok'] = async () => {
  if (BJ.andando) return; const motivo = String(BJ.motivo || '').trim(); if (motivo.length < 5) return toast('Escriba el motivo (al menos unas palabras)');
  if (!navigator.onLine) return toast('Sin señal: para dar de baja hace falta conexión');
  const ids = bajasMarcadas().map(m => m.id); if (!ids.length) return;
  if (!(await confirmar('¿Dar de baja ' + ids.length + (ids.length === 1 ? ' vehículo' : ' vehículos') + ' sin registrar la salida? Dejan de figurar adentro y no se puede deshacer.', 'Dar de baja'))) return;
  if (!(await identidad('Dar de baja sin salida'))) return toast('No se confirmó: no se guardó nada');
  BJ.andando = true; BJ.hechos = 0; BJ.total = ids.length; bajasPintar(true); let fallo = '', cerrados = 0;
  const lote = verMin(D.sv, '1.21.0'), n = lote ? 20 : 1; // con un servidor anterior se cierran de a uno
  for (let i = 0; i < ids.length && !fallo; i += n) {
    const t = ids.slice(i, i + n);
    try { const r = await pedir(lote ? { accion: 'cerrar_lote', ids: t, motivo: motivo } : { accion: 'cerrar', id: t[0], motivo: motivo }, { timeout: 120000, confirmado: true }); cerrados += lote ? r.cerrados : 1; aplicarEstado(r); }
    catch (e) { if (!/ya no figura adentro/.test(e.message)) fallo = e.message; }
    if (!fallo) BJ.hechos = Math.min(ids.length, i + n); bajasPintar(true);
  }
  BJ.andando = false; if (fallo) await sincronizar(true); bajasPintar();
  toast(cerrados + (cerrados === 1 ? ' vehículo dado de baja' : ' vehículos dados de baja') + (fallo ? '. Se cortó: ' + fallo + '. Toque de nuevo para seguir con los que faltan.' : ''), 7000);
};

/* ================= historial ================= */
const HF = { desde: '', hasta: '', destino: '', alerta: '', porton: '', periodico: 'no', q: '', filas: null, total: 0, mas: false, cargando: false, error: '' };
const diaMenos = n => fmtDia(ahora() - n * 86400000);
function resumenHist() {
  if (HF.cargando && !HF.filas) return '<div class="card"><span class="spin"></span> Buscando…</div>';
  if (HF.error) return '<div class="card bad"><div class="aviso">' + h(HF.error) + '</div></div>';
  if (!HF.filas) return ''; const f = HF.filas;
  if (!f.length) return '<div class="card center muted">No hay registros con ese filtro.</div>';
  const pers = f.reduce((s, m) => s + (m.periodico === 'si' ? 0 : Number(m.personas) || 0), 0), al = f.filter(m => m.alertas).length;
  return '<p class="small muted">' + HF.total + (HF.total === 1 ? ' registro' : ' registros') + (HF.mas ? ' (se muestran ' + f.length + ')' : '') + ' · ' + pers + ' personas ingresaron · ' + al + ' con alerta</p>' +
    f.map(m => { DET[m.id] = m; return tarjetaMov(m); }).join('') +
    (HF.mas ? '<button type="button" class="btn" data-a="hi-mas">' + (HF.cargando ? '<span class="spin"></span> ' : '') + 'Cargar más</button>' : '') +
    (esAdmin() ? '<button type="button" class="btn" data-a="hi-csv">Descargar esta lista (CSV)</button>' : '');
}
async function buscarHistorial(mas) {
  if (HF.cargando) return; HF.cargando = true; HF.error = ''; if (!mas) HF.filas = null; const cont = $('#hi-res'); if (cont) cont.innerHTML = resumenHist();
  try { const r = await pedir({ accion: 'historial', desde: HF.desde, hasta: HF.hasta, destino: HF.destino, alerta: HF.alerta, porton: HF.porton, periodico: HF.periodico, q: HF.q.trim(), limite: 100, saltar: mas ? HF.filas.length : 0 }, { timeout: 60000 });
    HF.filas = mas ? HF.filas.concat(r.filas) : r.filas; HF.total = r.total; HF.mas = r.mas; }
  catch (e) { HF.error = navigator.onLine ? e.message : 'Sin señal: el historial se consulta con conexión.'; }
  HF.cargando = false; const c2 = $('#hi-res'); if (c2) { c2.innerHTML = resumenHist(); cargarFotos(c2); }
}
VISTAS.historial = {
  html: () => {
    if (!HF.desde) { HF.desde = HF.hasta = fmtDia(ahora()); }
    const sel = (k, ops) => '<select data-i="hi" data-k="' + k + '" aria-label="' + ops[0][1] + '">' + ops.map(o => '<option value="' + h(o[0]) + '"' + (HF[k] === o[0] ? ' selected' : '') + '>' + h(o[1]) + '</option>').join('') + '</select>';
    return '<div class="stack"><form class="stack tight" data-s="hi-buscar"><div class="chips"><button type="button" class="chip sm" data-a="hi-rango" data-d="0">Hoy</button><button type="button" class="chip sm" data-a="hi-rango" data-d="1">Desde ayer</button><button type="button" class="chip sm" data-a="hi-rango" data-d="6">7 días</button><button type="button" class="chip sm" data-a="hi-rango" data-d="29">30 días</button></div>' +
      '<div class="row nw"><label class="f"><span>Desde</span><input type="date" data-i="hi" data-k="desde" value="' + h(HF.desde) + '"></label><label class="f"><span>Hasta</span><input type="date" data-i="hi" data-k="hasta" value="' + h(HF.hasta) + '"></label></div>' +
      '<div class="row nw">' + sel('destino', [['', 'Todo destino']].concat(D.config.estancias.map(e => [e, e]), [[PASO(), 'De paso']])) + sel('porton', [['', 'Los dos portones']].concat(D.config.portones.map(p => [p, p]))) + '</div>' +
      '<div class="row nw">' + sel('alerta', [['', 'Con y sin alerta'], ['cualquiera', 'Solo con alerta']].concat(Object.keys(ALERTA_TXT).map(k => [k, ALERTA_TXT[k]]))) + sel('periodico', [['no', 'Sin los periódicos'], ['', 'Todos'], ['si', 'Solo periódicos']]) + '</div>' +
      '<input type="search" data-i="hi" data-k="q" placeholder="Chapa, nombre o cédula" aria-label="Chapa, nombre o cédula" value="' + h(HF.q) + '"><button type="submit" class="btn primary">Buscar</button></form>' +
      '<div id="hi-res" class="stack tight">' + resumenHist() + '</div></div>';
  },
  listo: () => { if (!HF.filas && !HF.cargando) buscarHistorial(false); }
};
INP.hi = el => { HF[el.dataset.k] = el.value; };
ACC['hi-buscar'] = () => buscarHistorial(false);
ACC['hi-mas'] = () => buscarHistorial(true);
ACC['hi-rango'] = el => { HF.desde = diaMenos(Number(el.dataset.d)); HF.hasta = fmtDia(ahora()); HF.filas = null; pintar(true); };
ACC['hi-csv'] = () => {
  const cols = ['fecha', 'entrada_en', 'salida_en', 'estado', 'periodico', 'chapa', 'tipo', 'descripcion', 'destino', 'motivo', 'motivo_detalle', 'conductor_nombre', 'conductor_ci', 'personas', 'personas_salida', 'carga', 'carga_detalle', 'entrada_porton', 'salida_porton', 'minutos', 'alertas', 'entrada_por', 'salida_por', 'salida_obs', 'revisado', 'id'];
  const esc = v => { let s = String(v === undefined || v === null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = '﻿' + cols.join(';') + '\n' + HF.filas.map(m => cols.map(c => esc(m[c])).join(';')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'porteria_' + HF.desde + '_' + HF.hasta + '.csv'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
};

/* ================= ficha de un vehículo ================= */
const VEH = {};
VISTAS.vehiculo = {
  html: a => {
    const r = VEH[a.chapa]; const cab = '<button type="button" class="back" data-a="volver">← Volver</button><div class="center"><span class="placa xl">' + h(fmtChapa(a.chapa)) + '</span>' + banderaChapa(a.chapa) + '</div>';
    if (!r) return '<div class="stack">' + cab + '<div class="card" id="veh-carga"><span class="spin"></span> Buscando las visitas…</div></div>';
    const x = r.indice;
    return '<div class="stack">' + cab + (r.lista ? '<div class="card ' + (r.lista.tipo === 'periodico' ? 'ok' : 'bad') + '"><b>' + (r.lista.tipo === 'periodico' ? 'Chapa de periódico' : 'Chapa en observación') + '</b>' + (r.lista.titular ? ' · ' + h(r.lista.titular) : '') + (r.lista.nota ? '<br><span class="small">' + h(r.lista.nota) + '</span>' : '') + '</div>' : '') +
      (x ? '<dl class="datos"><dt>Visitas</dt><dd><b>' + x.visitas + '</b></dd><dt>Primera vez</dt><dd>' + h(String(x.primera_vez || '').slice(0, 10).split('-').reverse().join('/')) + '</dd><dt>Último conductor</dt><dd>' + h(x.ultimo_conductor || '—') + (x.ultima_ci ? ' · CI ' + h(x.ultima_ci) : '') + '</dd>' + (x.ultima_descripcion ? '<dt>Vehículo</dt><dd>' + h(x.ultima_descripcion) + '</dd>' : '') + '</dl>' : '') +
      '<h3>Últimas visitas' + (r.total > r.visitas.length ? ' (' + r.visitas.length + ' de ' + r.total + ')' : '') + '</h3>' + (r.visitas.length ? r.visitas.map(m => { DET[m.id] = m; return tarjetaMov(m); }).join('') : '<div class="card center muted">Sin visitas registradas.</div>') + '</div>';
  },
  listo: async a => { if (VEH[a.chapa] && Date.now() - VEH[a.chapa].t < 20000) return; try { const r = await pedir({ accion: 'vehiculo', chapa: a.chapa }); r.t = Date.now(); VEH[a.chapa] = r; const v = vistaActual(); if (v && v.nombre === 'vehiculo' && v.args === a) pintar(); } catch (e) { const c = $('#veh-carga'); if (c) c.textContent = navigator.onLine ? e.message : 'Sin señal: las visitas se consultan con conexión.'; } }
};
