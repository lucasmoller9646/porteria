/* ================= más: cuenta y administración ================= */
const item = (accion, tituloTxt, sub, extra) => '<div class="item" role="button" tabindex="0" data-a="' + accion + '"' + (extra || '') + '><div class="gr"><b>' + tituloTxt + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div><span class="fl" aria-hidden="true">›</span></div>';
VISTAS.mas = {
  html: () => {
    const pend = cola.length, err = cola.filter(x => x.error).length;
    return '<div class="stack"><div class="card stack tight"><h2>' + h(ses.usuario.nombre) + '</h2><p class="muted">' + h(ROL_TXT[rol()] || '') + (esPortero() ? ' · portón ' + h(porton() || 'sin elegir') : '') + '</p></div>' +
      '<div class="card lista">' + (esPortero() ? item('elegir-porton', 'Cambiar de portón', 'Ahora: ' + h(porton() || 'sin elegir')) : '') +
      item('ir-pendientes', 'Pendientes de envío', pend ? pend + ' sin enviar' + (err ? ' · ' + err + ' con error' : '') : 'Todo enviado') +
      item('tema', 'Pantalla ' + (cfg.tema === 'light' ? 'clara' : 'oscura'), 'Tocar para cambiar') + '</div>' +
      (esAdmin() ? '<h3>Administración</h3><div class="card lista">' + item('ir-usuarios', 'Usuarios y códigos de acceso', 'Porteros, directores y quién recibe los avisos') + item('ir-chapas', 'Periódicos por chapa y chapas en observación', D.chapas.filter(c => c.tipo === 'periodico' && vigente(c)).length + ' periódicos vigentes · ' + D.chapas.filter(c => c.tipo === 'observado').length + ' en observación') + item('ir-parametros', 'Tiempos límite, alta seguridad y avisos', 'De paso: ' + D.params.limite_paso_min + ' min · cédula de todos ' + (restricto() ? 'sí' : 'no') + ' · foto del baúl ' + (baulOn() ? 'sí' : 'no') + ' · implementación ' + (enFase() ? 'encendida' : 'apagada')) + item('ir-whatsapp', 'WhatsApp y lectura por IA', 'Estado de los avisos y de los modelos') + '</div>' : '') +
      '<div class="card lista">' + item('actualizar-app', 'Buscar actualización', 'Versión ' + APP_VERSION) + item('salir', 'Cerrar sesión', 'Pide de nuevo el código de acceso') + '</div></div>';
  }
};
ACC.tema = () => { cfg.tema = cfg.tema === 'light' ? 'dark' : 'light'; guardarCfg(); document.documentElement.setAttribute('data-theme', cfg.tema); pintar(true); };
ACC.salir = async () => { if (YC && window.YpotiCampo && window.YpotiCampo.inicio) { window.YpotiCampo.inicio(); return; } if (cola.length && !(await confirmar('Hay ' + cola.length + ' registro(s) sin enviar en este teléfono. Si cierra la sesión quedan guardados y se envían cuando vuelva a entrar con el mismo código. ¿Cerrar igual?', 'Cerrar sesión'))) return; VEH_IX = {}; ls.del('por.veh'); olvidarPer(); borrarCaras(); ses = null; ls.del('por.ses'); D = D_VACIO(); ls.del('por.datos'); serieDatos++; raiz('ingreso', {}); };
ACC['ir-pendientes'] = () => ir('pendientes'); ACC['ir-usuarios'] = () => ir('usuarios'); ACC['ir-chapas'] = () => ir('chapas'); ACC['ir-parametros'] = () => ir('parametros'); ACC['ir-whatsapp'] = () => ir('whatsapp');
VISTAS.pendientes = {
  html: () => '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>Pendientes de envío</h2><p class="hint">Lo que se registró sin señal queda guardado en este teléfono y se envía solo cuando vuelve la conexión.</p>' +
    (cola.length ? cola.map(it => { const c = it.cuerpo; const ch = it.tipo === 'entrada' ? c.mov.chapa : it.tipo === 'persona' ? (PER[c.persona] || {}).ch : c.chapa; return '<div class="card stack tight' + (it.error ? ' bad' : '') + '"><div><b>' + ({ entrada: 'Entrada', salida: 'Salida', periodico: 'Paso de periódico', persona: 'Paso con credencial' })[it.tipo] + '</b> · ' + (it.tipo === 'persona' ? h((PER[c.persona] || {}).n || '') + ' · ' : '') + (ch ? '<span class="mono">' + h(fmtChapa(normChapa(ch))) + '</span>' : 'sin chapa') + ' · ' + fmtFechaHora(it.creado + (D.desfase || 0)) + '</div>' + (it.error ? '<div class="aviso">El servidor lo rechazó: ' + h(it.error) + '</div><div class="row nw"><button type="button" class="btn small" data-a="pend-reintentar" data-id="' + h(it.id) + '">Reintentar</button><button type="button" class="btn small danger" data-a="pend-descartar" data-id="' + h(it.id) + '">Descartar</button></div>' : '<span class="hint">Esperando conexión' + (it.intentos ? ' · ' + it.intentos + ' intento(s)' : '') + '</span>') + '</div>'; }).join('') : '<div class="card center muted">No hay nada pendiente.</div>') +
    (cola.some(x => !x.error) ? '<button type="button" class="btn" data-a="pend-enviar">Enviar ahora</button>' : '') + '</div>',
  alCambiar: () => pintar(true)
};
ACC['pend-enviar'] = async () => { if (!navigator.onLine) return toast('Sin señal'); esperaReintento = 8000; await enviarCola(); pintar(true); };
ACC['pend-reintentar'] = async el => { const it = cola.filter(x => x.id === el.dataset.id)[0]; if (!it) return; delete it.error; serieDatos++; try { await idb.set('cola', it.id, it); } catch (e) {} await enviarCola(); pintar(true); };
ACC['pend-descartar'] = async el => { if (!(await confirmar('¿Descartar este registro? No se va a enviar.', 'Descartar'))) return; await quitarDeCola(el.dataset.id); pintarRed(); alCambiarDatos(); pintar(true); };

/* ---------- usuarios ---------- */
let US = null;
async function cargarUsuarios() { const r = await pedir({ accion: 'usuarios_lista' }); US = r.usuarios; }
/* Tipos de aviso que cada usuario elige recibir. */
const TIPOS_AVISO = [
  ['ingresos', 'Ingresos', 'Cada vez que alguien entra con destino a sus estancias.'],
  ['salidas', 'Salidas', 'Cuando sale un vehículo que había ido a sus estancias.'],
  ['paso', 'De paso con demora', 'Un vehículo que iba solo de paso superó el límite de minutos (de cualquier estancia).'],
  ['tiempo', 'Tiempo límite superado', 'Una visita a sus estancias pasó el tiempo de su motivo y sigue adentro.'],
  ['novedades', 'Otras novedades', 'Personas que no coinciden a la salida, salida sin entrada, chapa en observación.']
];
const AVISOS_DEF = ['ingresos', 'paso', 'tiempo', 'novedades'];
const avisosLista = v => Array.isArray(v) ? v : v === 'no' ? [] : !v || v === 'si' ? AVISOS_DEF.slice() : String(v).split(',').filter(Boolean);
const avisosTxt = u => { const l = avisosLista(u.avisos); if (!u.telefono) return 'sin teléfono: no recibe avisos'; if (!l.length) return 'avisos apagados';
  const est = u.estancias.indexOf('*') >= 0 ? 'todas' : u.estancias.join(', '); return 'avisos: ' + TIPOS_AVISO.filter(t => l.indexOf(t[0]) >= 0).map(t => t[1].toLowerCase()).join(', ') + (est && l.some(t => t !== 'paso') ? ' · ' + est : ''); };
VISTAS.usuarios = {
  html: () => '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>Usuarios y códigos de acceso</h2><p class="hint">Cada persona entra con su propio código. Los directores reciben por WhatsApp los ingresos a sus estancias; todos los que tienen teléfono reciben la alerta de paso con demora.</p><button type="button" class="btn primary" data-a="us-nuevo">Nuevo usuario</button>' +
    (US ? '<div class="card lista">' + US.slice().sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre)).map(u => item('us-editar', h(u.nombre) + (u.activo ? '' : ' <span class="tag bad">baja</span>'), h(ROL_TXT[u.rol] || u.rol) + (u.rol === 'portero' && u.porton ? ' · ' + h(u.porton) : '') + ' · ' + h(avisosTxt(u)), ' data-id="' + h(u.id) + '"')).join('') + '</div>' : '<div class="card" id="us-carga"><span class="spin"></span> Cargando…</div>') + '</div>',
  listo: async () => { if (US) return; try { await cargarUsuarios(); pintar(); } catch (e) { const c = $('#us-carga'); if (c) c.textContent = e.message; } }
};
let UE = null;
ACC['us-nuevo'] = () => { UE = { id: '', nombre: '', rol: 'portero', telefono: '', idioma: 'es', estancias: [], avisos: AVISOS_DEF.slice(), porton: '', activo: true, nota: '' }; ir('usuario'); };
ACC['us-editar'] = el => { const u = US.filter(x => x.id === el.dataset.id)[0]; if (!u) return; UE = JSON.parse(JSON.stringify(u)); ir('usuario'); };
VISTAS.usuario = {
  html: () => {
    const u = UE; const todas = u.estancias.indexOf('*') >= 0;
    return '<form class="stack" data-s="us-guardar"><button type="button" class="back" data-a="volver">← Volver</button><h2>' + (u.id ? 'Editar usuario' : 'Nuevo usuario') + '</h2>' +
      '<label class="f"><span>Nombre</span><input type="text" data-i="ue" data-k="nombre" maxlength="80" required autocomplete="off" value="' + h(u.nombre) + '"></label>' +
      '<div class="stack tight"><span class="lbl">Papel</span><div class="chips">' + [['portero', 'Portero'], ['visor', 'Visualizador'], ['admin', 'Administrador']].map(r => '<button type="button" class="chip' + (u.rol === r[0] ? ' on' : '') + '" aria-pressed="' + (u.rol === r[0]) + '" data-a="ue-rol" data-v="' + r[0] + '">' + r[1] + '</button>').join('') + '</div><span class="hint">' + ({ portero: 'Registra entradas y salidas en el portón.', visor: 'Ve todo (base viva, historial y fotos), no registra nada. Es el papel de los directores.', admin: 'Ve todo y además carga usuarios, chapas y parámetros. No registra entradas ni salidas.' })[u.rol] + '</span></div>' +
      (u.rol === 'portero' ? '<label class="f"><span>Portón habitual</span><select data-i="ue" data-k="porton"><option value="">Lo elige en el teléfono</option>' + D.config.portones.map(p => '<option' + (u.porton === p ? ' selected' : '') + '>' + h(p) + '</option>').join('') + '</select></label>' : '') +
      '<label class="f"><span>Teléfono con WhatsApp</span><input type="tel" data-i="ue" data-k="telefono" autocomplete="off" placeholder="0975 123456 o +55 67 99999 9999" value="' + h(u.telefono) + '"><span class="hint">Vacío = no recibe avisos. Antes de cargarlo, confirme que la persona acepta recibirlos.</span></label>' +
      '<div class="stack tight"><span class="lbl">Sus estancias</span><label class="check"><input type="checkbox" data-a="ue-est" data-v="*"' + (todas ? ' checked' : '') + '> Todas las estancias</label>' + (todas ? '' : D.config.estancias.map(e => '<label class="check"><input type="checkbox" data-a="ue-est" data-v="' + h(e) + '"' + (u.estancias.indexOf(e) >= 0 ? ' checked' : '') + '> ' + h(e) + '</label>').join('')) + '<span class="hint">Define de qué estancias recibe los avisos de ingresos, salidas, tiempo límite y novedades.</span></div>' +
      '<div class="stack tight"><span class="lbl">Qué avisos recibe por WhatsApp</span>' + TIPOS_AVISO.map(t => '<label class="check" style="align-items:flex-start"><input type="checkbox" data-a="ue-aviso" data-v="' + t[0] + '"' + (avisosLista(u.avisos).indexOf(t[0]) >= 0 ? ' checked' : '') + '><span><b>' + h(t[1]) + '</b><br><span class="hint">' + h(t[2]) + '</span></span></label>').join('') + '<span class="hint">' + (u.telefono ? 'Sin ninguno marcado, no recibe avisos.' : 'Cargue el teléfono para que reciba los avisos marcados.') + ' Además, cada tipo tiene que estar encendido en Más › Tiempos límite, alta seguridad y avisos.</span></div>' +
      '<div class="row nw"><label class="f"><span>Idioma de los avisos</span><select data-i="ue" data-k="idioma"><option value="es"' + (u.idioma === 'es' ? ' selected' : '') + '>Español</option><option value="pt_BR"' + (u.idioma === 'pt_BR' ? ' selected' : '') + '>Portugués</option></select></label></div>' +
      '<label class="f"><span>Nota (opcional)</span><input type="text" data-i="ue" data-k="nota" maxlength="200" value="' + h(u.nota || '') + '"></label>' +
      (u.id ? '<label class="check"><input type="checkbox" data-a="ue-activo"' + (u.activo ? ' checked' : '') + '> Usuario activo (sin la marca, su código deja de funcionar)</label>' : '') +
      '<div id="ue-error" role="alert"></div><button type="submit" class="btn primary big">' + (u.id ? 'Guardar' : 'Crear y generar el código') + '</button>' +
      (u.id ? '<button type="button" class="btn" data-a="ue-token">Generar un código nuevo</button><p class="hint">Código actual: termina en <b class="mono">' + h(u.token_pista || '····') + '</b>. Al generar uno nuevo, el anterior deja de funcionar.' + (u.ultimo_acceso ? ' Último ingreso: ' + h(String(u.ultimo_acceso).slice(0, 16).replace('T', ' ')) + '.' : ' Todavía no entró.') + '</p>' : '') + '</form>';
  }
};
INP.ue = el => { UE[el.dataset.k] = el.value; };
ACC['ue-rol'] = el => { UE.rol = el.dataset.v; pintar(true); };
ACC['ue-est'] = el => { const v = el.dataset.v; if (v === '*') UE.estancias = el.checked ? ['*'] : []; else { UE.estancias = UE.estancias.filter(x => x !== v && x !== '*'); if (el.checked) UE.estancias.push(v); } pintar(true); };
ACC['ue-activo'] = el => { UE.activo = el.checked; };
ACC['ue-aviso'] = el => { const l = avisosLista(UE.avisos).filter(x => x !== el.dataset.v); if (el.checked) l.push(el.dataset.v); UE.avisos = TIPOS_AVISO.map(t => t[0]).filter(t => l.indexOf(t) >= 0); };
async function guardarUsuario(nuevoToken) {
  const err = $('#ue-error'); err.innerHTML = '';
  try { const r = await pedir({ accion: 'usuario_guardar', usuario: UE, nuevo_token: !!nuevoToken }); US = r.usuarios; const u = US.filter(x => x.id === r.id)[0]; if (u) UE = JSON.parse(JSON.stringify(u));
    if (r.token) { volver(); mostrarToken(u, r.token, r.enlace); } else { toast('Guardado'); volver(); } }
  catch (e) { err.innerHTML = '<div class="card bad"><div class="aviso">' + h(e.message) + '</div></div>'; }
}
ACC['us-guardar'] = () => guardarUsuario(false);
ACC['ue-token'] = async () => { if (await confirmar('¿Generar un código nuevo para ' + UE.nombre + '? El código actual deja de funcionar en el momento.', 'Generar')) guardarUsuario(true); };
let tokenVisto = null;
function mostrarToken(u, token, enlace) {
  tokenVisto = { texto: 'Portería (Arroyito / Azotey). Hola ' + u.nombre + ': este es su código de acceso personal al app: ' + token + '\nPara entrar directo: ' + enlace + '\nNo lo comparta.', token: token };
  modal('<div class="stack"><h2>Código de ' + h(u.nombre) + '</h2><p class="hint">Se muestra <b>solo esta vez</b>: el servidor no lo guarda en claro. Entréguelo a la persona; si se pierde, se genera otro.</p><div class="token">' + h(token) + '</div><button type="button" class="btn primary" data-a="tok-compartir">Enviar por WhatsApp u otro medio</button><button type="button" class="btn" data-a="tok-copiar">Copiar el código y el enlace</button><button type="button" class="btn" data-a="cerrar-modal">Listo</button></div>');
}
ACC['tok-copiar'] = async () => { try { await navigator.clipboard.writeText(tokenVisto.texto); toast('Copiado'); } catch (e) { toast('No se pudo copiar: anótelo a mano'); } };
ACC['tok-compartir'] = async () => { if (navigator.share) { try { await navigator.share({ text: tokenVisto.texto }); } catch (e) {} } else ACC['tok-copiar'](); };

/* ---------- chapas: periódicos (pasan sin verificación) y en observación ---------- */
const CH_VACIA = () => ({ chapa: '', tipo: 'periodico', vehiculo: '', categoria: 'Funcionario', otra: '', titular: '', estancia: '', plazo: 'sin', hasta: '', nota: '', editando: false });
let CH = CH_VACIA();
const plazoTxt = c => !c.hasta ? 'sin plazo' : vigente(c) ? 'hasta el ' + fmtFecha(c.hasta) : 'venció el ' + fmtFecha(c.hasta);
VISTAS.chapas = {
  html: () => {
    const cats = D.config.categorias || ['Director', 'Funcionario', 'Otro']; const per = CH.tipo === 'periodico';
    const fila = c => '<div class="item conacc" style="cursor:default"><span class="placa">' + h(fmtChapa(c.chapa)) + '</span>' + banderaChapa(c.chapa) + '<div class="gr"><b>' + h(c.titular || (c.tipo === 'periodico' ? c.categoria || 'Periódico' : 'En observación')) + '</b><span>' + (c.tipo === 'periodico' ? h([c.estancia, plazoTxt(c)].filter(Boolean).join(' · ')) : h(c.nota || '')) + '</span></div>' + (c.tipo === 'periodico' && !vigente(c) ? '<span class="tag bad">Vencido</span>' : '') + '<div class="acc"><button type="button" class="btn small" data-a="ch-editar" data-chapa="' + h(c.chapa) + '">Editar</button><button type="button" class="btn small danger" data-a="ch-borrar" data-chapa="' + h(c.chapa) + '">Quitar</button></div></div>';
    const pers = D.chapas.filter(c => c.tipo === 'periodico'), obs = D.chapas.filter(c => c.tipo === 'observado');
    const grupos = Array.from(new Set(pers.map(c => c.categoria || 'Otro'))).sort((a, b) => (cats.indexOf(a) < 0 ? 99 : cats.indexOf(a)) - (cats.indexOf(b) < 0 ? 99 : cats.indexOf(b)) || a.localeCompare(b));
    return '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>Periódicos y chapas en observación</h2><p class="hint">Un periódico pasa sin cargar datos. Hay dos tipos: los <b>directores</b> pasan con solo escribir la chapa; <b>todos los demás</b> (funcionarios, proveedores, vecinos…) sacan además la foto del baúl abierto en cada entrada y salida cuando van en auto o camioneta y la foto del baúl está encendida. Puede valer sin plazo o hasta una fecha.</p>' +
      '<form class="card stack" id="ch-form" data-s="ch-guardar"><h3>' + (CH.editando ? 'Editar ' + h(fmtChapa(CH.chapa)) : 'Agregar una chapa') + '</h3>' +
      (CH.editando ? '' : '<label class="f"><span>Chapa</span><input type="text" class="chapa" style="font-size:24px;min-height:56px" data-i="ch" data-k="chapa" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="AAAA 123" value="' + h(fmtChapa(CH.chapa)) + '"></label>') +
      '<div class="chips"><button type="button" class="chip' + (per ? ' on' : '') + '" aria-pressed="' + per + '" data-a="ch-tipo" data-v="periodico">Periódico: pasa sin verificación</button><button type="button" class="chip' + (!per ? ' on' : '') + '" aria-pressed="' + !per + '" data-a="ch-tipo" data-v="observado">En observación: avisa</button></div>' +
      (per ? '<div class="stack tight"><span class="lbl">Categoría</span><div class="chips">' + cats.map(c => '<button type="button" class="chip sm' + (CH.categoria === c ? ' on' : '') + '" aria-pressed="' + (CH.categoria === c) + '" data-a="ch-cat" data-v="' + h(c) + '">' + h(c) + '</button>').join('') + '</div>' + '<span class="hint">' + (CH.categoria === 'Director' ? 'Director: pasa con solo la chapa, sin foto del baúl.' : 'Foto del baúl abierto en cada entrada y salida si va en auto o camioneta (cuando la foto del baúl está encendida).') + '</span>' + (CH.categoria === 'Otro' ? '<input type="text" data-i="ch" data-k="otra" maxlength="40" placeholder="Qué categoría (contratista, veterinario…)" aria-label="Nombre de la categoría" value="' + h(CH.otra) + '">' : '') + '</div>' +
        '<div class="stack tight"><span class="lbl">Vehículo</span><div class="chips">' + [['auto', 'Auto'], ['camioneta', 'Camioneta'], ['camion', 'Camión'], ['moto', 'Moto'], ['otro', 'Otro']].map(t => '<button type="button" class="chip sm' + (CH.vehiculo === t[0] ? ' on' : '') + '" aria-pressed="' + (CH.vehiculo === t[0]) + '" data-a="ch-veh" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' + (CH.vehiculo ? '' : '<span class="hint">Si no lo elige, el portero lo pregunta la primera vez que pasa.</span>') + '</div>' +
        '<label class="f"><span>De quién es</span><input type="text" data-i="ch" data-k="titular" maxlength="80" autocomplete="off" autocapitalize="words" value="' + h(CH.titular) + '"></label>' +
        '<label class="f"><span>Estancia (opcional)</span><select data-i="ch" data-k="estancia"><option value="">Sin estancia fija</option>' + D.config.estancias.map(e => '<option' + (CH.estancia === e ? ' selected' : '') + '>' + h(e) + '</option>').join('') + '</select></label>' +
        '<div class="stack tight"><span class="lbl">¿Por cuánto tiempo vale?</span><div class="chips"><button type="button" class="chip' + (CH.plazo === 'sin' ? ' on' : '') + '" aria-pressed="' + (CH.plazo === 'sin') + '" data-a="ch-plazo" data-v="sin">Sin plazo</button><button type="button" class="chip' + (CH.plazo === 'hasta' ? ' on' : '') + '" aria-pressed="' + (CH.plazo === 'hasta') + '" data-a="ch-plazo" data-v="hasta">Hasta una fecha</button></div>' +
        (CH.plazo === 'hasta' ? '<div class="row nw"><input type="date" data-i="ch" data-k="hasta" aria-label="Vale hasta" min="' + fmtDia(ahora()) + '" value="' + h(CH.hasta) + '"><button type="button" class="chip sm" data-a="ch-dias" data-d="30" style="flex:0 0 auto">30 días</button><button type="button" class="chip sm" data-a="ch-dias" data-d="90" style="flex:0 0 auto">90 días</button></div><span class="hint">Pasado ese día deja de pasar solo y vuelve a registrarse como cualquier vehículo.</span>' : '') + '</div>'
        : '<label class="f"><span>Por qué está en observación</span><input type="text" data-i="ch" data-k="nota" maxlength="120" value="' + h(CH.nota) + '"></label>') +
      '<div id="ch-error" role="alert"></div><div class="row nw"><button type="submit" class="btn primary">' + (CH.editando ? 'Guardar' : 'Agregar') + '</button>' + (CH.editando ? '<button type="button" class="btn" data-a="ch-cancelar">Cancelar</button>' : '') + '</div></form>' +
      '<h3>Periódicos (' + pers.length + ')</h3>' + (pers.length ? grupos.map(g => '<p class="lbl" style="margin-top:4px">' + h(g) + '</p><div class="card lista">' + pers.filter(c => (c.categoria || 'Otro') === g).map(fila).join('') + '</div>').join('') : '<p class="hint">Ninguno.</p>') +
      '<h3>En observación (' + obs.length + ')</h3>' + (obs.length ? '<div class="card lista">' + obs.map(fila).join('') + '</div>' : '<p class="hint">Ninguna. Una chapa en observación muestra un aviso rojo al portero y avisa a los directores cuando ingresa.</p>') + '</div>';
  },
  alCambiar: () => { if (!document.activeElement || !document.activeElement.matches('input, select')) pintar(true); }
};
INP.ch = el => { CH[el.dataset.k] = el.dataset.k === 'chapa' ? normChapa(el.value) : el.value; };
ACC['ch-tipo'] = el => { CH.tipo = el.dataset.v; pintar(true); };
ACC['ch-cat'] = el => { CH.categoria = el.dataset.v; pintar(true); };
ACC['ch-veh'] = el => { CH.vehiculo = CH.vehiculo === el.dataset.v ? '' : el.dataset.v; pintar(true); };
ACC['ch-plazo'] = el => { CH.plazo = el.dataset.v; pintar(true); };
ACC['ch-dias'] = el => { CH.hasta = fmtDia(ahora() + Number(el.dataset.d) * 86400000); pintar(true); };
ACC['ch-cancelar'] = () => { CH = CH_VACIA(); pintar(true); };
ACC['ch-editar'] = el => { const c = D.chapas.filter(x => x.chapa === el.dataset.chapa)[0]; if (!c) return; const cats = D.config.categorias || []; const enLista = cats.indexOf(c.categoria) >= 0;
  CH = { chapa: c.chapa, tipo: c.tipo === 'observado' ? 'observado' : 'periodico', vehiculo: c.vehiculo || '', categoria: !c.categoria ? 'Funcionario' : enLista ? c.categoria : 'Otro', otra: enLista ? '' : c.categoria || '', titular: c.titular || '', estancia: c.estancia || '', plazo: c.hasta ? 'hasta' : 'sin', hasta: c.hasta && vigente(c) ? c.hasta : '', nota: c.nota || '', editando: true };
  pintar(); const f = $('#ch-form'); if (f) f.scrollIntoView({ block: 'start' }); };
ACC['ch-guardar'] = async () => {
  const err = $('#ch-error'); err.innerHTML = ''; const falla = t => { err.innerHTML = '<div class="card bad"><div class="aviso">' + h(t) + '</div></div>'; };
  const per = CH.tipo === 'periodico'; if (per && CH.plazo === 'hasta' && !CH.hasta) return falla('Elija hasta qué fecha vale, o marque «Sin plazo».');
  try { const r = await pedir({ accion: 'chapa_guardar', chapa: CH.chapa, tipo: CH.tipo, categoria: per ? (CH.categoria === 'Otro' ? CH.otra.trim() || 'Otro' : CH.categoria) : '', titular: per ? CH.titular : '', estancia: per ? CH.estancia : '', vehiculo: per ? CH.vehiculo : '', hasta: per && CH.plazo === 'hasta' ? CH.hasta : '', nota: per ? '' : CH.nota });
    const editaba = CH.editando; CH = Object.assign(CH_VACIA(), { tipo: CH.tipo, categoria: CH.categoria }); aplicarEstado(r); toast(editaba ? 'Guardado' : 'Chapa agregada'); pintar(true); }
  catch (e) { falla(e.message); }
};
ACC['ch-borrar'] = async el => { if (!(await confirmar('¿Quitar la chapa ' + fmtChapa(el.dataset.chapa) + ' de la lista?', 'Quitar'))) return; try { aplicarEstado(await pedir({ accion: 'chapa_borrar', chapa: el.dataset.chapa })); toast('Chapa quitada'); pintar(true); } catch (e) { toast(e.message); } };

/* ---------- parámetros ---------- */
const PARAMS = [['retencion_ci_dias', 'Guardar las fotos de cédulas', 'días', '0 = no se borran nunca. Con un número, se borran solas pasado ese plazo.']];
const AVISOS = [['aviso_ingresos', 'Ingreso a una estancia', 'A los directores de esa estancia, cada vez que alguien entra con destino a ella.'], ['aviso_paso', 'De paso con demora', 'A todos, cuando un vehículo de paso supera el límite.'], ['aviso_novedades', 'Novedades', 'Tiempo límite superado, personas que no coinciden en la salida, salida sin entrada, chapa en observación.'], ['aviso_salidas', 'Cada salida', 'A los directores de la estancia, también cuando el vehículo sale.']];
VISTAS.parametros = {
  html: () => { const p = D.params.todos || {}; const si = v => /^(si|sí|true|1)$/i.test(String(v));
    const fase = si(p.fase_implementacion === undefined ? 'si' : p.fase_implementacion);
    const restr = si(p.modo_restricto); const baul = p.baul_obligatorio === undefined || p.baul_obligatorio === '' ? true : si(p.baul_obligatorio); const lims = D.params.limites || {};
    return '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>Tiempos límite, alta seguridad y avisos</h2>' +
      '<h3>Alta seguridad</h3><p class="hint">Dos llaves independientes: se puede encender una, la otra o las dos.</p>' +
      '<div class="card stack tight' + (restr ? ' bad' : '') + '"><label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="modo_restricto"' + (restr ? ' checked' : '') + '><span><b>Cédula de todos los del vehículo' + (restr ? ': encendida' : ': apagada') + '</b><br><span class="hint">Encendida: a la entrada y a la salida el portero fotografía la cédula de <b>todas</b> las personas que van en el vehículo, no solo la del conductor (si alguien no tiene documento, la foto del rostro). No vale para los periódicos.</span></span></label></div>' +
      '<div class="card stack tight' + (baul ? ' bad' : '') + '"><label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="baul_obligatorio"' + (baul ? ' checked' : '') + '><span><b>Foto del baúl a la entrada y a la salida' + (baul ? ': encendida' : ': apagada') + '</b><br><span class="hint">Encendida: foto del baúl abierto (o de la carga) a la entrada y a la salida de todo <b>auto o camioneta</b>, incluidos los periódicos, menos los <b>directores</b>. No se pide a camiones, motos, bicicletas, a pie ni máquinas. Cuando un auto o camioneta supera su tiempo límite, la foto del baúl se pide igual, por protocolo.</span></span></label></div>' +
      '<div class="card stack tight' + (fase ? ' warn' : '') + '"><label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="fase_implementacion"' + (fase ? ' checked' : '') + '><span><b>Fase de implementación' + (fase ? ': encendida' : ': apagada') + '</b><br><span class="hint">Encendida: se puede registrar la salida de un vehículo que no tiene entrada, o la entrada de uno que figuraba adentro, sin que genere alerta ni aviso. Sirve mientras se empieza a usar el app. Apagada: cada uno de esos casos queda con alerta y se avisa a los directores.</span></span></label></div>' +
      '<h3>Revisión de registros por la IA</h3><div class="card stack tight">' +
        '<label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="revision_ia"' + (p.revision_ia === undefined || si(p.revision_ia) ? ' checked' : '') + '><span><b>Revisar cada hora</b><br><span class="hint">Busca entradas que siguen adentro pero que en realidad salieron: una salida registrada «sin entrada» con la chapa mal escrita, o la misma chapa o la misma cédula que volvió a entrar sin que se registrara la salida. La IA compara los dos registros.</span></span></label>' +
        '<label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="revision_ia_auto"' + (p.revision_ia_auto === undefined || si(p.revision_ia_auto) ? ' checked' : '') + '><span><b>Corregir sola cuando está segura</b><br><span class="hint">Une la salida suelta a su entrada o cierra la entrada (con la hora en que volvió a entrar como salida). Los casos dudosos quedan marcados «Revisar (IA)» con la sugerencia en la ficha, para que el administrador decida.</span></span></label>' +
        (verMin(D.sv, '1.22.0') ? '<label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="revision_fotos"' + (si(p.revision_fotos) ? ' checked' : '') + '><span><b>Comparar las fotos de los que no tienen chapa</b><br><span class="hint">Cada hora compara las motos: une la salida sin chapa con su entrada y cierra las que volvieron a entrar. Compara el vehículo, no la cara, y corrige solo cuando está segura.</span></span></label>' : '') +
        '<button type="button" class="btn" data-a="par-revisar-ia">Revisar ahora</button></div>' +
      PARAMS.map(x => '<form class="card stack tight" data-s="par-guardar" data-k="' + x[0] + '"><label class="f"><span>' + x[1] + ' (' + x[2] + ')</span><div class="row nw"><input type="number" inputmode="numeric" min="0" step="1" name="v" value="' + h(p[x[0]]) + '"><button type="submit" class="btn auto" style="flex:0 0 auto">Guardar</button></div><span class="hint">' + x[3] + '</span></label></form>').join('') +
      '<form class="card stack tight" data-s="par-limites"><h3>Tiempo límite (en horas)</h3><p class="hint">Se cargan en <b>horas</b>; se puede usar decimal (0,5 = media hora); 0 = sin límite. El camión tiene su propio límite, cualquiera sea el motivo; los demás vehículos se miden por el motivo de la visita. Cuando alguien supera su límite queda en alerta, se avisa a los directores de la estancia y, a la salida, el protocolo es obligatorio: cédula de todos, foto del frente del vehículo y, si es auto o camioneta, foto del baúl abierto.</p><p class="hint">Al guardar se vuelven a medir <b>todos los que están adentro</b> con los límites nuevos: se quita la alerta a los que ya no están pasados y se alerta (y avisa) a los que ahora sí lo están.</p>' +
      campoHoras('lc', 'Camión (cualquier motivo)', D.params.limite_camion_min === undefined ? 4320 : D.params.limite_camion_min) + campoHoras('lp', 'De paso (para salir por el otro portón)', D.params.limite_paso_min || 40, 'Pasado ese tiempo sin salir, se avisa a todos.') +
      MOTIVOS_LIMITE().map((m, i) => campoHoras('m' + i, m === 'Entrega o retiro de carga' ? m + ' (también descarga de materia prima fuera de camión)' : m, lims[m] || 0)).join('') + '<button type="submit" class="btn primary">Guardar los límites</button></form>' +
      '<h3>Avisos por WhatsApp</h3><div class="card stack tight">' + AVISOS.map(x => '<label class="check" style="align-items:flex-start"><input type="checkbox" data-a="par-aviso" data-k="' + x[0] + '"' + (si(p[x[0]]) ? ' checked' : '') + '><span><b>' + x[1] + '</b><br><span class="hint">' + x[2] + '</span></span></label>').join('') + '</div></div>'; }
};
ACC['par-revisar-ia'] = async el => {
  el.disabled = true; const t = el.textContent; el.innerHTML = '<span class="spin"></span> Revisando…';
  try { const r = await pedir({ accion: 'revision_ia' }); aplicarEstado(r); const x = r.revision || {};
    toast(x.revisados ? 'La IA revisó ' + x.revisados + ' caso(s): ' + [(x.unidas || 0) + ' salida(s) unidas', (x.cerradas || 0) + ' entrada(s) cerradas', (x.marcadas || 0) + ' marcada(s) para revisar'].join(', ') + '.' : 'No hay casos nuevos para revisar.', 7000); }
  catch (e) { toast(e.message, 5000); }
  el.disabled = false; el.textContent = t;
};
async function guardarParam(k, v) { try { aplicarEstado(await pedir({ accion: 'param_guardar', clave: k, valor: v })); toast('Guardado'); } catch (e) { toast(e.message, 5000); pintar(true); } }
ACC['par-guardar'] = f => guardarParam(f.dataset.k, f.elements.v.value);
ACC['par-aviso'] = async el => { await guardarParam(el.dataset.k, el.checked ? 'si' : 'no'); if (el.dataset.k === 'fase_implementacion' || el.dataset.k === 'modo_restricto' || el.dataset.k === 'baul_obligatorio') pintar(true); };
/* Límites: se cargan en horas (con decimales) y se guardan en minutos. */
const MOTIVOS_LIMITE = () => MOTIVOS().filter(m => m !== 'Descarga de materia prima');
const horasTxt = min => { const hs = (Number(min) || 0) / 60; return String(Math.round(hs * 100) / 100); };
const campoHoras = (n, et, min, ayuda) => '<label class="f"><span>' + h(et) + '</span><div class="row nw"><input type="text" inputmode="decimal" name="' + n + '" value="' + h(horasTxt(min)) + '" autocomplete="off"><span class="muted" style="flex:0 0 auto">horas</span></div>' + (ayuda ? '<span class="hint">' + ayuda + '</span>' : '') + '</label>';
const aMin = (v, et) => { const t = String(v || '').trim().replace(',', '.'); const n = t === '' ? 0 : Number(t); if (!isFinite(n) || n < 0) throw new Error('«' + et + '»: escriba las horas con números'); return Math.round(n * 60); };
ACC['par-limites'] = async f => {
  let cuerpo;
  try { const o = {}; MOTIVOS_LIMITE().forEach((m, i) => { o[m] = aMin(f.elements['m' + i].value, m); }); o['Descarga de materia prima'] = o['Entrega o retiro de carga'];
    cuerpo = { accion: 'limites_guardar', camion_min: aMin(f.elements.lc.value, 'Camión'), paso_min: aMin(f.elements.lp.value, 'De paso'), motivos: o };
    if (cuerpo.paso_min < 1) throw new Error('«De paso»: tiene que ser de al menos 1 minuto (0,02 horas)'); } catch (e) { return toast(e.message, 5000); }
  const b = $('button[type=submit]', f); if (b) b.disabled = true;
  try { const r = await pedir(cuerpo); aplicarEstado(r); const n = r.reevaluados || {}; toast('Límites guardados. Se reevaluaron los que están adentro' + (n.quitadas || n.nuevas ? ': ' + [n.quitadas ? n.quitadas + ' ya no están pasados' : '', n.nuevas ? n.nuevas + ' ahora superan su límite' : ''].filter(Boolean).join(', ') : '') + '.', 6000); }
  catch (e) { toast(e.message, 5000); }
  pintar(true);
};

/* ---------- WhatsApp ---------- */
let WA = null;
VISTAS.whatsapp = {
  html: () => { const w = WA; const si = (v, a, b) => '<span class="tag ' + (v ? 'ok' : 'bad') + '">' + (v ? a : b) + '</span>';
    return '<div class="stack"><button type="button" class="back" data-a="volver">← Volver</button><h2>WhatsApp y lectura por IA</h2>' + (!w ? '<div class="card" id="wa-carga"><span class="spin"></span> Consultando…</div>' :
      '<div class="card stack tight"><div>Envío de avisos: ' + si(w.activo, 'encendido', 'apagado (solo simula)') + '</div><div>Token de WhatsApp: ' + si(w.token, 'cargado', 'falta') + '</div><div>Modo de prueba: ' + (w.prueba ? '<span class="tag warn">todo va a un solo número</span>' : '<span class="tag ok">no</span>') + '</div><div>Lectura de chapa y cédula por IA: ' + si(w.ia, 'configurada', 'falta la clave') + '</div><p class="hint">Estas claves se cambian en el servidor (Propiedades del script), no desde el app. Servidor ' + h(w.version) + '.</p></div>' +
      '<h3>Modelos aprobados por la Meta</h3>' + (w.modelos ? (w.modelos.length ? '<table class="t"><tr><th>Modelo</th><th>Idioma</th><th>Estado</th></tr>' + w.modelos.map(m => '<tr><td>' + h(m.nombre) + '</td><td>' + h(m.idioma) + '</td><td>' + h(m.estado) + (m.motivo ? ' · ' + h(m.motivo) : '') + '</td></tr>').join('') + '</table>' : '<p class="hint">Todavía no se crearon: ejecute crearModelosWhatsApp en el servidor.</p>') : '<p class="hint">' + h(w.modelos_error || 'Sin token no se puede consultar.') + '</p>') +
      '<button type="button" class="btn" data-a="wa-prueba">Mandarme un mensaje de prueba</button><h3>Últimos avisos</h3>' + (w.ultimos.length ? '<table class="t"><tr><th>Fecha</th><th>Aviso</th><th>Para</th><th>Estado</th></tr>' + w.ultimos.map(x => '<tr><td class="mono">' + h(String(x.fecha).slice(5, 16).replace('T', ' ')) + '</td><td>' + h(x.evento) + '</td><td>' + h(x.para) + '</td><td>' + h(x.estado) + (x.error ? '<br><span class="small muted">' + h(x.error) + '</span>' : '') + '</td></tr>').join('') + '</table>' : '<p class="hint">Todavía no salió ninguno.</p>')) + '</div>'; },
  listo: async () => { try { WA = await pedir({ accion: 'whatsapp_estado', modelos: true }, { timeout: 40000 }); const v = vistaActual(); if (v && v.nombre === 'whatsapp' && !$('table.t') && $('#wa-carga')) pintar(); } catch (e) { const c = $('#wa-carga'); if (c) c.textContent = e.message; } }
};
ACC['wa-prueba'] = async el => { el.disabled = true; try { const r = await api({ accion: 'whatsapp_prueba' }); toast(r && r.ok ? 'Mensaje enviado: revise su WhatsApp' : 'No salió: ' + ((r && r.error) || 'sin respuesta'), 6000); } catch (e) { toast(e.message); } el.disabled = false; };

/* ================= actualización y arranque ================= */
let swReg = null, actPendiente = '';
const VISTAS_OCUPADAS = ['entrada', 'reingreso', 'salida', 'salidasin', 'sinchapa', 'usuario', 'escaner', 'perbaul', 'perseditar', 'credencial'];
async function aplicarActualizacion() {
  const v = vistaActual(); if (v && VISTAS_OCUPADAS.indexOf(v.nombre) >= 0) return; if ($('.modal') || camCerrar) return;
  try { sessionStorage.setItem('por.actualizado', actPendiente); } catch (e) {} try { if (swReg) await swReg.update(); } catch (e) {} location.reload();
}
async function buscarActualizacion(manual) {
  if (!navigator.onLine) { if (manual) toast('Sin señal'); return; }
  try { const r = await fetch('sw.js?v=' + Date.now(), { cache: 'no-store' }); if (r.ok) { const m = /APP_VERSION\s*=\s*'([^']+)'/.exec(await r.text()); if (m && m[1] !== APP_VERSION) { actPendiente = m[1]; aplicarActualizacion(); return; } } } catch (e) {}
  await leerConfig(); if (manual) toast('Ya tiene la última versión (' + APP_VERSION + ')');
}
ACC['actualizar-app'] = () => buscarActualizacion(true);
const URL_OK = u => /^https:\/\/\S+$/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u);
async function leerConfig() { if (YC) return; try { const r = await fetch('config.json?v=' + Date.now(), { cache: 'no-store' }); if (r.ok) { const c = await r.json(); if (c && c.endpoint && URL_OK(c.endpoint) && c.endpoint !== cfg.endpoint) { cfg.endpoint = c.endpoint; delete cfg.endpoint_manual; guardarCfg(); } } } catch (e) {} }
async function cargarCola() { try { cola = (await idb.todos('cola')).sort((a, b) => a.creado - b.creado); } catch (e) { cola = []; } serieDatos++; pintarRed(); }
setInterval(() => { buscarActualizacion(false); }, 15 * 60000);
setInterval(() => { if (actPendiente) aplicarActualizacion(); }, 20000);

async function iniciar() {
  document.documentElement.setAttribute('data-theme', cfg.tema === 'light' ? 'light' : 'dark');
  await leerConfig(); await cargarCola(); podarFotos(); abrirCaras();
  const u = new URL(location.href); const r = u.searchParams.get('r'); if (r && /^[A-Za-z0-9_-]{8,60}$/.test(r)) enlacePendiente = r;
  const mt = /[#&]t=([A-Za-z0-9-]{10,24})/.exec(location.hash || ''); let errorEnlace = '';
  if (mt || r) { try { history.replaceState({}, '', location.pathname); } catch (e) {} }
  if (mt && (!ses || ses.token.replace(/[^A-Za-z0-9]/g, '').toUpperCase() !== mt[1].replace(/-/g, '').toUpperCase())) {
    if (cola.length) toast('Hay registros sin enviar con la sesión actual: no se cambió de usuario', 6000);
    else { try { await entrarCon(mt[1]); } catch (e) { errorEnlace = e.message; } }
  }
  if (ses && ses.usuario && ses.usuario.rol) { irAlInicio(); sincronizar(true).then(() => enviarCola()); } else raiz('ingreso', { error: errorEnlace });
  try { history.replaceState({ n: 0 }, ''); } catch (e) {}
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => { swReg = reg; }).catch(() => {});
    let teniaControl = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!teniaControl) { teniaControl = true; return; } actPendiente = actPendiente || 'nueva'; aplicarActualizacion(); });
  }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  setTimeout(() => buscarActualizacion(false), 5000);
  { let v = null; try { v = sessionStorage.getItem('por.actualizado'); sessionStorage.removeItem('por.actualizado'); } catch (e) {} if (v) setTimeout(() => toast('App actualizado' + (v !== 'nueva' ? ' a la versión ' + APP_VERSION : '')), 800); }
}
window.__porteria = { get datos() { return D; }, get cola() { return cola; }, sincronizar: sincronizar, enviarCola: enviarCola, tictac: tictac, revisarAlertas: revisarAlertas, version: APP_VERSION };
iniciar();
})();

/* Aviso de la app oficial (16/12/2026): en Android, fuera del Ypoti Campo, invita a instalar la app de Google Play. */
(function () {
  try {
    if (window.ReactNativeWebView || window.YPOTI_CAMPO) return;
    if (!/Android/i.test(navigator.userAgent)) return;
    var k = 'ypoti.app_oficial.oculto';
    var o = Number(localStorage.getItem(k)) || 0;
    if (Date.now() - o < 12 * 3600 * 1000) return;
    var d = document.createElement('div');
    d.id = 'aviso-app-oficial';
    d.setAttribute('style', 'position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:2147483000;background:#0f3d24;color:#fff;border-radius:14px;padding:14px 14px 10px;font:15px/1.35 system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)');
    d.innerHTML = '<b style="font-size:16px">Ypoti Campo ya está en Google Play</b>' +
      '<div style="margin:6px 0 10px">Esta app web se reemplaza por la app oficial <b>Ypoti Campo</b>. Instálela y entre con el usuario y la contraseña que le mandamos por WhatsApp; después entra con la huella.</div>' +
      '<a href="https://play.google.com/store/apps/details?id=com.ypoti.campo" target="_blank" rel="noopener" style="display:block;text-align:center;background:#fff;color:#0f3d24;font-weight:700;border-radius:10px;padding:11px;text-decoration:none">Instalar desde Google Play</a>' +
      '<button type="button" style="display:block;width:100%;margin-top:6px;background:none;border:0;color:#cfe8d8;font:inherit;padding:6px">Más tarde</button>';
    d.querySelector('button').onclick = function () { try { localStorage.setItem(k, String(Date.now())); } catch (e) {} d.remove(); };
    var poner = function () { if (!document.getElementById('aviso-app-oficial')) document.body.appendChild(d); };
    if (document.body) poner(); else document.addEventListener('DOMContentLoaded', poner);
  } catch (e) {}
})();
