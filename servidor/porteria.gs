/**
 * Servidor del app "Portería" · portones Arroyito y Azotey (Google Apps Script) — versión 1.5.0
 * Estancias: Ypoti, Itavera y Guayevi (comparten los dos portones; el camino entre ellos es público).
 *
 * Es un proyecto SEPARADO de los otros apps (Registro de manejo, Orden de compra, Maquinaria): otro proyecto de
 * Apps Script, otra planilla y otra carpeta de Drive.
 *
 * Este archivo NO tiene ninguna clave ni ninguna chapa: puede estar en GitHub. Lo privado queda en
 * Configuración del proyecto › Propiedades del script:
 *   SECRETO            se crea solo (con él se guardan los tokens de acceso como HMAC; nunca el token en claro)
 *   CHAPAS_INICIALES   opcional, solo para la instalación: chapas periódicas (pasan sin verificación), separadas por coma
 *   ADMIN_NOMBRE       opcional, nombre del primer administrador (por defecto "Administrador")
 *   ANTHROPIC_API_KEY  para que la IA lea la chapa y la cédula en las fotos (opcional ANTHROPIC_MODEL)
 *   WHATSAPP_TOKEN     token del usuario del sistema «whatsapp-api» (el mismo número de los otros apps)
 *   WHATSAPP_PHONE_ID  identificador del número de WhatsApp (phone_number_id) · WHATSAPP_WABA_ID  identificador de la cuenta (WABA)
 *   WHATSAPP_ACTIVO    "si" = envía de verdad; cualquier otro valor = solo registra como "simulado"
 *   WHATSAPP_PRUEBA    si tiene un número, TODOS los avisos van solo a ese número
 *   APP_URL            opcional, dirección del app para el botón «Ver el registro» (por defecto CONFIG.APP_URL)
 *
 * Qué hace:
 *   1. Ingreso con un token personal (sirve de usuario y contraseña). Tres papeles: admin, portero y visor.
 *      Solo el portero registra entradas y salidas; solo el admin carga usuarios y chapas.
 *   2. Base viva (hoja 'vivo'): quién está adentro de los dos portones ahora y quién salió en las últimas 24 h.
 *      Historial completo en 'movimientos_AAAA' (una fila por visita: entrada y salida en la misma fila).
 *   3. Chapas periódicas (directores, funcionarios…: pasan sin verificación, con plazo o sin plazo) y chapas
 *      "en observación" (avisan al portero y a los directores).
 *   4. La IA lee la chapa en la foto del vehículo y los datos en la foto de la cédula; el portero verifica.
 *   5. Alertas: vehículo "de paso" que no sale en 40 minutos (parámetro), visita que supera el tiempo límite de su
 *      motivo (parámetro por motivo; a la salida exige el protocolo: cédula de todos, frente y baúl si es auto o camioneta),
 *      personas que no coinciden en la salida, salida sin entrada, chapa en observación.
 *      Modo restricto (parámetro): cédula de todos los ocupantes, a la entrada y a la salida.
 *   6. WhatsApp (modelos fijos aprobados por la Meta): ingreso a una estancia → directores de esa estancia;
 *      de paso con demora → todos. Cola en la hoja 'whatsapp'; nunca manda dos veces el mismo aviso.
 *
 * Instalación (primera vez):
 *   a) Proyecto nuevo en script.google.com, pegar este archivo, guardar. Zona horaria del proyecto: Asunción.
 *   b) Propiedades del script: CHAPAS_INICIALES (y las claves de la IA y de WhatsApp cuando las tenga).
 *   c) Ejecutar "instalar" y aceptar los permisos. Crea la carpeta, la planilla, los disparadores y el primer
 *      administrador. El TOKEN DEL ADMINISTRADOR aparece UNA sola vez en el registro de ejecución.
 *   d) Implementar › Nueva implementación › Aplicación web (Ejecutar como: Yo · Acceso: Cualquier persona).
 *      La URL /exec va en config.json del app.
 * Actualización: pegar el archivo nuevo, guardar, ejecutar "instalar" (agrega hojas y columnas nuevas sin tocar los
 *   datos) y Implementar › Administrar implementaciones › lápiz › Versión "Nueva versión" › Implementar.
 */
const VERSION = '1.23.0';
const CONFIG = {
  FOLDER_ID: '',           // vacío = se crea sola la carpeta CARPETA_NOMBRE en "Mi unidad" (el id queda en Propiedades)
  CARPETA_NOMBRE: 'Portería Arroyito-Azotey (base de datos)',
  SHEET_NAME: 'Portería (base de datos)',
  ZONA: 'America/Asuncion',
  APP_URL: 'https://lucasmoller9646.github.io/porteria/',
  ESTANCIAS: ['Ypoti', 'Itavera', 'Guayevi'],
  PASO: 'De paso',
  PORTONES: ['Arroyito', 'Azotey'],
  TIPOS: ['auto', 'camioneta', 'camion', 'moto', 'bicicleta', 'a_pie', 'maquinaria', 'otro'],
  CATEGORIAS: ['Director', 'Funcionario', 'Proveedor habitual', 'Vecino', 'Otro'],
  MOTIVOS: ['Trabajo', 'Proveedor o servicio', 'Descarga de materia prima', 'Entrega o retiro de carga', 'Visita', 'Paseo o conocer', 'Vecino', 'Otro'],
  WA: { api: 'v23.0' },   // el número (WHATSAPP_PHONE_ID) y la cuenta (WHATSAPP_WABA_ID) van en Propiedades del script
  IA_MODELO: 'claude-haiku-5-5',
  IA_MODELO_COMPARAR: 'claude-sonnet-5-6' // compara las fotos grandes al buscar a quien sale sin chapa (se cambia con ANTHROPIC_MODEL_COMPARAR)
};
const TIPO_TXT = { auto: 'Auto', camioneta: 'Camioneta', camion: 'Camión', moto: 'Moto', bicicleta: 'Bicicleta', a_pie: 'Persona a pie', maquinaria: 'Maquinaria agrícola', otro: 'Vehículo' };
// Las primeras columnas son las "livianas": el historial lee solo esas para filtrar y después trae las filas completas.
const COLS_MOV = ['id', 'estado', 'periodico', 'fecha', 'entrada_en', 'chapa', 'conductor_nombre', 'conductor_ci', 'destino', 'motivo', 'tipo',
  'entrada_porton', 'salida_porton', 'alertas', 'descripcion', 'sin_chapa', 'chapa_ia', 'motivo_detalle', 'ci_ia', 'sin_documento',
  'otras_personas', 'personas', 'carga', 'carga_detalle', 'entrada_ms', 'entrada_por', 'entrada_por_id', 'entrada_hora_tel', 'entrada_recibida_en',
  'foto_vehiculo', 'foto_ci', 'foto_carga', 'salida_en', 'salida_ms', 'salida_por', 'salida_por_id', 'personas_salida', 'salida_obs', 'revisado',
  'foto_salida', 'minutos', 'alerta_paso_en', 'anulado_por', 'anulado_motivo', 'actualizado_en', 'app_version', 'reingreso', 'foto_mini',
  'acompanantes', 'docs_salida', 'foto_baul', 'limite_min', 'protocolo', 'chapa_pais', 'chapa_corregida', 'ia_revision', 'foto_chapa', 'persona'];
const LIVIANAS = 14;
const CAB = {
  usuarios: ['id', 'nombre', 'rol', 'telefono', 'idioma', 'estancias', 'avisos', 'porton', 'token', 'token_hash', 'token_pista', 'activo', 'nota', 'creado_en', 'creado_por', 'ultimo_acceso'],
  vivo: COLS_MOV.concat(['mini', 'hoja', 'fila']),
  chapas: ['chapa', 'tipo', 'categoria', 'titular', 'estancia', 'hasta', 'nota', 'activo', 'agregado_por', 'agregado_en', 'vehiculo'],
  vehiculos: ['chapa', 'visitas', 'primera_vez', 'ultima_entrada', 'ultimo_destino', 'ultimo_motivo', 'ultimo_tipo', 'ultimo_conductor', 'ultima_ci', 'ultima_descripcion', 'ultimo_sentido', 'ultima_foto_ci',
    'ultimo_detalle', 'ultimas_otras', 'ultima_carga', 'ultima_carga_detalle', 'ultima_foto_mini', 'ultima_foto_vehiculo', 'ultima_ms', 'actualizado_ms', 'ultima_foto_chapa'],
  // Credenciales con QR (1.23): cada persona se registra sola y pasa como periódica cuando la autorizan. El código del QR no se guarda: sale del SECRETO.
  personas: ['id', 'estado', 'nombre', 'ci', 'estancia', 'cargo', 'telefono', 'tipo', 'chapa', 'descripcion', 'hasta', 'foto_rostro', 'foto_ci', 'foto_vehiculo', 'foto_mini', 'qr_v', 'codigo_hash', 'rid_hash', 'aviso',
    'creado_en', 'autorizado_por', 'autorizado_en', 'baja_por', 'baja_en', 'baja_ms', 'motivo', 'actualizado_ms'],
  parametros: ['clave', 'valor', 'descripcion'],
  whatsapp: ['fecha', 'mov_id', 'evento', 'clave', 'para', 'numero', 'idioma', 'modelo', 'vars', 'estado', 'intentos', 'wamid', 'error', 'enviado_en'],
  log: ['fecha', 'usuario_id', 'usuario', 'accion', 'ref', 'detalle', 'app_version']
};
const PARAMETROS_INICIALES = [
  ['fase_implementacion', 'si', 'Fase de implementación: una salida sin entrada (o una entrada de quien figuraba adentro) se registra sin alerta ni aviso'],
  ['modo_restricto', 'no', 'Alta seguridad · cédulas: a la entrada y a la salida se fotografía la cédula de TODOS los ocupantes (no solo del conductor)'],
  ['baul_obligatorio', 'si', 'Alta seguridad · baúl: foto del baúl abierto a la entrada y a la salida de autos y camionetas (menos los directores)'],
  ['limite_paso_min', '40', 'Minutos que tiene un vehículo "de paso" para salir antes de la alerta (en el app se carga en horas)'],
  ['limite_camion_min', '4320', 'Tiempo límite de un camión, cualquiera sea el motivo (minutos; en el app se carga en horas; 4320 = 72 horas)'],
  ['limites_motivo', JSON.stringify({ 'Trabajo': 720, 'Proveedor o servicio': 240, 'Descarga de materia prima': 180, 'Entrega o retiro de carga': 180, 'Visita': 480, 'Paseo o conocer': 240, 'Vecino': 720, 'Otro': 240 }), 'Tiempo límite (minutos) por motivo de la visita; 0 = sin límite. Al superarlo hay alerta y protocolo de salida'],
  ['aviso_ingresos', 'si', 'WhatsApp a los directores de la estancia cada vez que alguien ingresa con destino a ella'],
  ['aviso_paso', 'si', 'WhatsApp a todos cuando un vehículo de paso supera el límite'],
  ['aviso_novedades', 'si', 'WhatsApp por novedades: tiempo límite superado, personas que no coinciden, salida sin entrada, chapa en observación'],
  ['aviso_salidas', 'no', 'WhatsApp a los directores de la estancia también en cada salida'],
  ['registro_abierto', 'si', 'Autocadastro: el enlace para que los funcionarios carguen sus datos y saquen su credencial con QR está abierto'],
  ['retencion_ci_dias', '0', 'Días que se guardan las fotos de las cédulas (0 = no se borran)'],
  ['revision_ia', 'si', 'Revisión de registros por la IA cada hora: busca entradas sin salida que en realidad salieron (chapa mal escrita, salida suelta, la misma persona volvió a entrar)'],
  ['revision_fotos', 'no', 'Revisión por las fotos cada hora: une las salidas sin chapa con su entrada y cierra las motos sin chapa que volvieron a entrar'],
  ['revision_ia_auto', 'si', 'La revisión de la IA corrige sola los casos en que está segura; los dudosos quedan marcados para revisar']
];
const MODELOS = { ingreso: 'porteria_ingreso', alerta_paso: 'porteria_alerta_paso', novedad: 'porteria_novedad' };

/* ---------- entrada del app ---------- */
function doPost(e) {
  let b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'pedido inválido' }); }
  try { const r = despachar_(b); flushLog_(); return json_(r); }
  catch (err) {
    try { flushLog_(); } catch (e2) {}
    if (err && err.rechazo) return json_({ ok: false, error: err.message, sesion_invalida: !!err.sesion });
    console.error('porteria ' + (b && b.accion) + ': ' + (err && err.stack || err));
    return json_({ ok: false, interno: true, error: 'error del servidor: ' + (err && err.message || err) });
  }
}
function doGet() { return ContentService.createTextOutput('Servidor de la portería listo (v' + VERSION + ')'); }
function despachar_(b) {
  const a = String(b.accion || '');
  if (a === 'ping') return { ok: true, v: VERSION, hora: Date.now() };
  if (a === 'sso') return ssoYpotiCampo_(b);
  if (/^registro_(info|foto|enviar|estado)$/.test(a)) return registroPublico_(a, b); // página de autocadastro: sin sesión, con la clave del enlace
  const u = sesion_(b);
  switch (a) {
    case 'entrar': return entrar_(u, b);
    case 'sync': return estado_(u, b, false);
    case 'ia_foto': return iaFoto_(u, b);
    case 'buscar_sin_chapa': return buscarSinChapa_(u, b);
    case 'entrada': return entrada_(u, b);
    case 'salida': return salida_(u, b);
    case 'paso_periodico': return pasoPeriodico_(u, b);
    case 'periodico_corregir': return periodicoCorregir_(u, b);
    case 'paso_persona': return pasoPersona_(u, b);
    case 'persona_no_es': return personaNoEs_(u, b);
    case 'persona_vehiculo': return personaVehiculo_(u, b);
    case 'fotos': return fotos_(u, b);
    case 'persona': return personaGestion_(u, b);
    case 'credencial': return credencial_(u, b);
    case 'registro_enlace': return registroEnlace_(u, b);
    case 'chapa_corregir': return chapaCorregir_(u, b);
    case 'vehiculo': return vehiculo_(u, b);
    case 'historial': return historial_(u, b);
    case 'mov': return movUno_(u, b);
    case 'foto': return foto_(u, b);
    case 'panel': return panel_(u, b);
    case 'anular': return anular_(u, b);
    case 'cerrar': return cerrar_(u, b);
    case 'cerrar_lote': return cerrarLote_(u, b);
    case 'revision_ia': return revisionIAAhora_(u, b);
    case 'usuarios_lista': return usuariosLista_(u);
    case 'usuario_guardar': return usuarioGuardar_(u, b);
    case 'chapa_guardar': return chapaGuardar_(u, b);
    case 'chapa_borrar': return chapaBorrar_(u, b);
    case 'param_guardar': return paramGuardar_(u, b);
    case 'limites_guardar': return limitesGuardar_(u, b);
    case 'whatsapp_estado': return whatsappEstado_(u, b);
    case 'whatsapp_prueba': return whatsappPrueba_(u, b);
  }
  throw rechazo_('acción desconocida: ' + a);
}

/* ---------- utilidades ---------- */
let SS_ = null, LOG_ = [], PROPS_ = null; const HOJAS_ = {}, CABS_ = {}, TABLAS_ = {};
function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) { if (!PROPS_) PROPS_ = props_().getProperties(); const v = PROPS_[k]; return v === undefined || v === null ? '' : String(v); }
function setProp_(k, v) { props_().setProperty(k, String(v)); if (PROPS_) PROPS_[k] = String(v); }
function cache_() { try { return CacheService.getScriptCache(); } catch (e) { return null; } }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function rechazo_(msg, sesion) { const e = new Error(msg); e.rechazo = true; if (sesion) e.sesion = true; return e; }
function exigir_(cond, msg) { if (!cond) throw rechazo_(msg); }
function txt_(v, max) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max || 300); }
function si_(v) { const s = String(v === undefined || v === null ? '' : v).toLowerCase().trim(); return s === 'si' || s === 'sí' || s === 'true' || s === '1' || s === 'x'; }
function lista_(v) { return (Array.isArray(v) ? v : String(v === undefined || v === null ? '' : v).split(/[|,;]/)).map(x => String(x).trim()).filter(Boolean); }
function ent_(v, def) { const s = String(v === undefined || v === null ? '' : v).trim().replace(',', '.'); if (s === '') return def; const n = Math.round(Number(s)); return isFinite(n) ? n : def; }
function idValido_(id) { return /^[A-Za-z0-9_-]{8,60}$/.test(String(id || '')); }
function nuevoId_(pref) { return pref + Utilities.getUuid().replace(/-/g, '').slice(0, 14); }
function hex_(bytes) { return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function iso_(ms) { return Utilities.formatDate(new Date(Number(ms)), CONFIG.ZONA, "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function dia_(ms) { return Utilities.formatDate(new Date(Number(ms)), CONFIG.ZONA, 'yyyy-MM-dd'); }
function diaHora_(ms) { return Utilities.formatDate(new Date(Number(ms)), CONFIG.ZONA, 'dd/MM HH:mm'); }
function normChapa_(s) { return String(s === undefined || s === null ? '' : s).toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 12); }
/** Moto paraguaya (Mercosur): «ACDB804» y «804ACDB» son la misma placa (letras arriba, números abajo); se comparan así. */
function canonChapa_(c) { c = normChapa_(c); const m = /^(\d{3})([A-Z]{4})$/.exec(c); return m ? m[2] + m[1] : c; }
function mismaChapa_(a, b) { return !!a && !!b && canonChapa_(a) === canonChapa_(b); }
function fmtChapa_(c) { c = String(c || ''); let m = /^([A-Z]{3,4})(\d{3})$/.exec(c) || /^(\d{3})([A-Z]{4})$/.exec(c); return m ? m[1] + ' ' + m[2] : c; }
function duracionTxt_(min) { min = Math.max(0, Math.round(min)); const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60; return (d ? d + ' d ' : '') + (d || h ? h + ' h ' : '') + m + ' min'; }
function telefono_(v) {
  let d = String(v === undefined || v === null ? '' : v).replace(/\D/g, ''); if (!d) return '';
  if (/^5950\d{9}$/.test(d)) d = '595' + d.slice(4);
  else if (/^0\d{9}$/.test(d)) d = '595' + d.slice(1);
  else if (/^9\d{8}$/.test(d)) d = '595' + d;
  return d;
}
function conCandado_(fn) { const lock = LockService.getScriptLock(); lock.waitLock(25000); try { return fn(); } finally { try { SpreadsheetApp.flush(); } catch (e) {} lock.releaseLock(); } }

/* ---------- planilla ---------- */
function carpeta_() {
  let id = CONFIG.FOLDER_ID || prop_('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const it = DriveApp.getFoldersByName(CONFIG.CARPETA_NOMBRE); const c = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.CARPETA_NOMBRE);
  setProp_('FOLDER_ID', c.getId()); return c;
}
const SUBS_ = {};
function subcarpeta_(padre, nombre) { const k = padre.getId() + '/' + nombre; if (SUBS_[k]) return SUBS_[k]; const it = padre.getFoldersByName(nombre); return SUBS_[k] = it.hasNext() ? it.next() : padre.createFolder(nombre); }
function planilla_() {
  if (SS_) return SS_;
  const id = prop_('SHEET_ID');
  if (id) { SS_ = SpreadsheetApp.openById(id); return SS_; }
  const ss = SpreadsheetApp.create(CONFIG.SHEET_NAME);
  try { const f = DriveApp.getFileById(ss.getId()); f.moveTo(carpeta_()); } catch (e) {}
  try { ss.setSpreadsheetTimeZone(CONFIG.ZONA); } catch (e) {}
  setProp_('SHEET_ID', ss.getId()); SS_ = ss; return ss;
}
function cabDe_(nombre) { return CAB[nombre] || (/^movimientos_\d{4}$/.test(nombre) ? COLS_MOV : null); }
function hoja_(nombre) {
  if (HOJAS_[nombre]) return HOJAS_[nombre];
  const ss = planilla_(); let h = ss.getSheetByName(nombre); const esperada = cabDe_(nombre);
  if (!h) {
    exigir_(esperada, 'hoja desconocida: ' + nombre);
    h = ss.insertSheet(nombre);
    h.getRange(1, 1, h.getMaxRows(), Math.max(h.getMaxColumns(), esperada.length)).setNumberFormat('@');
    h.getRange(1, 1, 1, esperada.length).setValues([esperada]).setFontWeight('bold'); h.setFrozenRows(1);
    CABS_[nombre] = esperada.slice();
  } else {
    const n = h.getLastColumn(); let cab = n ? h.getRange(1, 1, 1, n).getValues()[0].map(x => String(x).trim()) : [];
    const faltan = (esperada || []).filter(k => cab.indexOf(k) < 0);
    if (faltan.length) { h.getRange(1, cab.length + 1, 1, faltan.length).setNumberFormat('@').setValues([faltan]).setFontWeight('bold'); cab = cab.concat(faltan); }
    CABS_[nombre] = cab;
  }
  HOJAS_[nombre] = h; return h;
}
function cab_(nombre) { hoja_(nombre); return CABS_[nombre]; }
function valor_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, CONFIG.ZONA, "yyyy-MM-dd'T'HH:mm:ssXXX");
  return String(v);
}
function celda_(v) { return v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)); }
function leer_(nombre) {
  if (TABLAS_[nombre]) return TABLAS_[nombre];
  const h = hoja_(nombre), cab = cab_(nombre), n = h.getLastRow(), filas = [];
  if (n > 1) h.getRange(2, 1, n - 1, cab.length).getValues().forEach((r, i) => { const o = { _fila: i + 2 }; for (let j = 0; j < cab.length; j++) o[cab[j]] = valor_(r[j]); filas.push(o); });
  return TABLAS_[nombre] = { filas: filas };
}
function agregar_(nombre, o) {
  const h = hoja_(nombre), cab = cab_(nombre), fila = h.getLastRow() + 1;
  h.getRange(fila, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(k => celda_(o[k]))]);
  const c = Object.assign({}, o, { _fila: fila }); if (TABLAS_[nombre]) TABLAS_[nombre].filas.push(c); return fila;
}
function escribir_(nombre, o) { const h = hoja_(nombre), cab = cab_(nombre); h.getRange(o._fila, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(k => celda_(o[k]))]); }
function borrar_(nombre, filas) { const h = hoja_(nombre); filas.slice().sort((a, b) => b - a).forEach(f => h.deleteRow(f)); delete TABLAS_[nombre]; }
function filaDe_(nombre, fila) { const h = hoja_(nombre), cab = cab_(nombre); if (fila < 2 || fila > h.getLastRow()) return null; const r = h.getRange(fila, 1, 1, cab.length).getValues()[0]; const o = { _fila: fila }; cab.forEach((k, j) => o[k] = valor_(r[j])); return o; }
function log_(u, accion, ref, detalle, appv) { LOG_.push({ fecha: iso_(Date.now()), usuario_id: u ? u.id : '', usuario: u ? u.nombre : '', accion: accion, ref: ref || '', detalle: txt_(detalle, 500), app_version: appv || '' }); }
function flushLog_() { if (!LOG_.length) return; const l = LOG_; LOG_ = []; const h = hoja_('log'), cab = cab_('log'), fila = h.getLastRow() + 1; h.getRange(fila, 1, l.length, cab.length).setNumberFormat('@').setValues(l.map(o => cab.map(k => celda_(o[k])))); }
function parametros_() { const o = {}; PARAMETROS_INICIALES.forEach(p => o[p[0]] = p[1]); leer_('parametros').filas.forEach(f => { if (f.clave) o[f.clave] = f.valor; }); return o; }
function limitePaso_() { const n = ent_(parametros_().limite_paso_min, 40); return n > 0 ? n : 40; }
function limites_(p) { let o = {}; try { o = JSON.parse((p || parametros_()).limites_motivo || '{}') || {}; } catch (e) { o = {}; } const r = {}; CONFIG.MOTIVOS.forEach(m => { const n = ent_(o[m], 0); r[m] = n > 0 ? n : 0; }); return r; }
/** Minutos que puede estar adentro según a qué vino (0 = sin límite). Los periódicos no tienen límite. */
/** Motivos con límite propio: la descarga de materia prima la hacen camiones (límite del camión); en otro vehículo usa el de "Entrega o retiro de carga". */
const MOTIVO_LIMITE_ = m => m === 'Descarga de materia prima' ? 'Entrega o retiro de carga' : m;
const MOTIVOS_LIMITE_ = () => CONFIG.MOTIVOS.filter(m => MOTIVO_LIMITE_(m) === m);
function limiteCamion_(p) { const n = ent_((p || parametros_()).limite_camion_min, 4320); return n >= 0 ? n : 4320; }
/** Minutos de límite de un registro: de paso; camión (cualquier motivo); si no, según el motivo. Se calcula siempre con los límites vigentes. */
function limiteMov_(v, p) { p = p || parametros_(); if (si_(v.periodico) || !Number(v.entrada_ms)) return 0; if (v.destino === CONFIG.PASO) return limitePaso_(); if (v.tipo === 'camion') return limiteCamion_(p); return limites_(p)[MOTIVO_LIMITE_(v.motivo)] || 0; }
function rev_() { return prop_('REV') || '0'; }
function subirRev_() { const r = String(Date.now()); setProp_('REV', r); return r; }

/* ---------- tokens y sesión ---------- */
function secreto_() { let s = prop_('SECRETO'); if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); setProp_('SECRETO', s); } return s; }
function normToken_(t) { return String(t === undefined || t === null ? '' : t).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function hashToken_(t) { return hex_(Utilities.computeHmacSha256Signature('token|' + normToken_(t), secreto_())); }
function tokenNuevo_() {
  // 12 caracteres sin los que se confunden (0/O, 1/I): 32^12 combinaciones. Se muestra una sola vez; se guarda solo el HMAC.
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + '|' + Utilities.getUuid() + '|' + Date.now() + '|' + Math.random());
  let s = ''; for (let i = 0; i < 12; i++) s += A[(bytes[i] & 255) % 32];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
}
function usuarios_() {
  const c = cache_(); const hit = c && c.get('usuarios');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  const us = leer_('usuarios').filas.map(f => ({ id: f.id, nombre: f.nombre, rol: f.rol, telefono: f.telefono, idioma: f.idioma || 'es', estancias: f.estancias, avisos: f.avisos, porton: f.porton, token_hash: f.token_hash, activo: f.activo }));
  if (c) try { c.put('usuarios', JSON.stringify(us), 600); } catch (e) {}
  return us;
}
function olvidarUsuarios_() { const c = cache_(); if (c) try { c.remove('usuarios'); } catch (e) {} }
function sesion_(b) {
  const t = normToken_(b.token);
  if (t.length < 10) throw rechazo_('Falta el código de acceso', true);
  const h = hashToken_(t); const u = usuarios_().filter(x => si_(x.activo) && (x.token_hash === h || (t.indexOf('YC') === 0 && t === tokenYpotiCampo_(x.id))))[0];
  if (!u) { Utilities.sleep(400); throw rechazo_('Código de acceso inválido o dado de baja', true); }
  return u;
}
/* ---------- entrada con la cuenta del Ypoti Campo (1.19.0) ----------
 * El app Ypoti Campo manda su sesión de Supabase; el servidor confirma con
 * public.mi_vinculo qué usuario de la portería es esa cuenta y devuelve un
 * código de acceso propio de la cuenta ("YC…", derivado del SECRETO del
 * servidor: no se guarda y no cambia el código que la persona ya tenía).
 * Dar de baja al usuario (activo = no) corta también este código. */
const YPOTI_CAMPO = { url: 'https://qrzziubrtdvlblukdtff.supabase.co', llave: 'sb_publishable_yDiUWnCQEVYmBfjIH-xQjQ_GNDwVV37' };
function vinculoYpotiCampo_(token, modulo) {
  const t = String(token || ''); if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) return null;
  const r = UrlFetchApp.fetch(YPOTI_CAMPO.url + '/rest/v1/rpc/mi_vinculo', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: YPOTI_CAMPO.llave, Authorization: 'Bearer ' + t }, payload: JSON.stringify({ p_modulo: modulo }) });
  if (r.getResponseCode() !== 200) return null;
  let j = null; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  return j && j.legado_id ? j : null;
}
function tokenYpotiCampo_(id) { return 'YC' + hex_(Utilities.computeHmacSha256Signature('ypoti-campo|' + String(id), secreto_())).slice(0, 30).toUpperCase(); }
function ssoYpotiCampo_(b) {
  const v = vinculoYpotiCampo_(b.ypoti_token, 'porteria');
  if (!v) throw rechazo_('Su cuenta de Ypoti Campo no está vinculada a la portería', true);
  const u = usuarios_().filter(x => x.id === String(v.legado_id) && si_(x.activo))[0];
  if (!u) throw rechazo_('No se encontró su usuario de la portería o está dado de baja', true);
  log_(u, 'sso', '', txt_(b.disp, 40), b.appv);
  return { ok: true, v: VERSION, token: tokenYpotiCampo_(u.id), usuario: pub_(u) };
}
function pub_(u) { return { id: u.id, nombre: u.nombre, rol: u.rol, porton: u.porton || '', estancias: lista_(u.estancias), idioma: u.idioma || 'es' }; }
function esAdmin_(u) { return u.rol === 'admin'; }
function exigirPortero_(u) { exigir_(u.rol === 'portero', 'Solo el portero de guardia puede registrar entradas y salidas'); }
function exigirAdmin_(u) { exigir_(esAdmin_(u), 'Solo el administrador puede hacer esto'); }
function entrar_(u, b) {
  const f = leer_('usuarios').filas.filter(x => x.id === u.id)[0];
  if (f) { f.ultimo_acceso = iso_(Date.now()); escribir_('usuarios', f); }
  log_(u, 'entrar', '', txt_(b.disp, 40), b.appv);
  return estado_(u, b, true);
}

/* ---------- base viva ---------- */
function vivoPub_(f) { const o = {}; COLS_MOV.forEach(k => o[k] = f[k]); o.entrada_ms = Number(f.entrada_ms) || 0; o.salida_ms = Number(f.salida_ms) || 0; if (f.estado === 'adentro' && f.mini) o.mini = f.mini; return o; }
function estado_(u, b, forzar) {
  const rev = rev_(); const base = { ok: true, v: VERSION, hora: Date.now(), usuario: pub_(u), rev: rev };
  if (!forzar && String(b.rev || '') === rev) { base.igual = true; return base; }
  base.vivo = leer_('vivo').filas.map(vivoPub_);
  base.chapas = u.rol === 'visor' ? [] : leer_('chapas').filas.filter(c => si_(c.activo)).map(c => ({ chapa: c.chapa, tipo: c.tipo, categoria: c.categoria, titular: c.titular, estancia: c.estancia, hasta: String(c.hasta || '').slice(0, 10), nota: c.nota, vehiculo: c.vehiculo || '' }));
  const p = parametros_(); base.params = { limite_paso_min: limitePaso_(), limite_camion_min: limiteCamion_(p), limites: limites_(p), modo_restricto: si_(p.modo_restricto), baul_obligatorio: p.baul_obligatorio === undefined || p.baul_obligatorio === '' ? true : si_(p.baul_obligatorio), fase_implementacion: si_(p.fase_implementacion), todos: esAdmin_(u) ? p : undefined };
  base.config = { estancias: CONFIG.ESTANCIAS, paso: CONFIG.PASO, portones: CONFIG.PORTONES, categorias: CONFIG.CATEGORIAS, motivos: CONFIG.MOTIVOS, hoy: dia_(Date.now()), ia: !!prop_('ANTHROPIC_API_KEY') };
  // Vehículos conocidos: el teléfono guarda el índice y decide solo, sin esperar al servidor. Va solo lo que cambió desde la última vez.
  base.per = personasPub_(u, Number(b.pd) || 0);
  if (u.rol === 'portero') { const vd = Number(b.vd) || 0; base.veh = leer_('vehiculos').filas.filter(x => (Number(x.actualizado_ms) || 1) > vd).sort((a, c) => (Number(c.actualizado_ms) || 1) - (Number(a.actualizado_ms) || 1)).slice(0, 3000).map(vehPub_); }
  return base;
}
function vehPub_(x) { return { c: x.chapa, n: ent_(x.visitas, 0), t: x.ultimo_tipo, d: x.ultima_descripcion, de: x.ultimo_destino, m: x.ultimo_motivo, md: x.ultimo_detalle || '', cn: x.ultimo_conductor, ci: x.ultima_ci, o: ent_(x.ultimas_otras, 0), ca: x.ultima_carga || '', cd: x.ultima_carga_detalle || '', fc: x.ultima_foto_ci || '', fm: x.ultima_foto_mini || '', fv: x.ultima_foto_vehiculo || '', e: Number(x.ultima_ms) || 0, ue: x.ultima_entrada, am: Number(x.actualizado_ms) || 1 }; }
function abiertoPorChapa_(chapa) { if (!chapa) return null; return leer_('vivo').filas.filter(f => f.estado === 'adentro' && mismaChapa_(f.chapa, chapa))[0] || null; }
function vivoPorId_(id) { return leer_('vivo').filas.filter(f => f.id === id)[0] || null; }
function hojaMov_(ms) { return 'movimientos_' + Utilities.formatDate(new Date(Number(ms)), CONFIG.ZONA, 'yyyy'); }
function guardarMov_(v) {
  // v es la fila de 'vivo' (con hoja y fila del historial). Reescribe la fila del historial y la de vivo.
  v.actualizado_en = iso_(Date.now());
  let f = v.hoja && Number(v.fila) ? filaDe_(v.hoja, Number(v.fila)) : null;
  if (!f || f.id !== v.id) { const r = buscarMov_(v.id); f = r ? r.fila : null; if (r) { v.hoja = r.hoja; v.fila = String(r.fila._fila); } }
  if (f) { const o = { _fila: f._fila }; COLS_MOV.forEach(k => o[k] = v[k]); escribir_(v.hoja, o); }
  if (v._fila) escribir_('vivo', v);
}
function hojasMov_() { return planilla_().getSheets().map(h => h.getName()).filter(n => /^movimientos_\d{4}$/.test(n)).sort().reverse(); }
function buscarMov_(id) {
  const hs = hojasMov_();
  for (let i = 0; i < hs.length; i++) {
    const h = hoja_(hs[i]), cab = cab_(hs[i]), n = h.getLastRow(), c = cab.indexOf('id') + 1; if (n < 2 || !c) continue;
    const ids = h.getRange(2, c, n - 1, 1).getValues();
    for (let j = ids.length - 1; j >= 0; j--) if (String(ids[j][0]) === id) return { hoja: hs[i], fila: filaDe_(hs[i], j + 2) };
  }
  return null;
}
function purgarVivo_() {
  const limite = Date.now() - 24 * 3600000;
  const viejas = leer_('vivo').filas.filter(f => f.estado !== 'adentro' && (Number(f.salida_ms) || Number(f.entrada_ms) || 0) < limite).map(f => f._fila);
  if (viejas.length) borrar_('vivo', viejas);
}
function proxPaso_() {
  const p = parametros_(); let prox = 0;
  leer_('vivo').filas.forEach(f => { if (f.estado === 'adentro' && !f.alerta_paso_en) { const lim = limiteMov_(f, p); if (!lim) return; const t = Number(f.entrada_ms) + lim * 60000; if (!prox || t < prox) prox = t; } });
  setProp_('PROX_PASO', prox ? String(prox) : '');
}
function horaTel_(b) {
  // Hora del hecho según el teléfono, corregida por la diferencia de reloj con el servidor (sirve también para lo cargado sin señal).
  const ahora = Date.now(); let t = Number(b.hora_tel_ms) || 0; const env = Number(b.enviado_ms) || 0;
  if (!t) return ahora;
  if (env) { const dif = ahora - env; if (Math.abs(dif) > 90000) t += dif; }
  if (t > ahora) t = ahora; if (t < ahora - 7 * 86400000) t = ahora;
  return t;
}
function vigente_(c) { const h = String(c.hasta || '').slice(0, 10); return c.tipo !== 'periodico' || !h || h >= dia_(Date.now()); }
/** Chapa en la lista (periódica u observada). Una periódica con el plazo vencido deja de valer: pasa a registrarse como cualquier vehículo. */
function chapaLista_(chapa) { if (!chapa) return null; return leer_('chapas').filas.filter(c => mismaChapa_(c.chapa, chapa) && si_(c.activo) && vigente_(c))[0] || null; }
function agregarAlerta_(v, a) { const l = lista_(v.alertas); if (l.indexOf(a) < 0) l.push(a); v.alertas = l.join(','); }

/* ---------- fotos ---------- */
function guardarFoto_(movId, clase, dataUrl) {
  const m = /^data:(image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  exigir_(m && m[2].length < 4000000, 'foto inválida o demasiado grande');
  exigir_(idValido_(movId) && /^(chapa|vehiculo|ci|carga|salida|mini|baul|rostro|per(ci|rostro|vehiculo|mini)|s?doc\d{1,2})$/.test(clase), 'foto sin referencia');
  const ahora = Date.now(); const dir = subcarpeta_(subcarpeta_(subcarpeta_(carpeta_(), 'fotos'), Utilities.formatDate(new Date(ahora), CONFIG.ZONA, 'yyyy-MM')), Utilities.formatDate(new Date(ahora), CONFIG.ZONA, 'dd'));
  const f = dir.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), 'image/jpeg', 'por_' + movId + '_' + clase + '.jpg'));
  f.setDescription('porteria'); return f.getId();
}
function fotoDe_(mov, fotos, clase) {
  // El app manda el id de la foto ya subida (ia_foto) o la foto misma (cuando se cargó sin señal).
  const id = String(mov['foto_' + clase] || '');
  if (/^[A-Za-z0-9_-]{15,80}$/.test(id)) return id;
  if (fotos && fotos[clase]) return guardarFoto_(mov.id, clase, fotos[clase]);
  return '';
}
function foto_(u, b) {
  const id = String(b.id || ''); exigir_(/^[A-Za-z0-9_-]{15,80}$/.test(id), 'foto desconocida');
  let f; try { f = DriveApp.getFileById(id); } catch (e) { throw rechazo_('la foto ya no está disponible'); }
  exigir_(f.getDescription() === 'porteria' && !f.isTrashed(), 'la foto ya no está disponible');
  return { ok: true, id: id, imagen: 'data:image/jpeg;base64,' + Utilities.base64Encode(f.getBlob().getBytes()) };
}

/** Varias fotos chicas juntas: las caras de las credenciales, para que el teléfono del portero las tenga guardadas. */
function fotos_(u, b) { const r = {}; lista_(b.ids).slice(0, 12).forEach(id => { try { r[id] = foto_(u, { id: id }).imagen; } catch (e) { r[id] = ''; } }); return { ok: true, fotos: r }; }

/* ---------- IA: lee la chapa y la cédula ---------- */
const PAISES_CHAPA = ['PY', 'BR', 'AR', 'UY', 'BO', 'CL', 'PE', 'CO', 'EC', 'VE', 'MX', 'otro'];
const IA_PROMPT = {
  chapa: 'La foto la sacó el portero de una estancia en Paraguay, DE CERCA, a la CHAPA (matrícula, patente) de un vehículo que entra. Revise primero si de verdad es una chapa y si se lee: "foto_ok" en false si no se ve ninguna chapa (el vehículo entero de lejos, de costado o de atrás sin chapa, una persona, un documento, el piso), si la chapa está cortada, tapada, muy oscura, movida o con reflejos que no dejan leer; "problema" con qué está mal en pocas palabras (vacío si está bien). Lea la chapa: letras y números sin espacios. Formatos habituales: Paraguay Mercosur 4 letras + 3 números (AAAA 123), Paraguay anterior 3 letras + 3 números (ABC 123), motos 3 números + 4 letras o 4 letras arriba y 3 números abajo; Brasil ABC1D23 o ABC1234; Argentina AB 123 CD o ABC 123. Si no se lee con seguridad, no invente: deje vacío. Diga de qué país es (PY, BR, AR, UY, BO, CL, PE, CO, EC, VE, MX; "otro" si es de otro país; "ninguno" si no hay chapa). Responda SOLO con JSON: {"foto_ok": true | false, "problema": "", "chapa": "", "pais": "", "confianza": "alta" | "media" | "baja"}',
  carga: 'La foto la sacó el portero de una estancia en Paraguay para mostrar la CARGA que lleva un vehículo (camión, moto, auto, camioneta, tractor) o una persona: la caja o la carrocería del camión, la carga tapada con lona, bolsas, una mochila o un bolso abierto, herramientas, animales. Revise si la foto sirve para ver qué lleva: sirve si se ve la carga o el lugar donde va (aunque esté tapada con lona: eso es lo normal en un camión). NO sirve si no se ve ninguna carga ni dónde va (solo una persona, el piso, el cielo), o si está tan oscura, movida o lejana que no se distingue nada. Responda SOLO con JSON: {"foto_ok": true | false, "problema": "si no sirve, en pocas palabras qué está mal; vacío si está bien", "contenido": "qué carga se ve, en pocas palabras"}',
  baul: 'La foto la sacó el portero de una estancia en Paraguay para mostrar el BAÚL ABIERTO de un auto o la CAJA de una camioneta (o la carga que lleva), para ver qué entra o sale. Revise si la foto sirve para eso: tiene que verse el baúl abierto o la caja por dentro (vacíos o con lo que llevan) y con luz suficiente para distinguir lo que hay. NO sirve si muestra el baúl cerrado, el vehículo de lejos, el frente o el costado, una persona, el piso, o si está muy oscura, movida o tapada. Responda SOLO con JSON: {"foto_ok": true | false, "problema": "si no sirve, en pocas palabras qué está mal (ej.: el baúl está cerrado; no se ve el interior; muy oscura); vacío si está bien", "contenido": "qué se ve adentro, en pocas palabras (ej.: vacío; bolsas; herramientas)"}',
  frente: 'La foto la sacó el portero de una estancia en Paraguay a un vehículo que SALE: tiene que verse el FRENTE del vehículo con la chapa y, si se puede, las personas adentro. Revise si sirve: NO sirve si no se ve el vehículo, si está de atrás o de costado sin la chapa, si está muy oscura, movida o tapada. Responda SOLO con JSON: {"foto_ok": true | false, "problema": "si no sirve, qué está mal en pocas palabras; vacío si está bien", "contenido": "qué vehículo se ve, en pocas palabras"}',
  rostro: 'La foto la sacó el portero de una estancia en Paraguay a una persona que NO presentó documento: tiene que verse la CARA de una persona, de frente, reconocible. NO sirve si no hay una cara, si está de espaldas o muy de costado, tapada (casco, barbijo, lentes oscuros), muy oscura o movida. Responda SOLO con JSON: {"foto_ok": true | false, "problema": "si no sirve, qué está mal en pocas palabras; vacío si está bien", "contenido": "breve descripción"}',
  vehiculo: 'Revise primero si la foto sirve para registrar quién entra: "foto_ok" en false si no se ve un vehículo ni una persona, si está muy oscura, movida o tapada, o si el vehículo está tan lejos o tan de costado que no se lo puede identificar; "problema" con qué está mal (vacío si está bien). No marque la foto como mala solo porque la chapa no se lee: la chapa tiene su propia foto de cerca. La foto fue tomada en la portería de una estancia en Paraguay y muestra un vehículo (auto, camioneta, camión, moto, bicicleta, tractor) o una persona a pie que quiere pasar. Lea la chapa (matrícula). Formatos habituales: Paraguay Mercosur 4 letras + 3 números (AAAA 123), Paraguay anterior 3 letras + 3 números (ABC 123), motos 3 números + 4 letras (123 AAAA); también puede ser de Brasil (ABC1D23 o ABC1234) o de Argentina (AB 123 CD). Si la chapa no se ve o no se lee con seguridad, no invente: use null. Diga también de qué país es la chapa (código de dos letras: PY, BR, AR, UY, BO, CL, PE, CO, EC, VE, MX; "otro" si es de otro país; "ninguno" si no hay chapa o no se ve): las chapas del Mercosur traen el nombre del país y la bandera; las antiguas, el nombre del país o de la ciudad o el departamento. Cuente las personas que se ven dentro o sobre el vehículo. Responda SOLO con JSON, sin texto alrededor: {"chapa": "letras y números sin espacios ni guiones, o null", "tipo": "auto" | "camioneta" | "camion" | "moto" | "bicicleta" | "a_pie" | "tractor" | "otro", "descripcion": "marca, modelo y color en pocas palabras", "personas_visibles": número o null, "confianza": "alta" | "media" | "baja", "foto_ok": true | false, "problema": "vacío si la foto sirve"}',
  ci: 'Revise primero si la foto es de un documento de identidad (cédula, licencia o pasaporte) y si se lee: "foto_ok" en false si no es un documento, si está cortado, muy movido, oscuro o con reflejos que no dejan leer, y "problema" con qué está mal. La foto muestra un documento de identidad presentado en una portería (normalmente la cédula de identidad civil de Paraguay; puede ser de otro país, una licencia de conducir o un pasaporte). Transcriba exactamente lo impreso, sin corregir ni completar. Si un dato no se lee con seguridad, use null. Responda SOLO con JSON, sin texto alrededor: {"tipo_documento": "cedula_py" | "cedula_extranjera" | "licencia" | "pasaporte" | "otro", "numero": "número del documento, sin puntos ni espacios", "nombres": "nombres", "apellidos": "apellidos", "nacimiento": "AAAA-MM-DD o null", "vencimiento": "AAAA-MM-DD o null", "confianza": "alta" | "media" | "baja", "foto_ok": true | false, "problema": "vacío si la foto sirve"}'
};
IA_PROMPT.selfie = 'La foto se la sacó la propia persona para su credencial de ingreso a una estancia en Paraguay. Revise solo si sirve como foto de credencial: tiene que verse UNA cara, de frente, reconocible, con buena luz. NO sirve si no hay cara, si hay más de una persona en primer plano, si está de costado, tapada (casco, barbijo, lentes oscuros, gorra que tapa los ojos), muy oscura, movida, muy lejos, o si es la foto de otra foto, de un documento o de una pantalla. No diga quién es ni describa rasgos personales. Responda SOLO con JSON: {"foto_ok": true | false, "problema": "si no sirve, qué está mal en pocas palabras; vacío si está bien", "contenido": ""}';
const IA_REV_ = { type: 'object', additionalProperties: false, required: ['foto_ok', 'problema', 'contenido'], properties: { foto_ok: { type: 'boolean' }, problema: { type: 'string' }, contenido: { type: 'string' } } };
const IA_ESQUEMA = {
  baul: IA_REV_, frente: IA_REV_, rostro: IA_REV_, selfie: IA_REV_, carga: IA_REV_,
  chapa: { type: 'object', additionalProperties: false, required: ['foto_ok', 'problema', 'chapa', 'pais', 'confianza'], properties: { foto_ok: { type: 'boolean' }, problema: { type: 'string' }, chapa: { type: 'string', description: 'letras y números sin espacios; vacío si no se lee con seguridad' }, pais: { type: 'string', enum: ['PY', 'BR', 'AR', 'UY', 'BO', 'CL', 'PE', 'CO', 'EC', 'VE', 'MX', 'otro', 'ninguno'] }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] } } },
  vehiculo: { type: 'object', additionalProperties: false, required: ['chapa', 'pais', 'tipo', 'descripcion', 'personas_visibles', 'confianza', 'foto_ok', 'problema'], properties: { foto_ok: { type: 'boolean' }, problema: { type: 'string' }, chapa: { type: 'string', description: 'letras y números sin espacios; vacío si no se lee con seguridad' }, pais: { type: 'string', enum: ['PY', 'BR', 'AR', 'UY', 'BO', 'CL', 'PE', 'CO', 'EC', 'VE', 'MX', 'otro', 'ninguno'], description: 'país de la chapa' }, tipo: { type: 'string', enum: ['auto', 'camioneta', 'camion', 'moto', 'bicicleta', 'a_pie', 'tractor', 'otro'] }, descripcion: { type: 'string' }, personas_visibles: { type: 'integer', description: '-1 si no se puede contar' }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] } } },
  ci: { type: 'object', additionalProperties: false, required: ['tipo_documento', 'numero', 'nombres', 'apellidos', 'nacimiento', 'vencimiento', 'confianza', 'foto_ok', 'problema'], properties: { foto_ok: { type: 'boolean' }, problema: { type: 'string' }, tipo_documento: { type: 'string', enum: ['cedula_py', 'cedula_extranjera', 'licencia', 'pasaporte', 'otro'] }, numero: { type: 'string' }, nombres: { type: 'string' }, apellidos: { type: 'string' }, nacimiento: { type: 'string', description: 'AAAA-MM-DD o vacío' }, vencimiento: { type: 'string', description: 'AAAA-MM-DD o vacío' }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] } } }
};
/** Pide la lectura a la IA. Devuelve { o: objeto leído | null, error: texto | '', crudo }.
 *  El modelo por defecto piensa antes de responder y ese razonamiento cuenta dentro de max_tokens: con un tope chico la
 *  respuesta llegaba vacía. Por eso el tope es amplio, se pide esfuerzo bajo y la respuesta sale con formato JSON fijo.
 *  Si el modelo configurado no acepta alguna de esas opciones (HTTP 400), se reintenta sin ella. */
/** Pregunta de texto a la IA con respuesta en JSON de esquema fijo (misma lógica de reintento que la lectura de fotos). */
function iaTexto_(texto, esquema) { return iaContenido_([{ type: 'text', text: texto }], esquema); }
/** Igual, con contenido armado por quien llama (texto e imágenes) y el modelo que se pida. */
function iaContenido_(contenido, esquema, modelo) {
  const key = prop_('ANTHROPIC_API_KEY'); if (!key) return { o: null, error: 'falta ANTHROPIC_API_KEY' };
  const base = { model: modelo || prop_('ANTHROPIC_MODEL') || CONFIG.IA_MODELO, max_tokens: 4096, messages: [{ role: 'user', content: contenido }] };
  const formato = { type: 'json_schema', schema: esquema }; const variantes = [{ output_config: { effort: 'low', format: formato } }, { output_config: { format: formato } }, {}];
  let ultimo = '';
  for (let i = 0; i < variantes.length; i++) {
    let res; try { res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(Object.assign({}, base, variantes[i])), muteHttpExceptions: true }); } catch (e) { return { o: null, error: 'sin conexión con la IA' }; }
    const code = res.getResponseCode(); const txt = res.getContentText(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    if (code === 400 && i < variantes.length - 1) { ultimo = 'la IA respondió 400'; continue; }
    if (code !== 200) return { o: null, error: 'la IA respondió ' + code };
    const t = ((j && j.content) || []).map(c => c.type === 'text' ? c.text || '' : '').join(''); const m = /\{[\s\S]*\}/.exec(t); let o = null; try { o = m ? JSON.parse(m[0]) : null; } catch (e) {}
    return o ? { o: o, error: '' } : { o: null, error: 'la IA no devolvió datos' };
  }
  return { o: null, error: ultimo || 'la IA no respondió' };
}
function iaLeer_(tipo, data) {
  const key = prop_('ANTHROPIC_API_KEY'); if (!key) return { o: null, error: 'falta ANTHROPIC_API_KEY' };
  const base = { model: prop_('ANTHROPIC_MODEL') || CONFIG.IA_MODELO, max_tokens: 4096, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: data } }, { type: 'text', text: IA_PROMPT[tipo] + ' Si un dato de texto no se lee, déjelo vacío. La foto puede estar girada o tomada de noche.' }] }] };
  const formato = { type: 'json_schema', schema: IA_ESQUEMA[tipo] };
  const variantes = [{ output_config: { effort: 'low', format: formato } }, { output_config: { format: formato } }, {}];
  let ultimo = '';
  for (let i = 0; i < variantes.length; i++) {
    let res; try { res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(Object.assign({}, base, variantes[i])), muteHttpExceptions: true }); } catch (e) { return { o: null, error: 'sin conexión con la IA' }; }
    const code = res.getResponseCode(); const txt = res.getContentText(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    if (code === 400 && i < variantes.length - 1) { ultimo = 'la IA respondió 400: ' + txt_(j && j.error && j.error.message, 160); continue; }
    if (code !== 200) return { o: null, error: 'la IA respondió ' + code + (j && j.error && j.error.message ? ': ' + txt_(j.error.message, 160) : ''), crudo: txt.slice(0, 600) };
    const t = ((j && j.content) || []).map(c => c.type === 'text' ? c.text || '' : '').join('');
    const m = /\{[\s\S]*\}/.exec(t); let o = null; try { o = m ? JSON.parse(m[0]) : null; } catch (e) { o = null; }
    if (!o) return { o: null, error: 'la IA no devolvió datos' + (j && j.stop_reason ? ' (' + j.stop_reason + ')' : ''), crudo: txt.slice(0, 600) };
    return { o: o, error: '' };
  }
  return { o: null, error: ultimo || 'la IA no respondió' };
}
function iaFoto_(u, b) {
  exigirPortero_(u);
  const clase = String(b.clase || ''); const fotoId = guardarFoto_(String(b.mov_id || ''), clase, b.imagen);
  const r = { ok: true, foto: fotoId, clase: clase, ia: false, lectura: null };
  // vehículo y cédula: se leen los datos; baúl, frente y rostro: solo se revisa que la foto sirva. En todas, la IA dice si la foto está bien sacada.
  // La foto de la carga se juzga como baúl (tiene que estar abierto) solo en auto o camioneta cuando el baúl es obligatorio; en camión, moto u otros vale la carga tapada o el bolso.
  const tipo = clase === 'chapa' ? 'chapa' : clase === 'vehiculo' ? 'vehiculo' : clase === 'rostro' || si_(b.rostro) ? 'rostro' : /^(ci|s?doc\d+)$/.test(clase) ? 'ci' : clase === 'baul' ? 'baul' : clase === 'carga' ? (si_(b.baul) && TIENE_BAUL_[b.tipo] ? 'baul' : 'carga') : clase === 'salida' ? 'frente' : '';
  if (!tipo || !prop_('ANTHROPIC_API_KEY')) return r;
  const x = iaLeer_(tipo, String(b.imagen).replace(/^data:image\/jpeg;base64,/, ''));
  if (!x.o) { r.ia_error = x.error; console.error('porteria ia_foto ' + clase + ': ' + x.error + (x.crudo ? ' · ' + x.crudo : '')); return r; }
  r.ia = true; const o = x.o;
  r.revision = { ok: o.foto_ok !== false, problema: o.foto_ok === false ? txt_(o.problema, 140) || 'la foto no sirve' : '', contenido: txt_(o.contenido, 100) };
  if (tipo === 'baul' || tipo === 'frente' || tipo === 'rostro' || tipo === 'carga') return r;
  const conf = ['alta', 'media', 'baja'].indexOf(o.confianza) >= 0 ? o.confianza : 'media'; const nulo = v => v === null || v === undefined || /^(null|ninguno|no se lee|n\/a)$/i.test(String(v).trim()) ? '' : v;
  if (tipo === 'chapa') { r.lectura = { chapa: normChapa_(nulo(o.chapa)), pais: PAISES_CHAPA.indexOf(o.pais) >= 0 ? o.pais : '', confianza: conf }; return r; }
  if (tipo === 'vehiculo') { const pv = ent_(o.personas_visibles, null); r.lectura = { chapa: normChapa_(nulo(o.chapa)), tipo: o.tipo === 'tractor' ? 'maquinaria' : CONFIG.TIPOS.indexOf(o.tipo) >= 0 ? o.tipo : '', descripcion: txt_(nulo(o.descripcion), 80), personas_visibles: pv !== null && pv >= 0 ? pv : null, pais: PAISES_CHAPA.indexOf(o.pais) >= 0 ? o.pais : '', confianza: conf }; }
  else r.lectura = { tipo_documento: txt_(o.tipo_documento, 30), numero: String(nulo(o.numero)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), nombres: txt_(nulo(o.nombres), 80), apellidos: txt_(nulo(o.apellidos), 80), nacimiento: /^\d{4}-\d{2}-\d{2}$/.test(String(o.nacimiento)) ? o.nacimiento : '', vencimiento: /^\d{4}-\d{2}-\d{2}$/.test(String(o.vencimiento)) ? o.vencimiento : '', confianza: conf };
  return r;
}
/** Para ejecutar desde el editor: lee con la IA la última foto de vehículo y la última cédula guardadas, y muestra el resultado o el error completo. */
function probarIA() {
  if (!prop_('ANTHROPIC_API_KEY')) { console.log('FALTA ANTHROPIC_API_KEY en Propiedades del script.'); return; }
  console.log('Modelo: ' + (prop_('ANTHROPIC_MODEL') || CONFIG.IA_MODELO));
  [['vehiculo', '_vehiculo.jpg'], ['ci', '_ci.jpg']].forEach(par => {
    const it = DriveApp.searchFiles("title contains '" + par[1] + "' and trashed = false"); let f = null; while (it.hasNext()) { const x = it.next(); if (x.getDescription() === 'porteria' && (!f || x.getDateCreated() > f.getDateCreated())) f = x; }
    if (!f) { console.log(par[0] + ': todavía no hay ninguna foto guardada para probar.'); return; }
    const t0 = Date.now(); const x = iaLeer_(par[0], Utilities.base64Encode(f.getBlob().getBytes()));
    console.log(par[0] + ' (' + f.getName() + ', ' + (Date.now() - t0) + ' ms): ' + (x.o ? JSON.stringify(x.o) : 'ERROR · ' + x.error + (x.crudo ? ' · ' + x.crudo : '')));
  });
}

/* ---------- IA: buscar a quien sale sin chapa (v1.22.0) ----------
 * Al tocar «SALE» sin chapa el portero saca la foto y, mientras mira la grilla, la IA la compara con las de quienes figuran adentro.
 * Dos pasos: (1) con la descripción de cada entrada y su miniatura se eligen hasta 6 parecidas; (2) esas se comparan con sus fotos
 * grandes. Se compara la MOTO y, si es del mismo día, la ropa (hay muchas motos iguales); nunca la cara. Solo sugiere: quién sale lo decide y lo registra el portero. */
const BUSCAR_ = { FICHAS: 200, MINIS: 90, FINALISTAS: 6, MOSTRAR: 3 };
const BUSCAR_ESQ1_ = { type: 'object', additionalProperties: false, required: ['foto_ok', 'problema', 'tipo', 'chapa', 'parecidas'], properties: { foto_ok: { type: 'boolean' }, problema: { type: 'string' }, tipo: { type: 'string', enum: ['moto', 'bicicleta', 'a_pie', 'maquinaria', 'auto', 'camioneta', 'camion', 'otro'] }, chapa: { type: 'string', description: 'letras y números sin espacios; vacío si no se lee con seguridad' }, parecidas: { type: 'array', items: { type: 'integer' }, description: 'números de ficha, de la más parecida a la menos; hasta 6' } } };
const BUSCAR_ESQ2_ = { type: 'object', additionalProperties: false, required: ['candidatas'], properties: { candidatas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'parecido', 'coincide'], properties: { n: { type: 'integer' }, parecido: { type: 'string', enum: ['alto', 'medio'] }, coincide: { type: 'string' } } } } } };
const BUSCAR_REGLA_ = 'Compare el VEHÍCULO: color de cada parte (tanque, guardabarros, carenado), marca y modelo, forma del faro y de los guiños, tipo de llantas, calcomanías y dibujos, parrilla, baúl, espejos, puños, golpes y piezas que faltan. Hay muchas motos iguales: mismo modelo y color, sin chapa. Cada foto dice cuántas horas pasaron: si son menos de 18, la ropa, la gorra o el casco, la mochila, el calzado y la carga suelen ser los mismos y DECIDEN entre motos iguales (si la ropa es claramente otra, no es la misma); si pasó más tiempo, la ropa no cuenta ni a favor ni en contra. No compare caras ni intente reconocer a la persona. Las fotos pueden ser de noche o de otro ángulo: la luz cambia los colores.';
const imgJpg_ = d => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d } });
/** Fichas a comparar: los que figuran adentro sin chapa (los más recientes primero) y después las motos con chapa, por si la chapa no se ve al salir. */
function buscarFichas_(filas) {
  const ult = (x, y) => (Number(y.entrada_ms) || 0) - (Number(x.entrada_ms) || 0); const l = filas.filter(f => f.estado === 'adentro' && !si_(f.periodico) && f.foto_vehiculo);
  return l.filter(f => !f.chapa).sort(ult).concat(l.filter(f => f.chapa && f.tipo === 'moto').sort(ult)).slice(0, BUSCAR_.FICHAS);
}
const BUSCAR_TXT_ = {
  salida: ['La primera foto es un vehículo (casi siempre una moto) que está SALIENDO de una estancia en Paraguay sin chapa a la vista. Las fichas son de los que entraron y todavía figuran adentro.', 'La primera foto es un vehículo que está SALIENDO. Las siguientes, numeradas, son fotos de ENTRADA.'],
  reingreso: ['La primera foto es un vehículo (casi siempre una moto) que ENTRÓ a una estancia en Paraguay. Las fichas son de entradas POSTERIORES: se busca si el mismo vehículo volvió a entrar.', 'La primera foto es un vehículo que entró. Las siguientes, numeradas, son de entradas posteriores.']
};
/** Horas entre la primera foto y la de la ficha: dice cuánto vale la ropa. */
const horasTxt_ = (f, refMs) => { const n = Math.round(Math.abs((refMs || Date.now()) - Number(f.entrada_ms)) / 360000) / 10; return isFinite(n) && Number(f.entrada_ms) ? (n < 48 ? String(n).replace('.', ',') + ' h de diferencia' : Math.round(n / 24) + ' días de diferencia') : ''; };
/** Paso 1 (rápido): por la descripción y la miniatura elige las fichas parecidas. Devuelve { error } o { foto_ok, problema, tipo, chapa, orden: [índices] }. */
function buscarElegir_(data, fichas, caso, refMs, modelo) {
  const r = { foto_ok: true, problema: '', tipo: '', chapa: '', orden: [] }; if (!fichas.length) return r;
  const c = [imgJpg_(data), { type: 'text', text: 'BUSCAR SIN CHAPA. ' + BUSCAR_TXT_[caso][0] + ' Si en la primera foto hay varios vehículos, interesa el más cercano, en el centro. Cada ficha trae número, descripción y a veces una miniatura. Esto es solo una preselección: después otra revisión mira las fotos grandes. Elija SIEMPRE las ' + BUSCAR_.FINALISTAS + ' fichas más parecidas (o todas si hay menos), de la más a la menos parecida, aunque no esté seguro: dejar afuera la correcta es el peor error. Las descripciones las escribió otra lectura y pueden nombrar distinto el color o la marca. Una calcomanía o un dibujo que coincide vale más que el color. ' + BUSCAR_REGLA_ + ' Si se lee la chapa, escríbala; si no, vacío. "foto_ok" en false solo si no se distingue ningún vehículo. Responda SOLO con JSON.' }];
  fichas.forEach((f, i) => { c.push({ type: 'text', text: 'Ficha ' + (i + 1) + ': ' + (TIPO_TXT[f.tipo] || 'Vehículo') + (f.chapa ? ' · chapa ' + f.chapa : '') + ' · ' + horasTxt_(f, refMs) + ' · ' + (txt_(f.descripcion, 120) || 'sin descripción') });
    const m = i < BUSCAR_.MINIS && /^data:image\/jpeg;base64,(.+)$/.exec(String(f.mini || '')); if (m) c.push(imgJpg_(m[1])); });
  const a = iaContenido_(c, BUSCAR_ESQ1_, modelo || prop_('ANTHROPIC_MODEL_ELEGIR') || CONFIG.IA_MODELO_COMPARAR); if (!a.o) return { error: a.error };
  r.foto_ok = a.o.foto_ok !== false; r.problema = r.foto_ok ? '' : txt_(a.o.problema, 140) || 'no se distingue el vehículo'; r.tipo = CONFIG.TIPOS.indexOf(a.o.tipo) >= 0 ? a.o.tipo : ''; r.chapa = normChapa_(a.o.chapa);
  if (!r.foto_ok) return r;
  const sumar = i => { if (i >= 0 && i < fichas.length && r.orden.indexOf(i) < 0 && r.orden.length < BUSCAR_.FINALISTAS) r.orden.push(i); };
  if (r.chapa) fichas.forEach((f, i) => { if (f.chapa && mismaChapa_(f.chapa, r.chapa)) sumar(i); });
  (Array.isArray(a.o.parecidas) ? a.o.parecidas : []).forEach(x => sumar(ent_(x, 0) - 1)); return r;
}
/** Paso 2: compara con las fotos grandes de las elegidas. Devuelve { error } o { candidatos: [{ id, parecido: alto|medio, coincide }] }. */
function buscarConfirmar_(data, elegidas, caso, refMs, modelo) {
  if (!elegidas.length) return { candidatos: [] };
  const c = [imgJpg_(data), { type: 'text', text: 'COMPARAR FINALISTAS. ' + BUSCAR_TXT_[caso][1] + ' Si hay varios vehículos, compare el más cercano. Diga cuáles son el mismo vehículo: "alto" solo si es casi seguro, porque coinciden detalles propios (calcomanías, golpes, piezas, combinación de colores) o, con menos de 18 horas, la misma moto Y la misma ropa, y nada lo contradice: que sea de la misma marca, modelo y color no alcanza, porque hay muchas iguales. "medio" si podría ser. No incluya las demás. ' + BUSCAR_REGLA_ + ' En "coincide", en español y en no más de doce palabras, los detalles que coinciden, para que el portero los mire. Puede que no sea ninguna: no fuerce. Responda SOLO con JSON.' }]; const vistas = {};
  elegidas.forEach((f, i) => { try { const d = Utilities.base64Encode(DriveApp.getFileById(f.foto_vehiculo).getBlob().getBytes()); c.push({ type: 'text', text: 'Foto ' + (i + 1) + ' · ' + horasTxt_(f, refMs) }, imgJpg_(d)); vistas[i] = true; } catch (e) {} });
  if (c.length < 3) return { error: 'no se pudieron abrir las fotos de la entrada' };
  const b = iaContenido_(c, BUSCAR_ESQ2_, modelo || prop_('ANTHROPIC_MODEL_COMPARAR') || CONFIG.IA_MODELO_COMPARAR); if (!b.o) return { error: b.error };
  const peso = { alto: 2, medio: 1 }, ya = {};
  return { candidatos: (Array.isArray(b.o.candidatas) ? b.o.candidatas : []).map(x => ({ i: ent_(x.n, 0) - 1, parecido: x.parecido, coincide: txt_(x.coincide, 140) })).filter(x => vistas[x.i] && peso[x.parecido] && !ya[x.i] && (ya[x.i] = true))
    .sort((x, y) => peso[y.parecido] - peso[x.parecido] || x.i - y.i).slice(0, BUSCAR_.MOSTRAR).map(x => ({ id: elegidas[x.i].id, parecido: x.parecido, coincide: x.coincide })) };
}
/** Los dos pasos seguidos (revisión de cada hora y medición). */
function buscarComparar_(data, fichas, caso, refMs) {
  const a = buscarElegir_(data, fichas, caso || 'salida', refMs); if (a.error) return a; const b = buscarConfirmar_(data, a.orden.map(i => fichas[i]), caso || 'salida', refMs); return Object.assign(a, b);
}
const fotoB64_ = id => Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes());
/** El app lo llama dos veces mientras el portero mira las fotos: paso 1 guarda la foto y devuelve las parecidas; paso 2 las confirma con las fotos grandes. */
function buscarSinChapa_(u, b) {
  exigirPortero_(u); const sid = String(b.sal_id || ''); exigir_(idValido_(sid), 'salida sin identificador'); const t0 = Date.now(); const seg = () => Math.round((Date.now() - t0) / 1000) + ' s';
  if (String(b.paso) === '2') {
    const id = String(b.foto || ''); exigir_(/^[A-Za-z0-9_-]{15,80}$/.test(id), 'foto desconocida'); let f; try { f = DriveApp.getFileById(id); } catch (e) { throw rechazo_('la foto ya no está disponible'); } exigir_(f.getDescription() === 'porteria', 'foto desconocida');
    const el = lista_(b.ids).slice(0, BUSCAR_.FINALISTAS).map(vivoPorId_).filter(v => v && v.estado === 'adentro' && v.foto_vehiculo);
    const x = buscarConfirmar_(Utilities.base64Encode(f.getBlob().getBytes()), el, 'salida'); if (x.error) { console.error('porteria buscar_sin_chapa 2: ' + x.error); return { ok: true, ia: false, ia_error: x.error, candidatos: [] }; }
    log_(u, 'buscar_sin_chapa', sid, (x.candidatos.map(c => c.id + ' ' + c.parecido).join(', ') || 'ninguna confirmada') + ' de ' + el.length + ' · ' + seg(), b.appv); return { ok: true, ia: true, candidatos: x.candidatos };
  }
  const fotoId = guardarFoto_(sid, 'salida', b.imagen); const r = { ok: true, foto: fotoId, ia: false, parecidas: [] }; if (!prop_('ANTHROPIC_API_KEY')) return r;
  const fichas = buscarFichas_(leer_('vivo').filas); const x = buscarElegir_(String(b.imagen).replace(/^data:image\/jpeg;base64,/, ''), fichas, 'salida');
  if (x.error) { r.ia_error = x.error; console.error('porteria buscar_sin_chapa 1: ' + x.error); return r; }
  log_(u, 'buscar_sin_chapa', sid, fichas.length + ' fichas · ' + (x.foto_ok ? x.orden.length + ' parecidas' : 'foto: ' + x.problema) + ' · ' + seg(), b.appv);
  return Object.assign(r, { ia: true, foto_ok: x.foto_ok, problema: x.problema, tipo: x.tipo, comparadas: fichas.length, parecidas: x.orden.map(i => fichas[i].id) });
}
/** Para ejecutar desde el editor: mide la búsqueda con salidas REALES sin chapa que tienen foto a la entrada y a la salida. Para cada una arma la situación
 *  de ese momento (la correcta entre otras 40 entradas) y prueba los dos pasos con el modelo chico y con el grande. No escribe nada en la planilla. */
function probarBusquedaSinChapa() {
  const N = 14, OTRAS = 40, CH = CONFIG.IA_MODELO, GR = CONFIG.IA_MODELO_COMPARAR; if (!prop_('ANTHROPIC_API_KEY')) { console.log('FALTA ANTHROPIC_API_KEY en Propiedades del script.'); return; }
  const cab = cab_('vivo'); const h = planilla_().getSheetByName('movimientos_' + Utilities.formatDate(new Date(), CONFIG.ZONA, 'yyyy')); const col = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
  const filas = h.getRange(2, 1, h.getLastRow() - 1, col.length).getValues().map(r => { const o = {}; col.forEach((c, i) => { if (cab.indexOf(c) >= 0) o[c] = valor_(r[i]); }); return o; }).filter(f => f.tipo === 'moto' && f.foto_vehiculo && !si_(f.periodico) && f.estado !== 'anulado');
  const casos = filas.filter(f => f.foto_salida && f.estado === 'salio' && Number(f.entrada_ms) && !f.chapa).sort((x, y) => x.salida_ms - y.salida_ms).slice(-N); const t0 = Date.now(), minis = {}; let hechos = 0;
  const mini = f => { if (minis[f.id] === undefined) { try { minis[f.id] = f.foto_mini ? 'data:image/jpeg;base64,' + fotoB64_(f.foto_mini) : ''; } catch (e) { minis[f.id] = ''; } } return minis[f.id]; };
  const T = { eCh: 0, eGr: 0, cGr: [0, 0, 0], cCh: [0, 0, 0] }; // elegida por cada modelo; confirmación: [primera, entre las tres, otra con parecido alto]
  for (let k = 0; k < casos.length && Date.now() - t0 < 290000; k++) {
    const c = casos[k], ref = Number(c.salida_ms); const otras = filas.filter(f => f.id !== c.id && Number(f.entrada_ms) < ref && Number(f.entrada_ms) > ref - 5 * 86400000).sort((x, y) => x.entrada_ms - y.entrada_ms).slice(-OTRAS);
    const fichas = otras.concat([c]).sort((x, y) => Number(y.entrada_ms) - Number(x.entrada_ms)).map(f => Object.assign({}, f, { chapa: '', mini: mini(f) })); const n = fichas.map(f => f.id).indexOf(c.id);
    let foto; try { foto = fotoB64_(c.foto_salida); } catch (e) { continue; } hechos++; const r = []; const seg = f => { const t = Date.now(); const x = f(); x.s = Math.round((Date.now() - t) / 100) / 10; return x; };
    const a = seg(() => buscarElegir_(foto, fichas, 'salida', ref, CH)), b = seg(() => buscarElegir_(foto, fichas, 'salida', ref, GR)); const pa = (a.orden || []).indexOf(n) + 1, pb = (b.orden || []).indexOf(n) + 1; if (pa) T.eCh++; if (pb) T.eGr++;
    r.push('elige chico ' + (a.error || (a.foto_ok ? pa || 'no' : 'foto mala')) + ' (' + a.s + ' s)', 'elige grande ' + (b.error || (b.foto_ok ? pb || 'no' : 'foto mala')) + ' (' + b.s + ' s)');
    const base = pb || !pa ? b : a; [[GR, T.cGr, 'confirma grande '], [CH, T.cCh, 'confirma chico ']].forEach(m => { const x = seg(() => buscarConfirmar_(foto, (base.orden || []).map(i => fichas[i]), 'salida', ref, m[0])); const p = (x.candidatos || []).map(y => y.id).indexOf(c.id);
      if (p === 0) m[1][0]++; if (p >= 0) m[1][1]++; const mal = (x.candidatos || []).some(y => y.id !== c.id && y.parecido === 'alto'); if (mal) m[1][2]++; r.push(m[2] + (x.error || (p >= 0 ? (p + 1) + ' ' + x.candidatos[p].parecido : 'no')) + (mal ? ' +OTRA ALTO' : '') + ' (' + x.s + ' s)'); });
    console.log(c.id.slice(0, 12) + ' ' + c.salida_en.slice(5, 16) + ' · ' + r.join(' · '));
  }
  console.log('RESULTADO: ' + hechos + ' casos · preselección: chico ' + T.eCh + ', grande ' + T.eGr + ' · confirma grande: primera ' + T.cGr[0] + ', entre tres ' + T.cGr[1] + ', otra alto ' + T.cGr[2] + ' · confirma chico: primera ' + T.cCh[0] + ', entre tres ' + T.cCh[1] + ', otra alto ' + T.cCh[2]);
}

/* ---------- entrada ---------- */
function yaProcesado_(k) { const c = cache_(); return !!(c && c.get(k)); }
function marcarProcesado_(k) { const c = cache_(); if (c) try { c.put(k, '1', 21600); } catch (e) {} }
function indiceVehiculo_(v, sentido) {
  if (!v.chapa) return;
  const t = leer_('vehiculos'); let f = t.filas.filter(x => mismaChapa_(x.chapa, v.chapa))[0];
  const datos = { ultima_entrada: v.entrada_en, ultimo_destino: v.destino, ultimo_motivo: v.motivo, ultimo_tipo: v.tipo, ultimo_conductor: v.conductor_nombre, ultima_ci: v.conductor_ci, ultima_descripcion: v.descripcion, ultimo_sentido: sentido || 'entrada', ultima_foto_ci: v.foto_ci || '',
    ultimo_detalle: v.motivo_detalle || '', ultimas_otras: v.otras_personas || '0', ultima_carga: v.carga || '', ultima_carga_detalle: v.carga_detalle || '', ultima_foto_mini: v.foto_mini || '', ultima_foto_vehiculo: v.foto_vehiculo || '', ultima_foto_chapa: v.foto_chapa || (f && f.ultima_foto_chapa) || '', ultima_ms: String(v.entrada_ms || ''), actualizado_ms: String(Date.now()) };
  if (f) { Object.assign(f, datos); f.visitas = String((ent_(f.visitas, 0)) + 1); escribir_('vehiculos', f); }
  else agregar_('vehiculos', Object.assign({ chapa: v.chapa, visitas: '1', primera_vez: v.entrada_en }, datos));
}
function nuevaFila_(v, mini) {
  v.hoja = hojaMov_(Number(v.entrada_ms) || Number(v.salida_ms) || Date.now());
  v.actualizado_en = iso_(Date.now());
  v.fila = String(agregar_(v.hoja, v));
  agregar_('vivo', Object.assign({}, v, { mini: mini || '' }));
}
/** Documentos de los ocupantes (modo restricto o protocolo de salida): nombre, cédula y foto de cada uno. */
function docs_(lista, fotos, movId, pref) {
  const out = []; (Array.isArray(lista) ? lista : []).slice(0, 30).forEach((d, i) => {
    d = d || {}; let foto = /^[A-Za-z0-9_-]{15,80}$/.test(String(d.foto || '')) ? String(d.foto) : '';
    if (!foto && fotos && fotos[pref + (i + 1)]) { try { foto = guardarFoto_(movId, pref + (i + 1), fotos[pref + (i + 1)]); } catch (e) {} }
    out.push({ nombre: txt_(d.nombre, 120), ci: String(d.ci || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), foto: foto, sin: si_(d.sin) || d.sin === true ? 'si' : '' });
  });
  return out;
}
function entrada_(u, b) {
  exigirPortero_(u);
  const m = b.mov || {}; exigir_(idValido_(m.id), 'registro sin identificador');
  return conCandado_(() => {
    if (yaProcesado_('mov_' + m.id) || vivoPorId_(m.id)) return Object.assign(estado_(u, b, true), { mov_id: m.id, repetido: true });
    const ahora = Date.now(); const ms = horaTel_(m);
    const tipo = CONFIG.TIPOS.indexOf(m.tipo) >= 0 ? m.tipo : 'otro';
    const chapa = normChapa_(m.chapa); const sinChapa = !chapa;
    const destino = String(m.destino || ''); exigir_(destino === CONFIG.PASO || CONFIG.ESTANCIAS.indexOf(destino) >= 0, 'Falta elegir a dónde va');
    const motivo = txt_(m.motivo, 60); exigir_(motivo, 'Falta el motivo');
    const otras = Math.max(0, Math.min(200, ent_(m.otras_personas, 0)));
    exigir_(CONFIG.PORTONES.indexOf(m.porton) >= 0, 'Falta elegir el portón');
    const lista = chapaLista_(chapa);
    const v = {
      id: m.id, estado: 'adentro', periodico: lista && lista.tipo === 'periodico' ? 'si' : '', fecha: dia_(ms), entrada_en: iso_(ms), chapa: chapa,
      conductor_nombre: txt_(m.conductor_nombre, 120), conductor_ci: String(m.conductor_ci || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
      destino: destino, motivo: motivo, tipo: tipo, entrada_porton: CONFIG.PORTONES.indexOf(m.porton) >= 0 ? m.porton : '', salida_porton: '', alertas: '',
      descripcion: txt_(m.descripcion, 80), sin_chapa: sinChapa ? 'si' : '', chapa_ia: normChapa_(m.chapa_ia), motivo_detalle: txt_(m.motivo_detalle, 200),
      ci_ia: txt_(m.ci_ia, 200), sin_documento: si_(m.sin_documento) ? 'si' : '', otras_personas: String(otras), personas: String(otras + 1),
      carga: si_(m.carga) ? 'si' : 'no', carga_detalle: txt_(m.carga_detalle, 200), entrada_ms: String(ms), entrada_por: u.nombre, entrada_por_id: u.id,
      entrada_hora_tel: Number(m.hora_tel_ms) ? iso_(Number(m.hora_tel_ms)) : '', entrada_recibida_en: iso_(ahora),
      foto_chapa: sinChapa ? '' : fotoDe_(m, b.fotos, 'chapa'), foto_vehiculo: fotoDe_(m, b.fotos, 'vehiculo'), foto_ci: fotoDe_(m, b.fotos, 'ci'), foto_carga: fotoDe_(m, b.fotos, 'carga'), app_version: txt_(b.appv, 12), reingreso: si_(m.reingreso) ? 'si' : '', foto_mini: '', chapa_pais: PAISES_CHAPA.indexOf(m.chapa_pais) >= 0 ? m.chapa_pais : ''
    };
    const acomp = docs_(m.acompanantes, b.fotos, m.id, 'doc'); v.acompanantes = acomp.length ? JSON.stringify(acomp) : ''; iaRevision_(v, m.ia_revision);
    // Reingreso de un vehículo conocido: si es el mismo conductor, vale la foto de la cédula de la visita anterior.
    if (!v.foto_ci && v.reingreso && chapa && v.conductor_ci) { const ant = leer_('vehiculos').filas.filter(x => mismaChapa_(x.chapa, chapa))[0]; if (ant && ant.ultima_ci === v.conductor_ci && ant.ultima_foto_ci) v.foto_ci = ant.ultima_foto_ci; }
    if (lista && lista.tipo === 'observado') agregarAlerta_(v, 'chapa_observada');
    if (v.sin_documento || acomp.some(d => d.sin)) agregarAlerta_(v, 'sin_documento');
    // El mismo vehículo figuraba adentro: faltó registrar su salida. Se cierra la visita anterior y queda marcada.
    const previo = abiertoPorChapa_(chapa); const fase = si_(parametros_().fase_implementacion);
    if (previo) { previo.estado = 'salio'; previo.salida_en = v.entrada_en; previo.salida_ms = v.entrada_ms; previo.salida_obs = 'Sin salida registrada: se cerró al volver a entrar' + (fase ? ' (fase de implementación)' : ''); previo.mini = ''; previo.minutos = String(Math.round((ms - Number(previo.entrada_ms)) / 60000));
      if (!fase) { agregarAlerta_(previo, 'sin_salida'); agregarAlerta_(v, 'entrada_repetida'); } guardarMov_(previo); }
    const mini = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,16000}$/.test(String(m.mini || '')) ? m.mini : '';
    if (mini) { try { v.foto_mini = guardarFoto_(m.id, 'mini', mini); } catch (e) {} } // la miniatura acompaña la tarjeta también en el historial
    nuevaFila_(v, mini); indiceVehiculo_(v, 'entrada'); marcarProcesado_('mov_' + m.id);
    const p = parametros_();
    if (!v.periodico) {
      if (CONFIG.ESTANCIAS.indexOf(destino) >= 0 && si_(p.aviso_ingresos)) encolar_('ingreso', v, [destino, vehiculoTxt_(v), personasTxt_(v), motivoTxt_(v), v.entrada_porton + ', ' + diaHora_(ms)], '1');
      if (lista && lista.tipo === 'observado' && si_(p.aviso_novedades)) encolar_('novedad', v, ['ingresó una chapa que está en observación' + (lista.nota ? ' (' + txt_(lista.nota, 80) + ')' : ''), vehiculoTxt_(v), 'Destino: ' + destino + '. ' + personasTxt_(v), v.entrada_porton + ', ' + diaHora_(ms)], 'obs');
    }
    subirRev_(); proxPaso_(); purgarVivo_();
    log_(u, 'entrada', m.id, (chapa || 'sin chapa') + ' → ' + destino + ' · ' + motivo + ' · ' + v.personas + ' pers.', b.appv);
    return Object.assign(estado_(u, b, true), { mov_id: m.id });
  });
}

/* ---------- salida ---------- */
function salida_(u, b) {
  exigirPortero_(u);
  const sid = String(b.sal_id || ''); exigir_(idValido_(sid), 'salida sin identificador');
  return conCandado_(() => {
    if (yaProcesado_('sal_' + sid)) return Object.assign(estado_(u, b, true), { repetido: true });
    const ahora = Date.now(); const ms = horaTel_(b); const chapa = normChapa_(b.chapa);
    const porton = CONFIG.PORTONES.indexOf(b.porton) >= 0 ? b.porton : ''; exigir_(porton, 'Falta elegir el portón');
    const pers = ent_(b.personas_salida, null); exigir_(pers !== null && pers >= 0 && pers <= 200, 'Falta la cantidad de personas que salen');
    let v = b.id ? vivoPorId_(String(b.id)) : null; if (v && v.estado !== 'adentro') v = null;
    if (!v && !b.id) v = abiertoPorChapa_(chapa);
    const p = parametros_(); const fotoSalida = fotoDe_({ id: (v && v.id) || sid, foto_salida: b.foto_salida }, b.fotos, 'salida');
    if (!v) {
      if (b.id && vivoPorId_(String(b.id))) { marcarProcesado_('sal_' + sid); return Object.assign(estado_(u, b, true), { repetido: true }); }
      exigir_(si_(b.sin_entrada), 'Ese vehículo no figura adentro');
      exigir_(chapa || txt_(b.salida_obs, 300) || txt_(b.conductor_nombre, 120) || String(b.conductor_ci || '').trim() || (Array.isArray(b.docs_salida) && b.docs_salida.length) || fotoSalida, 'Falta la chapa o una nota de quién sale');
      if (!chapa && !txt_(b.salida_obs, 300)) b.salida_obs = ['Sin chapa', txt_(b.conductor_nombre, 120), b.conductor_ci ? 'CI ' + b.conductor_ci : ''].filter(Boolean).join(' · ');
      const lista = chapaLista_(chapa); const fase = si_(p.fase_implementacion); const esPer = !!(lista && lista.tipo === 'periodico');
      // En fase de implementación es normal que salga quien entró antes de empezar a usar el app: se registra sin alerta.
      const n = { id: sid, estado: 'salio', periodico: esPer ? 'si' : '', fecha: dia_(ms), entrada_en: '', chapa: chapa, conductor_nombre: txt_(b.conductor_nombre, 120), conductor_ci: String(b.conductor_ci || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), destino: '', motivo: fase ? 'Sin entrada (fase de implementación)' : '', tipo: CONFIG.TIPOS.indexOf(b.tipo) >= 0 ? b.tipo : 'otro', entrada_porton: '', salida_porton: porton, alertas: fase ? '' : 'salida_sin_entrada', sin_chapa: chapa ? '' : 'si', entrada_ms: '', salida_en: iso_(ms), salida_ms: String(ms), salida_por: u.nombre, salida_por_id: u.id, personas_salida: String(pers), salida_obs: txt_(b.salida_obs, 300), revisado: lista_(b.revisado).join(','), foto_salida: fotoSalida, foto_mini: '', app_version: txt_(b.appv, 12) };
      { const ds = docs_(b.docs_salida, b.fotos, sid, 'sdoc'); n.docs_salida = ds.length ? JSON.stringify(ds) : ''; n.foto_baul = fotoDe_({ id: sid, foto_baul: b.foto_baul }, b.fotos, 'baul'); iaRevision_(n, b.ia_revision); }
      if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,16000}$/.test(String(b.mini || ''))) { try { n.foto_mini = guardarFoto_(sid, 'mini', b.mini); } catch (e) {} }
      nuevaFila_(n, ''); marcarProcesado_('sal_' + sid);
      if (!esPer && !fase && si_(p.aviso_novedades)) encolar_('novedad', n, ['salió un vehículo que no tenía entrada registrada', vehiculoTxt_(n), 'Salieron ' + pers + ' persona(s). ' + (n.conductor_nombre ? 'Conductor: ' + n.conductor_nombre + '. ' : '') + (n.salida_obs || 'Sin observaciones'), porton + ', ' + diaHora_(ms)], 'sinent');
      subirRev_(); purgarVivo_(); log_(u, 'salida_sin_entrada', sid, (chapa || 'sin chapa') + ' · ' + pers + ' pers.', b.appv);
      return Object.assign(estado_(u, b, true), { mov_id: sid, sin_entrada: true });
    }
    const min = Math.max(0, Math.round((ms - Number(v.entrada_ms)) / 60000));
    v.estado = 'salio'; v.salida_en = iso_(ms); v.salida_ms = String(ms); v.salida_porton = porton; v.salida_por = u.nombre; v.salida_por_id = u.id;
    v.personas_salida = String(pers); v.salida_obs = txt_(b.salida_obs, 300); v.revisado = lista_(b.revisado).join(','); v.foto_salida = fotoSalida; v.minutos = String(min); v.mini = '';
    const esPeriodico = si_(v.periodico); const noCoinciden = !esPeriodico && String(pers) !== String(v.personas);
    if (noCoinciden) agregarAlerta_(v, 'personas_no_coinciden');
    const ds = docs_(b.docs_salida, b.fotos, v.id, 'sdoc'); v.docs_salida = ds.length ? JSON.stringify(ds) : ''; v.foto_baul = fotoDe_({ id: v.id, foto_baul: b.foto_baul }, b.fotos, 'baul');
    // Superó el tiempo límite (de paso o según el motivo): queda la alerta y se comprueba el protocolo de salida.
    const lim = limiteMov_(v, p); const excedido = lim > 0 && min > lim;
    if (excedido) { agregarAlerta_(v, v.destino === CONFIG.PASO ? 'paso_demora' : 'tiempo_excedido'); v.limite_min = String(lim);
      const completo = v.foto_salida && (v.foto_baul || !TIENE_BAUL_[v.tipo]) && ds.filter(d => d.foto || d.sin).length >= pers; v.protocolo = completo ? 'completo' : 'incompleto'; if (!completo) agregarAlerta_(v, 'protocolo_incompleto'); }
    if (ds.some(d => d.sin)) agregarAlerta_(v, 'sin_documento');
    iaRevision_(v, b.ia_revision);
    // Con la lista completa de quienes entraron, una cédula que sale y no figura en la entrada queda marcada.
    { let ent = []; try { ent = JSON.parse(v.acompanantes || '[]'); } catch (e) {} const cis = ent.map(d => d.ci).concat([v.conductor_ci]).filter(Boolean);
      if (ent.length && ent.length + 1 >= ent_(v.personas, 0) && ds.some(d => d.ci && cis.indexOf(d.ci) < 0)) agregarAlerta_(v, 'documentos_no_coinciden'); }
    guardarMov_(v); marcarProcesado_('sal_' + sid);
    const aQuien = v.destino === CONFIG.PASO ? 'iba de paso' : 'iba a ' + v.destino;
    if (!esPeriodico && noCoinciden && si_(p.aviso_novedades)) encolar_('novedad', v, ['en la salida no coincide la cantidad de personas (entraron ' + v.personas + ', salen ' + pers + ')', vehiculoTxt_(v), 'El vehículo ' + aQuien + ' y estuvo ' + duracionTxt_(min) + ' adentro. ' + (v.salida_obs || 'Sin observaciones'), porton + ', ' + diaHora_(ms)], 'pers');
    else if (!esPeriodico && CONFIG.ESTANCIAS.indexOf(v.destino) >= 0 && si_(p.aviso_salidas)) encolar_('novedad', v, ['salió el vehículo que había ingresado a ' + v.destino, vehiculoTxt_(v), 'Estuvo ' + duracionTxt_(min) + ' adentro. Salieron ' + pers + ' persona(s)', porton + ', ' + diaHora_(ms)], 'sal', 'salidas');
    subirRev_(); proxPaso_(); purgarVivo_();
    log_(u, 'salida', v.id, (v.chapa || 'sin chapa') + ' · ' + duracionTxt_(min) + ' · entraron ' + v.personas + ', salen ' + pers + (/^(alto|medio)$/.test(b.busqueda_ia) ? ' · encontrado con la IA (' + b.busqueda_ia + ')' : ''), b.appv);
    return Object.assign(estado_(u, b, true), { mov_id: v.id, minutos: min });
  });
}

/* ---------- periódico: pasa sin verificación ---------- */
function pasoPeriodico_(u, b) {
  exigirPortero_(u);
  const pid = String(b.pid || ''); exigir_(idValido_(pid), 'paso sin identificador');
  return conCandado_(() => {
    if (yaProcesado_('pat_' + pid)) { const c = cache_(); let prev = {}; try { prev = JSON.parse(c.get('pat_r_' + pid) || '{}'); } catch (e) {} return Object.assign(estado_(u, b, true), prev, { repetido: true }); }
    const chapa = normChapa_(b.chapa); const lista = chapaLista_(chapa); exigir_(lista && lista.tipo === 'periodico', 'Esa chapa no está en la lista de periódicos o se le venció el plazo');
    const porton = CONFIG.PORTONES.indexOf(b.porton) >= 0 ? b.porton : ''; exigir_(porton, 'Falta elegir el portón');
    const ms = horaTel_(b); let v = abiertoPorChapa_(chapa); let sentido, id;
    // El vehículo de la chapa: el de la lista; si no figura, el que eligió el portero (y queda guardado en la lista).
    const veh = CONFIG.TIPOS.indexOf(lista.vehiculo) >= 0 ? lista.vehiculo : CONFIG.TIPOS.indexOf(b.vehiculo) >= 0 ? b.vehiculo : '';
    if (veh && !lista.vehiculo) { const tc = leer_('chapas'); const fc = tc.filas.filter(x => mismaChapa_(x.chapa, chapa))[0]; if (fc) { fc.vehiculo = veh; escribir_('chapas', fc); } }
    if (v) { sentido = 'salida'; id = v.id; v.foto_baul = fotoDe_({ id: v.id, foto_baul: b.foto_baul }, b.fotos, 'baul'); v.estado = 'salio'; v.salida_en = iso_(ms); v.salida_ms = String(ms); v.salida_porton = porton; v.salida_por = u.nombre; v.salida_por_id = u.id; v.minutos = String(Math.max(0, Math.round((ms - Number(v.entrada_ms)) / 60000))); v.mini = ''; guardarMov_(v); }
    else { sentido = 'entrada'; id = pid; const ant = leer_('vehiculos').filas.filter(x => mismaChapa_(x.chapa, chapa))[0]; v = { id: pid, estado: 'adentro', periodico: 'si', fecha: dia_(ms), entrada_en: iso_(ms), chapa: chapa, conductor_nombre: txt_(lista.titular, 120), destino: CONFIG.ESTANCIAS.indexOf(lista.estancia) >= 0 ? lista.estancia : '', motivo: 'Periódico', motivo_detalle: txt_(lista.categoria, 40), tipo: veh || (ant && CONFIG.TIPOS.indexOf(ant.ultimo_tipo) >= 0 && ant.ultimo_tipo) || 'camioneta', foto_carga: fotoDe_({ id: pid, foto_baul: b.foto_baul }, b.fotos, 'baul'), descripcion: ant ? txt_(ant.ultima_descripcion, 80) : '', entrada_porton: porton, salida_porton: '', alertas: '', entrada_ms: String(ms), entrada_por: u.nombre, entrada_por_id: u.id, entrada_recibida_en: iso_(Date.now()), app_version: txt_(b.appv, 12) }; nuevaFila_(v, ''); }
    const t = leer_('vehiculos'); const ix = t.filas.filter(x => mismaChapa_(x.chapa, chapa))[0]; if (ix) { ix.ultimo_sentido = sentido; escribir_('vehiculos', ix); } else indiceVehiculo_(v, sentido);
    if (txt_(b.ia_revision, 400)) { const w = vivoPorId_(id); if (w) { iaRevision_(w, b.ia_revision); guardarMov_(w); } }
    const r = { mov_id: id, sentido: sentido, titular: lista.titular || '', categoria: lista.categoria || '' };
    marcarProcesado_('pat_' + pid); const c = cache_(); if (c) try { c.put('pat_r_' + pid, JSON.stringify(r), 21600); } catch (e) {}
    subirRev_(); purgarVivo_(); log_(u, 'periodico_' + sentido, id, chapa + ' · ' + porton, b.appv);
    return Object.assign(estado_(u, b, true), r);
  });
}
function periodicoCorregir_(u, b) {
  // El sistema supuso el sentido (entrada/salida) por el último paso; si faltó registrar uno, el portero lo corrige.
  exigirPortero_(u);
  const sentido = b.sentido === 'entrada' ? 'entrada' : 'salida';
  return conCandado_(() => {
    const v = vivoPorId_(String(b.id || '')); exigir_(v && si_(v.periodico), 'Ese paso ya no se puede corregir');
    const porton = CONFIG.PORTONES.indexOf(b.porton) >= 0 ? b.porton : (v.salida_porton || v.entrada_porton);
    if (sentido === 'entrada' && v.estado === 'salio') {
      // Se había tomado como salida: la visita anterior queda "sin salida registrada" y se abre una entrada nueva a esa hora.
      const ms = Number(v.salida_ms) || Date.now();
      v.salida_obs = 'Sin salida registrada (corregido por el portero)'; agregarAlerta_(v, 'sin_salida'); guardarMov_(v);
      const n = { id: nuevoId_('p'), estado: 'adentro', periodico: 'si', fecha: dia_(ms), entrada_en: iso_(ms), chapa: v.chapa, conductor_nombre: v.conductor_nombre, destino: v.destino || '', motivo: 'Periódico', motivo_detalle: v.motivo_detalle || '', descripcion: v.descripcion || '', tipo: v.tipo || 'camioneta', entrada_porton: porton, salida_porton: '', alertas: '', entrada_ms: String(ms), entrada_por: u.nombre, entrada_por_id: u.id, entrada_recibida_en: iso_(Date.now()) };
      if (v.persona) ['persona', 'conductor_ci', 'sin_chapa', 'foto_ci', 'foto_vehiculo', 'foto_mini', 'personas', 'otras_personas'].forEach(k => { n[k] = v[k] || ''; });
      nuevaFila_(n, ''); subirRev_(); log_(u, 'periodico_corregir', n.id, v.chapa + ' → entrada', b.appv);
      return Object.assign(estado_(u, b, true), { mov_id: n.id, sentido: 'entrada' });
    }
    if (sentido === 'salida' && v.estado === 'adentro') {
      // Se había tomado como entrada: en realidad salía y faltó registrar cuándo entró.
      v.estado = 'salio'; v.salida_en = v.entrada_en; v.salida_ms = v.entrada_ms; v.salida_porton = porton; v.salida_por = u.nombre; v.salida_por_id = u.id; v.entrada_en = ''; v.entrada_ms = ''; v.entrada_porton = ''; v.salida_obs = 'Sin entrada registrada (corregido por el portero)'; agregarAlerta_(v, 'salida_sin_entrada'); guardarMov_(v);
      subirRev_(); log_(u, 'periodico_corregir', v.id, v.chapa + ' → salida', b.appv);
      return Object.assign(estado_(u, b, true), { mov_id: v.id, sentido: 'salida' });
    }
    return Object.assign(estado_(u, b, true), { mov_id: v.id, sentido: sentido });
  });
}


/* ================= credenciales con QR (v1.23.0) =================
   El funcionario abre el enlace de autocadastro, carga sus datos y sus fotos, y en el momento tiene su credencial con el QR. El QR
   recién deja pasar como periódico cuando la autoriza el administrador o el visualizador de esa estancia. En el portón, leer el QR
   es lo mismo que escribir la chapa de un periódico.
   El código del QR sale del SECRETO del servidor (HMAC del id y del número de versión): no queda escrito en la planilla, y por eso se
   puede volver a dibujar la misma credencial cuando la persona la pierde. "QR nuevo" sube la versión y el anterior deja de valer. */
const PER_ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function codigoPersona_(p) { const b = Utilities.computeHmacSha256Signature('credencial|' + p.id + '|' + (p.qr_v || '1'), secreto_()); let s = ''; for (let i = 0; i < 12; i++) s += PER_ALFABETO[(b[i] & 255) % 32]; return 'YP:' + s; }
function sha_(t) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t))); }
function hashCodigo_(c) { return sha_('qr|' + String(c || '').toUpperCase().replace(/^YP:/, '').replace(/[^A-Z0-9]/g, '')).slice(0, 20); }
function vePersona_(u, estancia) { return esAdmin_(u) || (u.rol === 'visor' && lista_(u.estancias).some(e => e === '*' || e === estancia)); }
function personaPorId_(id) { return leer_('personas').filas.filter(x => x.id === id)[0] || null; }
function guardarPersona_(p) { p.actualizado_ms = String(Date.now()); escribir_('personas', p); }
/** Lo que cambió desde la última vez. El portero recibe a todos (con la huella del código, para leer el QR sin señal); el visualizador, solo a los de su estancia. */
function personasPub_(u, desde) {
  return leer_('personas').filas.filter(x => x.id && (Number(x.actualizado_ms) || 1) > desde).map(x => {
    const o = { i: x.id, e: x.estado, n: x.nombre, c: x.ci, es: x.estancia, cg: x.cargo, t: x.tipo, ch: x.chapa, d: x.descripcion, h: String(x.hasta || '').slice(0, 10), fm: x.foto_mini, fv: x.foto_vehiculo, fc: x.foto_ci, mo: x.motivo, am: Number(x.actualizado_ms) || 1 };
    if (u.rol === 'portero') { o.q = x.codigo_hash; return o; }
    if (!vePersona_(u, x.estancia)) return { i: x.id, x: 1, am: o.am };
    return Object.assign(o, { fr: x.foto_rostro, te: x.telefono, av: x.aviso, cr: x.creado_en, ap: x.autorizado_por, ae: x.autorizado_en, bp: x.baja_por, be: x.baja_en });
  });
}
/* ---------- autocadastro: página pública, con la clave del enlace ---------- */
function claveRegistro_() { let k = prop_('REGISTRO_CLAVE'); if (!k) { k = tokenNuevo_().replace(/-/g, '').slice(0, 10); setProp_('REGISTRO_CLAVE', k); } return k; }
/** Tope por hora: el enlace es público y cada foto cuesta una lectura de la IA. */
function cupo_(clave, max) { const c = cache_(); if (!c) return; const k = 'cupo_' + clave + '_' + Math.floor(Date.now() / 3600000); const n = Number(c.get(k)) || 0; exigir_(n < max, 'Hay demasiados intentos en este momento: pruebe de nuevo en una hora'); try { c.put(k, String(n + 1), 3700); } catch (e) {} }
function registroPublico_(a, b) {
  if (a === 'registro_estado') { cupo_('estado', 1500); const h = hashCodigo_(b.codigo); const p = leer_('personas').filas.filter(x => x.codigo_hash === h)[0]; if (!p) return { ok: true, estado: 'desconocida' }; const venc = p.estado === 'activo' && p.hasta && p.hasta < dia_(Date.now()); return { ok: true, estado: venc ? 'vencida' : p.estado, estancia: p.estancia }; }
  exigir_(prop_('REGISTRO_CLAVE') && normToken_(b.k) === prop_('REGISTRO_CLAVE'), 'Este enlace ya no vale. Pida uno nuevo en la administración de su estancia.');
  exigir_(si_(parametros_().registro_abierto), 'El registro está cerrado en este momento. Consulte en la administración de su estancia.');
  if (a === 'registro_info') return { ok: true, estancias: CONFIG.ESTANCIAS, ia: !!prop_('ANTHROPIC_API_KEY') };
  const rid = String(b.rid || ''); exigir_(/^r[0-9a-f]{18,40}$/.test(rid), 'registro sin identificador'); const rh = sha_('rid|' + rid).slice(0, 24);
  return a === 'registro_foto' ? registroFoto_(rh, b) : registroEnviar_(rh, b);
}
function registroFotoGuardar_(rh, clase, imagen) {
  exigir_(String(imagen || '').length < 1800000, 'La foto es demasiado grande: sáquela de nuevo');
  const id = guardarFoto_('reg' + rh.slice(0, 16), 'per' + clase, imagen); const c = cache_(); if (c) try { c.put('rf_' + rh + '_' + clase, id, 21600); } catch (e) {} return id;
}
function registroFoto_(rh, b) {
  const clase = String(b.clase || ''); exigir_(['ci', 'rostro', 'vehiculo'].indexOf(clase) >= 0, 'foto desconocida');
  cupo_('fotos', 700); cupo_('f_' + rh, 24);
  registroFotoGuardar_(rh, clase, b.imagen); const r = { ok: true, ia: false };
  if (!prop_('ANTHROPIC_API_KEY')) return r;
  const x = iaLeer_(clase === 'rostro' ? 'selfie' : clase, String(b.imagen).replace(/^data:image\/jpeg;base64,/, '')); if (!x.o) { console.error('registro_foto ' + clase + ': ' + x.error); return r; }
  const o = x.o, nulo = v => v === null || v === undefined || /^(null|ninguno|no se lee|n\/a)$/i.test(String(v).trim()) ? '' : v;
  r.ia = true; r.foto_ok = o.foto_ok !== false; r.problema = r.foto_ok ? '' : txt_(o.problema, 140) || 'la foto no sirve';
  if (clase === 'ci') { r.numero = String(nulo(o.numero)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); r.nombre = txt_([nulo(o.nombres), nulo(o.apellidos)].filter(Boolean).join(' '), 120); }
  if (clase === 'vehiculo') { r.chapa = normChapa_(nulo(o.chapa)); r.tipo = o.tipo === 'tractor' ? 'maquinaria' : CONFIG.TIPOS.indexOf(o.tipo) >= 0 ? o.tipo : ''; r.descripcion = txt_(nulo(o.descripcion), 80); }
  const c = cache_(); if (c) try { c.put('rl_' + rh + '_' + clase, JSON.stringify({ ok: r.foto_ok, p: r.problema, n: r.numero || '', ch: r.chapa || '' }), 21600); } catch (e) {}
  return r;
}
function registroEnviar_(rh, b) {
  const d = b.datos || {}, c = cache_(); const nombre = txt_(d.nombre, 80), ci = String(d.ci || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), tipo = CONFIG.TIPOS.indexOf(d.tipo) >= 0 ? d.tipo : '';
  exigir_(CONFIG.ESTANCIAS.indexOf(d.estancia) >= 0, 'Falta elegir la estancia donde trabaja'); exigir_(nombre.length >= 5 && /\s/.test(nombre), 'Falta el nombre y el apellido'); exigir_(ci.length >= 5, 'Falta el número de cédula'); exigir_(tipo, 'Falta decir en qué viene');
  exigir_(si_(d.acepta), 'Falta aceptar el uso de los datos');
  const ya = leer_('personas').filas.filter(x => x.rid_hash === rh)[0]; if (ya) return registroListo_(ya);
  cupo_('envios', 150); const chapa = tipo === 'a_pie' || tipo === 'bicicleta' ? '' : normChapa_(d.chapa); const conVeh = tipo !== 'a_pie';
  const fotos = {}, faltan = []; ['ci', 'rostro'].concat(conVeh ? ['vehiculo'] : []).forEach(k => { const id = (c && c.get('rf_' + rh + '_' + k)) || ''; if (id) fotos[k] = id; else if (b.fotos && b.fotos[k]) fotos[k] = registroFotoGuardar_(rh, k, b.fotos[k]); else faltan.push(k); });
  if (faltan.length) return { ok: false, faltan: faltan, error: 'Faltan fotos' };
  exigir_(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,40000}$/.test(String(b.mini || '')), 'Falta la foto de la cara'); const mini = guardarFoto_('reg' + rh.slice(0, 16), 'permini', b.mini);
  const lei = k => { try { return JSON.parse((c && c.get('rl_' + rh + '_' + k)) || 'null'); } catch (e) { return null; } }; const lc = lei('ci'), lr = lei('rostro'), lv = lei('vehiculo');
  return conCandado_(() => {
    delete TABLAS_.personas; const t = leer_('personas').filas; const otra = t.filter(x => x.rid_hash === rh)[0]; if (otra) return registroListo_(otra);
    const av = []; const igual = t.filter(x => x.ci === ci && (x.estado === 'activo' || x.estado === 'pendiente'))[0];
    if (igual) av.push('Ya hay una credencial ' + (igual.estado === 'activo' ? 'activa' : 'por autorizar') + ' con esta cédula, a nombre de ' + igual.nombre + ' (' + igual.estancia + ')');
    if (lc && lc.n && lc.n !== ci) av.push('En la foto de la cédula se lee ' + lc.n + ' y escribió ' + ci);
    if (lc && lc.ok === false) av.push('Foto de la cédula: ' + lc.p); if (lr && lr.ok === false) av.push('Foto de la cara: ' + lr.p); if (lv && lv.ok === false) av.push('Foto del vehículo: ' + lv.p);
    if (lv && lv.ch && chapa && !mismaChapa_(lv.ch, chapa)) av.push('En la foto del vehículo se lee ' + fmtChapa_(lv.ch) + ' y escribió ' + fmtChapa_(chapa)); if (lv && lv.ch && !chapa) av.push('Dijo que no tiene chapa, pero en la foto se lee ' + fmtChapa_(lv.ch));
    const p = { id: nuevoId_('c'), estado: 'pendiente', nombre: nombre, ci: ci, estancia: d.estancia, cargo: txt_(d.cargo, 40), telefono: telefono_(d.telefono).slice(0, 15), tipo: tipo, chapa: chapa, descripcion: txt_(d.descripcion, 80), hasta: '', foto_rostro: fotos.rostro, foto_ci: fotos.ci, foto_vehiculo: fotos.vehiculo || '', foto_mini: mini, qr_v: '1', rid_hash: rh, aviso: txt_(av.join('. '), 500), creado_en: iso_(Date.now()), actualizado_ms: String(Date.now()) };
    p.codigo_hash = hashCodigo_(codigoPersona_(p)); agregar_('personas', p); subirRev_(); log_(null, 'registro', p.id, nombre + ' · ' + d.estancia, '');
    return registroListo_(p);
  });
}
function registroListo_(p) { return { ok: true, codigo: codigoPersona_(p), nombre: p.nombre, estancia: p.estancia, cargo: p.cargo, fecha: String(p.creado_en).slice(0, 10), estado: p.estado }; }
/* ---------- gestión: administrador y visualizador de la estancia ---------- */
function registroEnlace_(u, b) {
  exigir_(esAdmin_(u) || u.rol === 'visor', 'Solo la administración puede ver el enlace');
  if (b.renovar) { exigirAdmin_(u); setProp_('REGISTRO_CLAVE', tokenNuevo_().replace(/-/g, '').slice(0, 10)); log_(u, 'registro_enlace_nuevo', '', '', b.appv); }
  return { ok: true, clave: claveRegistro_(), abierto: si_(parametros_().registro_abierto) };
}
function credencial_(u, b) {
  const p = personaPorId_(String(b.id || '')); exigir_(p && vePersona_(u, p.estancia), 'No se encontró esa persona en su estancia'); exigir_(p.estado === 'activo' || p.estado === 'pendiente', 'Esa credencial está dada de baja: reactívela para volver a generarla');
  log_(u, 'credencial', p.id, p.nombre, b.appv); return Object.assign(registroListo_(p), { foto: p.foto_rostro });
}
function personaGestion_(u, b) {
  const op = String(b.op || ''); exigir_(['autorizar', 'rechazar', 'baja', 'reactivar', 'editar', 'qr_nuevo'].indexOf(op) >= 0, 'operación desconocida');
  return conCandado_(() => {
    const p = personaPorId_(String(b.id || '')); exigir_(p && vePersona_(u, p.estancia), 'No se encontró esa persona en su estancia');
    const ahora = Date.now(); let detalle = p.nombre + ' · ' + p.estancia;
    if (op === 'autorizar' || op === 'reactivar') {
      exigir_(op === 'autorizar' ? p.estado === 'pendiente' : p.estado === 'baja' || p.estado === 'rechazado', 'Esa credencial ya cambió: actualice la lista');
      p.estado = 'activo'; p.autorizado_por = u.nombre; p.autorizado_en = iso_(ahora); p.motivo = ''; p.baja_por = ''; p.baja_en = ''; p.baja_ms = ''; if (p.hasta && p.hasta < dia_(ahora)) p.hasta = '';
      // Una sola credencial activa por persona: si se registró de nuevo (cambió de teléfono, de moto o de estancia), la anterior deja de valer.
      leer_('personas').filas.filter(x => x.id !== p.id && x.ci === p.ci && x.estado === 'activo').forEach(x => { x.estado = 'baja'; x.motivo = 'Reemplazada por una credencial nueva'; x.baja_por = u.nombre; x.baja_en = iso_(ahora); x.baja_ms = String(ahora); guardarPersona_(x); detalle += ' · reemplaza a ' + x.id; });
    } else if (op === 'rechazar' || op === 'baja') {
      exigir_(op === 'rechazar' ? p.estado === 'pendiente' : p.estado === 'activo', 'Esa credencial ya cambió: actualice la lista');
      p.estado = op === 'baja' ? 'baja' : 'rechazado'; p.motivo = txt_(b.motivo, 120) || (op === 'baja' ? 'Ya no trabaja en la estancia' : 'No autorizada'); p.baja_por = u.nombre; p.baja_en = iso_(ahora); p.baja_ms = String(ahora); detalle += ' · ' + p.motivo;
    } else if (op === 'qr_nuevo') { exigir_(p.estado === 'activo' || p.estado === 'pendiente', 'Esa credencial está dada de baja'); p.qr_v = String(ent_(p.qr_v, 1) + 1); p.codigo_hash = hashCodigo_(codigoPersona_(p)); p.aviso = ''; }
    else {
      const d = b.datos || {}; const nombre = txt_(d.nombre, 80), ci = String(d.ci || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); exigir_(nombre.length >= 5, 'Falta el nombre'); exigir_(ci.length >= 5, 'Falta el número de cédula');
      exigir_(CONFIG.ESTANCIAS.indexOf(d.estancia) >= 0, 'Falta la estancia'); exigir_(vePersona_(u, d.estancia), 'No puede pasar a la persona a una estancia que no administra'); exigir_(CONFIG.TIPOS.indexOf(d.tipo) >= 0, 'Falta el vehículo');
      const hasta = String(d.hasta || '').slice(0, 10); if (hasta) { exigir_(/^\d{4}-\d{2}-\d{2}$/.test(hasta), 'La fecha de vencimiento no es válida'); exigir_(hasta >= dia_(ahora), 'La fecha de vencimiento ya pasó'); }
      if (p.estado === 'activo') exigir_(!leer_('personas').filas.some(x => x.id !== p.id && x.ci === ci && x.estado === 'activo'), 'Ya hay otra credencial activa con esa cédula');
      Object.assign(p, { nombre: nombre, ci: ci, estancia: d.estancia, cargo: txt_(d.cargo, 40), telefono: telefono_(d.telefono).slice(0, 15), tipo: d.tipo, chapa: normChapa_(d.chapa), descripcion: txt_(d.descripcion, 80), hasta: hasta });
    }
    guardarPersona_(p); subirRev_(); log_(u, 'persona_' + op, p.id, detalle, b.appv);
    return Object.assign(estado_(u, b, true), { persona_id: p.id });
  });
}
/* ---------- en el portón: leer el QR es como escribir la chapa de un periódico ---------- */
/** Su visita abierta: la que se abrió con la credencial; si no, una que el portero cargó a mano con su cédula o con su chapa (nunca la de otra credencial: dos personas pueden venir en la misma moto). */
function abiertoDePersona_(p) { const l = leer_('vivo').filas.filter(v => v.estado === 'adentro'); return l.filter(v => v.persona === p.id)[0] || l.filter(v => !v.persona && p.ci && v.conductor_ci === p.ci)[0] || l.filter(v => !v.persona && p.chapa && mismaChapa_(v.chapa, p.chapa))[0] || null; }
function pasoPersona_(u, b) {
  exigirPortero_(u); const pid = String(b.pid || ''); exigir_(idValido_(pid), 'paso sin identificador');
  return conCandado_(() => {
    if (yaProcesado_('per_' + pid)) { const c = cache_(); let prev = {}; try { prev = JSON.parse(c.get('per_r_' + pid) || '{}'); } catch (e) {} return Object.assign(estado_(u, b, true), prev, { repetido: true }); }
    const p = personaPorId_(String(b.persona || '')); exigir_(p, 'Esa credencial no existe'); const porton = CONFIG.PORTONES.indexOf(b.porton) >= 0 ? b.porton : ''; exigir_(porton, 'Falta elegir el portón');
    const ms = horaTel_(b), v = abiertoDePersona_(p); const sentido = b.sentido === 'entrada' || b.sentido === 'salida' ? b.sentido : v ? 'salida' : 'entrada';
    // El portón ya se abrió: el paso se registra siempre. Si la credencial no estaba autorizada en ese momento, queda como visita con alerta.
    const vale = (p.estado === 'activo' && !(p.hasta && p.hasta < dia_(ms))) || (p.estado === 'baja' && Number(p.baja_ms) > ms); const fase = si_(parametros_().fase_implementacion); let id;
    const cerrar = (x, obs) => { x.estado = 'salio'; x.salida_en = iso_(ms); x.salida_ms = String(ms); x.salida_porton = porton; x.salida_por = u.nombre; x.salida_por_id = u.id; x.minutos = String(Math.max(0, Math.round((ms - Number(x.entrada_ms)) / 60000))); x.mini = ''; if (obs) x.salida_obs = obs; };
    const base = () => ({ id: pid, periodico: vale ? 'si' : '', fecha: dia_(ms), chapa: p.chapa, sin_chapa: p.chapa ? '' : 'si', conductor_nombre: p.nombre, conductor_ci: p.ci, destino: p.estancia, motivo: vale ? 'Periódico' : 'Trabajo', motivo_detalle: txt_((p.cargo || 'Funcionario') + (b.via === 'nombre' ? ' · credencial, buscado por el nombre' : ' · credencial QR'), 60), tipo: (CONFIG.TIPOS.indexOf(b.vehiculo) >= 0 && b.vehiculo) || p.tipo || 'otro', descripcion: p.descripcion, personas: '1', otras_personas: '0', alertas: '', foto_ci: p.foto_ci, foto_vehiculo: p.foto_vehiculo, foto_mini: p.foto_mini, persona: p.id, app_version: txt_(b.appv, 12) });
    if (sentido === 'salida' && v) { id = v.id; if (!v.persona) v.persona = p.id; if (!v.conductor_nombre) v.conductor_nombre = p.nombre; if (!v.conductor_ci) v.conductor_ci = p.ci; v.foto_baul = fotoDe_({ id: v.id, foto_baul: b.foto_baul }, b.fotos, 'baul'); cerrar(v); if (v.personas) v.personas_salida = v.personas; guardarMov_(v); }
    else if (sentido === 'salida') { id = pid; const n = Object.assign(base(), { estado: 'salio', entrada_en: '', entrada_ms: '', entrada_porton: '', salida_en: iso_(ms), salida_ms: String(ms), salida_porton: porton, salida_por: u.nombre, salida_por_id: u.id, salida_obs: 'Sin entrada registrada' + (fase ? ' (fase de implementación)' : ''), foto_baul: fotoDe_({ id: pid, foto_baul: b.foto_baul }, b.fotos, 'baul') }); if (!fase) agregarAlerta_(n, 'salida_sin_entrada'); nuevaFila_(n, ''); }
    else {
      if (v) { cerrar(v, 'Sin salida registrada: se cerró al volver a entrar' + (fase ? ' (fase de implementación)' : '')); v.salida_porton = ''; v.minutos = ''; if (!fase) agregarAlerta_(v, 'sin_salida'); guardarMov_(v); }
      id = pid; const n = Object.assign(base(), { estado: 'adentro', entrada_en: iso_(ms), entrada_ms: String(ms), entrada_porton: porton, salida_porton: '', entrada_por: u.nombre, entrada_por_id: u.id, entrada_recibida_en: iso_(Date.now()), foto_carga: fotoDe_({ id: pid, foto_baul: b.foto_baul }, b.fotos, 'baul') }); if (!vale) agregarAlerta_(n, 'credencial_invalida'); nuevaFila_(n, '');
    }
    if (txt_(b.ia_revision, 400)) { const w = vivoPorId_(id); if (w) { iaRevision_(w, b.ia_revision); guardarMov_(w); } }
    const r = { mov_id: id, sentido: sentido, vale: vale }; marcarProcesado_('per_' + pid); const c = cache_(); if (c) try { c.put('per_r_' + pid, JSON.stringify(r), 21600); } catch (e) {}
    subirRev_(); purgarVivo_(); proxPaso_(); log_(u, 'persona_' + sentido, id, p.nombre + ' · ' + porton + (b.via === 'nombre' ? ' · por el nombre' : ''), b.appv);
    return Object.assign(estado_(u, b, true), r);
  });
}
/** Hoy vino en otro vehículo que el de su credencial: se anota en el paso y, si es auto o camioneta, va la foto del baúl. */
function personaVehiculo_(u, b) {
  exigirPortero_(u); const veh = CONFIG.TIPOS.indexOf(b.vehiculo) >= 0 ? b.vehiculo : ''; exigir_(veh, 'Falta decir en qué vino');
  return conCandado_(() => {
    const v = vivoPorId_(String(b.id || '')); exigir_(v && v.persona, 'Ese paso ya no se puede cambiar'); const k = b.sentido === 'salida' ? 'foto_baul' : 'foto_carga'; v[k] = fotoDe_({ id: v.id, foto_baul: b.foto_baul }, b.fotos, 'baul') || v[k];
    if (v.tipo !== veh) { v.tipo = veh; v.chapa = ''; v.sin_chapa = 'si'; v.descripcion = 'Vino en otro vehículo que el de su credencial'; } iaRevision_(v, b.ia_revision); guardarMov_(v); subirRev_(); log_(u, 'persona_vehiculo', v.id, veh, b.appv); return estado_(u, b, true);
  });
}
/** El portero mira la foto y ve que quien muestra el QR es otra persona: el paso se deshace y la credencial queda marcada para que la administración la revise. */
function personaNoEs_(u, b) {
  exigirPortero_(u);
  return conCandado_(() => {
    const v = vivoPorId_(String(b.id || '')); exigir_(v && v.persona, 'Ese paso ya no se puede deshacer'); const p = personaPorId_(v.persona), ahora = Date.now(); const porton = v.salida_porton || v.entrada_porton;
    if (v.estado === 'salio' && Number(v.entrada_ms)) { ['salida_en', 'salida_ms', 'salida_porton', 'salida_por', 'salida_por_id', 'minutos', 'personas_salida', 'salida_obs'].forEach(k => { v[k] = ''; }); v.estado = 'adentro'; guardarMov_(v); }
    else { v.estado = 'anulado'; v.anulado_por = u.nombre; v.anulado_motivo = 'El QR lo mostró otra persona'; v.mini = ''; guardarMov_(v); borrar_('vivo', [v._fila]); }
    if (p) { p.aviso = txt_('El ' + diaHora_(ahora) + ' en ' + porton + ' otra persona mostró este QR (' + u.nombre + ')' + (p.aviso ? '. ' + p.aviso : ''), 500); guardarPersona_(p);
      if (si_(parametros_().aviso_novedades)) encolar_('novedad', Object.assign({}, v, { destino: p.estancia }), ['otra persona mostró la credencial de ' + p.nombre, vehiculoTxt_(v), 'La credencial quedó marcada para revisar', porton + ', ' + diaHora_(ahora)], 'noes_' + ahora); }
    subirRev_(); proxPaso_(); log_(u, 'persona_no_es', v.id, p ? p.nombre : '', b.appv);
    return estado_(u, b, true);
  });
}

/* ---------- consultas ---------- */
/* ---------- panel (pantalla de la TV / integración) ----------
   Lectura para el tablero: quién está adentro y lo que pasó en las últimas horas, cada uno con la foto de su chapa.
   La foto de la chapa es la de cerca del registro; si no la hay (periódicos, salidas, registros viejos), la última de cerca
   de esa chapa, y si tampoco, la del frente a la salida o la del vehículo. Las fotos se traen con la acción «foto». */
function panel_(u, b) {
  exigir_(u.rol === 'admin' || u.rol === 'visor', 'El panel es para el administrador o un usuario visualizador');
  const horas = Math.max(1, Math.min(168, Number(b.horas) || 24)); const desde = Date.now() - horas * 3600000;
  const veh = {}; leer_('vehiculos').filas.forEach(x => { if (x.ultima_foto_chapa) veh[canonChapa_(x.chapa)] = x.ultima_foto_chapa; });
  const item = f => {
    let fc = f.foto_chapa || '', de = fc ? 'chapa' : '';
    if (!fc && f.chapa && veh[canonChapa_(f.chapa)]) { fc = veh[canonChapa_(f.chapa)]; de = 'anterior'; }
    if (!fc && f.foto_salida) { fc = f.foto_salida; de = 'frente'; }
    if (!fc && f.foto_vehiculo) { fc = f.foto_vehiculo; de = 'vehiculo'; }
    return { id: f.id, estado: f.estado, periodico: f.periodico === 'si', chapa: f.chapa || '', pais: f.chapa_pais || '', sin_chapa: f.sin_chapa === 'si', tipo: f.tipo || '', tipo_txt: TIPO_TXT[f.tipo] || '', destino: f.destino || '', motivo: f.motivo || '', detalle: f.motivo_detalle || '', conductor: f.conductor_nombre || '',
      personas: ent_(f.personas, 0), personas_salida: f.personas_salida === '' || f.personas_salida === undefined ? null : ent_(f.personas_salida, 0), entrada_ms: Number(f.entrada_ms) || 0, entrada_porton: f.entrada_porton || '', salida_ms: Number(f.salida_ms) || 0, salida_porton: f.salida_porton || '',
      minutos: f.minutos === '' || f.minutos === undefined ? null : Number(f.minutos), limite_min: Number(f.limite_min) || null, alertas: lista_(f.alertas), ia_revision: f.ia_revision || '', foto_chapa: fc, foto_chapa_de: de, foto_vehiculo: f.foto_vehiculo || '', foto_salida: f.foto_salida || '', foto_baul: f.foto_baul || '', foto_carga: f.foto_carga || '' };
  };
  const filas = leer_('vivo').filas.filter(f => f.estado !== 'anulado');
  const adentro = filas.filter(f => f.estado === 'adentro').map(item).sort((a, c) => c.entrada_ms - a.entrada_ms);
  const ultimos = filas.filter(f => Math.max(Number(f.entrada_ms) || 0, Number(f.salida_ms) || 0) >= desde).map(item).map(x => Object.assign(x, { ultimo_ms: Math.max(x.entrada_ms, x.salida_ms) })).sort((a, c) => c.ultimo_ms - a.ultimo_ms).slice(0, 200);
  return { ok: true, v: VERSION, hora: Date.now(), horas: horas, portones: CONFIG.PORTONES, estancias: CONFIG.ESTANCIAS, adentro: adentro, ultimos: ultimos };
}
function movPub_(f) { const o = {}; COLS_MOV.forEach(k => o[k] = f[k] === undefined ? '' : f[k]); o.entrada_ms = Number(f.entrada_ms) || 0; o.salida_ms = Number(f.salida_ms) || 0; return o; }
function leerFilas_(hoja, filas) {
  // Lee filas completas juntando las que están seguidas (menos llamadas a la planilla).
  const h = hoja_(hoja), cab = cab_(hoja), out = []; const orden = filas.slice().sort((a, b) => a - b); let i = 0;
  while (i < orden.length) { let j = i; while (j + 1 < orden.length && orden[j + 1] === orden[j] + 1) j++; const v = h.getRange(orden[i], 1, j - i + 1, cab.length).getValues(); v.forEach(r => { const o = {}; cab.forEach((k, c) => o[k] = valor_(r[c])); out.push(o); }); i = j + 1; }
  return out;
}
function historial_(u, b) {
  const hoyD = dia_(Date.now()); const hasta = /^\d{4}-\d{2}-\d{2}$/.test(String(b.hasta)) ? b.hasta : hoyD; const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(b.desde)) ? b.desde : '';
  const q = txt_(b.q, 60).toUpperCase(); const qc = normChapa_(q); const limite = Math.max(1, Math.min(500, ent_(b.limite, 200))); const saltar = Math.max(0, ent_(b.saltar, 0));
  const f = { destino: txt_(b.destino, 40), motivo: txt_(b.motivo, 60), tipo: txt_(b.tipo, 20), porton: txt_(b.porton, 20), estado: txt_(b.estado, 20), alerta: txt_(b.alerta, 30), periodico: txt_(b.periodico, 5), chapa: normChapa_(b.chapa) };
  const hallados = []; let total = 0;
  const hs = hojasMov_().filter(n => { const y = n.slice(-4); return y <= hasta.slice(0, 4) && (!desde || y >= desde.slice(0, 4)); });
  for (let i = 0; i < hs.length; i++) {
    const h = hoja_(hs[i]), cab = cab_(hs[i]), n = h.getLastRow(); if (n < 2) continue;
    const ix = {}; cab.forEach((k, j) => ix[k] = j); const ancho = Math.min(cab.length, Math.max(LIVIANAS, ix.alertas + 1));
    const v = h.getRange(2, 1, n - 1, ancho).getValues();
    for (let j = v.length - 1; j >= 0; j--) {
      const r = v[j]; const g = k => valor_(r[ix[k]]); const fecha = g('fecha').slice(0, 10);
      if (fecha > hasta || (desde && fecha < desde)) continue;
      if (g('estado') === 'anulado' && !esAdmin_(u)) continue;
      if (f.estado && g('estado') !== f.estado) continue;
      if (f.destino && g('destino') !== f.destino) continue;
      if (f.motivo && g('motivo') !== f.motivo) continue;
      if (f.tipo && g('tipo') !== f.tipo) continue;
      if (f.porton && g('entrada_porton') !== f.porton && g('salida_porton') !== f.porton) continue;
      if (f.periodico === 'si' ? !si_(g('periodico')) : f.periodico === 'no' && si_(g('periodico'))) continue;
      if (f.alerta && lista_(g('alertas')).indexOf(f.alerta) < 0 && !(f.alerta === 'cualquiera' && g('alertas'))) continue;
      if (f.chapa && g('chapa') !== f.chapa) continue;
      if (q && !((qc && g('chapa').indexOf(qc) >= 0) || g('conductor_nombre').toUpperCase().indexOf(q) >= 0 || (qc && g('conductor_ci').indexOf(qc) >= 0))) continue;
      total++; if (total > saltar && hallados.length < limite) hallados.push({ hoja: hs[i], fila: j + 2 });
    }
  }
  const porHoja = {}; hallados.forEach(x => (porHoja[x.hoja] = porHoja[x.hoja] || []).push(x.fila));
  let filas = []; Object.keys(porHoja).forEach(hn => { filas = filas.concat(leerFilas_(hn, porHoja[hn]).map(movPub_)); });
  filas.sort((a, b2) => (b2.entrada_ms || b2.salida_ms) - (a.entrada_ms || a.salida_ms));
  return { ok: true, filas: filas, total: total, mas: total > saltar + hallados.length, hora: Date.now() };
}
const TIENE_BAUL_ = { auto: 1, camioneta: 1 }; // la foto del baúl se pide solo en auto o camioneta
/** El portero registró igual una foto que la IA marcó como mal sacada: queda anotado y con alerta para revisar. */
function iaRevision_(v, t) { t = txt_(t, 400); if (!t) return; v.ia_revision = v.ia_revision ? v.ia_revision + ' | ' + t : t; agregarAlerta_(v, 'foto_dudosa'); }
/** Une una salida sin entrada a la entrada abierta del mismo vehículo: la entrada queda cerrada con los datos de esa salida y la salida suelta, anulada. */
function unirSalida_(u, b, s, hoja, v, nota) {
  const como = b.como || 'al corregir la chapa';
  { const sv = vivoPorId_(s.id); if (sv) s = sv; } // si la salida suelta sigue en la base viva, se trabaja sobre esa fila (que guarda también la del historial)
  const p = parametros_(), ms = Number(s.salida_ms) || Date.now(), min = Math.max(0, Math.round((ms - Number(v.entrada_ms)) / 60000));
  ['salida_en', 'salida_ms', 'salida_porton', 'salida_por', 'salida_por_id', 'personas_salida', 'revisado', 'foto_salida', 'docs_salida', 'foto_baul'].forEach(k => { if (s[k]) v[k] = s[k]; });
  v.estado = 'salio'; v.minutos = String(min); v.mini = '';
  v.salida_obs = [s.salida_obs, 'Salida registrada sin entrada con la chapa ' + (s.chapa ? fmtChapa_(s.chapa) : 'vacía') + '; unida ' + como].filter(Boolean).join(' · ');
  v.chapa_corregida = v.chapa_corregida ? v.chapa_corregida + ' | ' + nota : nota;
  if (s.ia_revision) iaRevision_(v, s.ia_revision);
  const lim = limiteMov_(v, p); if (lim > 0 && min > lim) { agregarAlerta_(v, v.destino === CONFIG.PASO ? 'paso_demora' : 'tiempo_excedido'); v.limite_min = String(lim); }
  if (!si_(v.periodico) && s.personas_salida !== '' && s.personas_salida !== undefined && String(s.personas_salida) !== String(v.personas)) agregarAlerta_(v, 'personas_no_coinciden');
  guardarMov_(v);
  s.estado = 'anulado'; s.anulado_por = u.nombre; s.anulado_motivo = 'Unida a la entrada ' + v.id + ' ' + como; s.chapa_corregida = s.chapa_corregida ? s.chapa_corregida + ' | ' + nota : nota;
  if (s.hoja && s._fila && vivoPorId_(s.id) === s) guardarMov_(s); else { s.actualizado_en = iso_(Date.now()); escribir_(hoja, s); }
  subirRev_(); purgarVivo_(); log_(u, 'salida_unida', v.id, nota + ' · salida ' + s.id + ' · ' + duracionTxt_(min), b.appv);
  return Object.assign(estado_(u, b, true), { mov_id: v.id, unida: true });
}
/* ================= revisión de registros por la IA =================
   Cada hora (y cuando el administrador lo pide) se buscan entradas que siguen «adentro» pero que en realidad salieron:
   A) una salida registrada «sin entrada» con una chapa casi igual o la misma cédula (chapa mal escrita a la salida);
   B) la misma chapa (casi igual) o la misma cédula volvió a entrar después, sin que se registrara la salida.
   Las reglas eligen los pares posibles; la IA mira los dos registros y dice si son el mismo vehículo. Si está segura y la
   corrección automática está encendida, une la salida o cierra la entrada; si duda, la entrada queda marcada para revisar. */
const IA_REV_ESQ_ = { type: 'object', additionalProperties: false, required: ['mismo', 'confianza', 'explicacion'], properties: { mismo: { type: 'boolean' }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] }, explicacion: { type: 'string' } } };
function chapaParecida_(a, b) {
  if (!a || !b) return false; if (mismaChapa_(a, b)) return true; a = canonChapa_(a); b = canonChapa_(b);
  if (Math.min(a.length, b.length) >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) { const d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i); return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]); }
  const l = a.length > b.length ? a : b, c = a.length > b.length ? b : a; for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === c) return true; return false;
}
const ciIgual_ = (a, b) => !!a && !!b && String(a).length >= 5 && String(a) === String(b);
function regTxt_(v, rol) {
  return rol + ': chapa ' + (v.chapa ? fmtChapa_(v.chapa) : '(sin chapa)') + ' · ' + (TIPO_TXT_[v.tipo] || v.tipo || 'vehículo') + (v.descripcion ? ' (' + v.descripcion + ')' : '') +
    ' · conductor ' + (v.conductor_nombre || 'sin nombre') + (v.conductor_ci ? ', CI ' + v.conductor_ci : '') + ' · ' +
    (v.entrada_en ? 'entró ' + v.entrada_en + ' por ' + (v.entrada_porton || '?') + ' a ' + (v.destino || '?') + ' (' + (v.motivo || '') + ')' : 'sin entrada') +
    (v.salida_en ? ' · salió ' + v.salida_en + ' por ' + (v.salida_porton || '?') : '') + (v.personas ? ' · ' + v.personas + ' persona(s)' : '') + (v.personas_salida ? ' · salieron ' + v.personas_salida : '');
}
const TIPO_TXT_ = { auto: 'auto', camioneta: 'camioneta', camion: 'camión', moto: 'moto', bicicleta: 'bicicleta', a_pie: 'a pie', maquinaria: 'máquina', otro: 'otro' };
function revisionIA_(manual) {
  const p = parametros_(); if (!manual && !si_(p.revision_ia)) return { revisados: 0 };
  const auto = si_(p.revision_ia_auto), ahora = Date.now(), desde = ahora - 10 * 86400000;
  let hechos = {}; try { hechos = JSON.parse(prop_('IA_REV_HECHOS') || '{}'); } catch (e) {}
  const abiertos = leer_('vivo').filas.filter(v => v.estado === 'adentro' && !si_(v.periodico) && Number(v.entrada_ms) && (v.chapa || v.conductor_ci));
  if (!abiertos.length) return { revisados: 0 };
  const hs = hojasMov_().slice(0, 2); let regs = []; hs.forEach(n => { regs = regs.concat(leer_(n).filas.map(f => Object.assign(f, { _hoja: n }))); });
  regs = regs.filter(r => r.estado !== 'anulado' && (Number(r.salida_ms) || Number(r.entrada_ms)) >= desde);
  const pares = [];
  regs.forEach(r => {
    if (/^s/.test(r.id) && r.estado === 'salio' && !Number(r.entrada_ms)) // A) salida suelta
      abiertos.forEach(v => { if (Number(v.entrada_ms) < Number(r.salida_ms) && (chapaParecida_(v.chapa, r.chapa) || ciIgual_(v.conductor_ci, r.conductor_ci))) pares.push({ tipo: 'A', v: v, r: r }); });
    else if (Number(r.entrada_ms)) // B) entrada posterior
      abiertos.forEach(v => { if (r.id !== v.id && Number(r.entrada_ms) > Number(v.entrada_ms) + 30 * 60000 && (chapaParecida_(v.chapa, r.chapa) || ciIgual_(v.conductor_ci, r.conductor_ci))) pares.push({ tipo: 'B', v: v, r: r }); });
  });
  const res = { revisados: 0, unidas: 0, cerradas: 0, marcadas: 0 }; const usados = {};
  pares.sort((x, y) => (x.tipo === 'A' ? 0 : 1) - (y.tipo === 'A' ? 0 : 1));
  for (let i = 0; i < pares.length && res.revisados < 25; i++) {
    const pr = pares[i], clave = pr.v.id + '|' + pr.r.id; if (hechos[clave] || usados[pr.v.id] || usados[pr.r.id]) continue;
    const v = vivoPorId_(pr.v.id); if (!v || v.estado !== 'adentro') continue;
    const pregunta = 'Usted revisa los registros de la portería de unas estancias en Paraguay. Los porteros a veces escriben mal la chapa (un carácter cambiado, letras parecidas como I/L/1, O/0, E/F, V/Y, D/E, la chapa incompleta, o la moto con letras y números invertidos), leen mal un dígito de la cédula o se olvidan de registrar una salida.\n' +
      (pr.tipo === 'A' ? 'El registro A es una ENTRADA que sigue abierta (figura adentro). El registro B es una SALIDA que se registró «sin entrada» porque no se encontró la entrada. ¿B es la salida del mismo vehículo de A?' :
        'El registro A es una ENTRADA que sigue abierta (figura adentro). El registro B es una ENTRADA POSTERIOR. Si es el mismo vehículo, o la misma persona que volvió a entrar desde afuera, A salió sin que se registrara. ¿A ya salió antes de B?') +
      '\n' + regTxt_(v, 'A') + '\n' + regTxt_(pr.r, 'B') +
      '\nResponda con "mismo" (true si se trata del mismo vehículo/salida, o en el caso de la entrada posterior, si A salió antes de B), "confianza" (alta solo si los datos coinciden claramente: misma cédula, o chapa con un solo error típico y el mismo tipo de vehículo y horarios coherentes) y "explicacion" corta en español.';
    const x = iaTexto_(pregunta, IA_REV_ESQ_); res.revisados++;
    if (!x.o) { if (/ANTHROPIC_API_KEY/.test(x.error)) break; continue; }
    const o = x.o;
    if (o.mismo && o.confianza === 'media') (res.pendientes = res.pendientes || []).push({ tipo: pr.tipo, v: pr.v.id, r: pr.r.id, expl: txt_(o.explicacion, 110) }); // la duda la resuelven las fotos, fuera del candado
    hechos[clave] = (o.mismo ? 'si' : 'no') + ':' + o.confianza; const expl = txt_(o.explicacion, 200);
    if (!o.mismo || o.confianza === 'baja') continue;
    const uIA = { id: 'ia', nombre: 'Revisión IA' };
    if (o.confianza === 'alta' && auto) {
      usados[v.id] = 1; usados[pr.r.id] = 1;
      if (pr.tipo === 'A') { unirSalida_(uIA, {}, pr.r, pr.r._hoja, v, 'Revisión de la IA: ' + expl); res.unidas++; }
      else { cerrarPorReingreso_(uIA, v, pr.r, expl); res.cerradas++; }
    } else if (lista_(v.alertas).indexOf('revisar_ia') < 0) {
      v.ia_revision = (v.ia_revision ? v.ia_revision + ' | ' : '') + 'Sugerencia de la IA (' + o.confianza + '): ' + expl + ' [' + (pr.tipo === 'A' ? 'salida ' : 'entrada posterior ') + pr.r.id + ', chapa ' + (pr.r.chapa || 'sin chapa') + ']';
      agregarAlerta_(v, 'revisar_ia'); guardarMov_(v); res.marcadas++;
    }
  }
  const ks = Object.keys(hechos); if (ks.length > 600) ks.slice(0, ks.length - 500).forEach(k => delete hechos[k]);
  PropertiesService.getScriptProperties().setProperty('IA_REV_HECHOS', JSON.stringify(hechos));
  if (res.unidas || res.cerradas || res.marcadas) { subirRev_(); proxPaso_(); }
  return res;
}
function cerrarPorReingreso_(uIA, v, r, expl) {
  const ms = Number(r.entrada_ms); v.estado = 'salio'; v.salida_en = r.entrada_en; v.salida_ms = String(ms); v.salida_por = uIA.nombre; v.salida_por_id = uIA.id;
  v.salida_obs = 'Cerrado por la revisión de la IA (salió a más tardar cuando volvió a entrar, ' + r.entrada_en + '): ' + expl; v.minutos = String(Math.max(0, Math.round((ms - Number(v.entrada_ms)) / 60000))); v.mini = '';
  agregarAlerta_(v, 'cerrado_ia'); guardarMov_(v); log_(uIA, 'ia_cierra', v.id, expl + ' · ' + r.id, '');
}
/** ¿Las fotos de los dos registros son del mismo vehículo? Devuelve lo que coincide, o '' si no hay fotos o no está segura. */
function fotosIguales_(v, r, esSalida) {
  const id = esSalida ? r.foto_salida : r.foto_vehiculo; if (!id || !v.foto_vehiculo) return '';
  try { const x = buscarConfirmar_(fotoB64_(id), [v], esSalida ? 'salida' : 'reingreso', Number(esSalida ? r.salida_ms : r.entrada_ms)); const c = (x.candidatos || [])[0]; return c && c.parecido === 'alto' ? c.coincide || 'mismo vehículo' : ''; } catch (e) { return ''; }
}
/** Vuelve a leer la planilla y corrige adentro del candado: lo único que puede hacer esperar al portón, uno o dos segundos por registro. */
function corregirEnCandado_(fn) { return conCandado_(() => { Object.keys(TABLAS_).forEach(n => delete TABLAS_[n]); const ok = fn(); if (ok) { subirRev_(); proxPaso_(); } flushLog_(); return ok; }); }
/** Pares que la revisión por texto dejó en confianza media: si las fotos coinciden con parecido alto, se corrigen. */
function dudasPorFotos_(l) {
  const u = { id: 'ia', nombre: 'Revisión IA' }; let n = 0;
  l.slice(0, 6).forEach(d => { const v = vivoPorId_(d.v), m = buscarMov_(d.r); if (!v || !m) return; const f = fotosIguales_(v, m.fila, d.tipo === 'A'); if (!f) return;
    if (corregirEnCandado_(() => { const w = vivoPorId_(d.v), k = buscarMov_(d.r); if (!w || w.estado !== 'adentro' || !k || k.fila.estado === 'anulado') return false; const nota = d.expl + ' · Las fotos coinciden: ' + f;
      if (d.tipo === 'A') { if (Number(k.fila.entrada_ms)) return false; unirSalida_(u, { como: 'por la revisión de las fotos' }, k.fila, k.hoja, w, 'Revisión de la IA: ' + nota); } else cerrarPorReingreso_(u, w, k.fila, nota); return true; })) n++; });
  return n;
}
/* ---------- revisión por las FOTOS (v1.22.0) ----------
   Para lo que entra o sale SIN CHAPA y sin cédula, que las reglas de arriba no pueden emparejar:
   A) una salida suelta con foto → la entrada abierta del mismo vehículo (se unen);
   B) una moto que sigue «adentro» sin chapa y que volvió a entrar después (se cierra a esa hora).
   Solo corrige cuando la IA da parecido ALTO con UNA sola. Trabaja fuera del candado: el portón no espera; cada corrección entra al candado
   y vuelve a leer el registro. Cada caso se mira una vez (los abiertos, de nuevo a los 3 días). Se enciende con el parámetro revision_fotos. */
function revisionFotos_(aplicar, hasta) {
  const res = { salidas: 0, abiertos: 0, unidas: 0, cerradas: 0, dudas: 0, errores: 0 }; if (!prop_('ANTHROPIC_API_KEY')) return res;
  const DIA = 86400000, ahora = Date.now(), uIA = { id: 'ia', nombre: 'Revisión IA' }; let hechos = {}; try { hechos = JSON.parse(prop_('IA_FOTO_HECHOS') || '{}'); } catch (e) {}
  const k = id => String(id).slice(0, 12), ver = t => { if (!aplicar) console.log(t); };
  const abiertos = leer_('vivo').filas.filter(v => v.estado === 'adentro' && !si_(v.periodico) && Number(v.entrada_ms) && v.foto_vehiculo);
  let regs = []; hojasMov_().slice(0, 2).forEach(n => { regs = regs.concat(leer_(n).filas.filter(r => r.estado !== 'anulado' && !si_(r.periodico) && (Number(r.salida_ms) || Number(r.entrada_ms)) >= ahora - 16 * DIA)); });
  const cerrados = {}, enCandado = corregirEnCandado_;
  const sueltas = regs.filter(r => /^s/.test(r.id) && r.estado === 'salio' && !Number(r.entrada_ms) && r.foto_salida && !r.chapa && !hechos[k(r.id)]).sort((x, y) => y.salida_ms - x.salida_ms);
  for (let i = 0; i < sueltas.length && Date.now() < hasta; i++) {
    const s = sueltas[i], ms = Number(s.salida_ms); const fichas = buscarFichas_(abiertos.filter(v => !cerrados[v.id] && Number(v.entrada_ms) < ms)); if (!fichas.length) { hechos[k(s.id)] = ahora; continue; }
    let x; try { x = buscarComparar_(fotoB64_(s.foto_salida), fichas, 'salida', ms); } catch (e) { x = { error: String(e.message || e) }; } if (x.error) { res.errores++; if (/API_KEY|429|529/.test(x.error)) break; continue; }
    res.salidas++; hechos[k(s.id)] = ahora; const altos = (x.candidatos || []).filter(c => c.parecido === 'alto'); if (altos.length !== 1) { if ((x.candidatos || []).length) { res.dudas++; ver('DUDA salida ' + s.id + ' (' + s.salida_en + '): ' + x.candidatos.map(c => c.id + ' ' + c.parecido + ' «' + c.coincide + '»').join(' | ')); } continue; }
    const c = altos[0]; cerrados[c.id] = 1; ver('UNIR salida ' + s.id + ' (' + s.salida_en + ') con entrada ' + c.id + ': ' + c.coincide); res.unidas++;
    if (aplicar && !enCandado(() => { const v = vivoPorId_(c.id), m = buscarMov_(s.id); if (!v || v.estado !== 'adentro' || !m || m.fila.estado !== 'salio' || Number(m.fila.entrada_ms)) return false; unirSalida_(uIA, { como: 'por la revisión de las fotos' }, m.fila, m.hoja, v, 'Revisión de las fotos: ' + c.coincide); return true; })) res.unidas--;
  }
  const sinCh = abiertos.filter(v => !cerrados[v.id] && !v.chapa && v.tipo === 'moto' && ahora - v.entrada_ms > 12 * 3600000 && !(hechos[k(v.id)] > ahora - 3 * DIA)).sort((x, y) => x.entrada_ms - y.entrada_ms);
  for (let i = 0; i < sinCh.length && Date.now() < hasta; i++) {
    const v = sinCh[i], t = Number(v.entrada_ms); const fichas = regs.filter(r => r.id !== v.id && r.tipo === 'moto' && r.foto_vehiculo && Number(r.entrada_ms) > t + 30 * 60000 && Number(r.entrada_ms) < t + 6 * DIA).sort((x, y) => x.entrada_ms - y.entrada_ms).slice(0, 300); if (!fichas.length) continue;
    let x; try { x = buscarComparar_(fotoB64_(v.foto_vehiculo), fichas, 'reingreso', t); } catch (e) { x = { error: String(e.message || e) }; } if (x.error) { res.errores++; if (/API_KEY|429|529/.test(x.error)) break; continue; }
    res.abiertos++; hechos[k(v.id)] = ahora; const altos = (x.candidatos || []).filter(c => c.parecido === 'alto'); if (!altos.length) { if ((x.candidatos || []).length) { res.dudas++; ver('DUDA abierto ' + v.id + ' (' + v.entrada_en + '): ' + x.candidatos.map(c => c.id + ' ' + c.parecido + ' «' + c.coincide + '»').join(' | ')); } continue; }
    const r = altos.map(c => Object.assign({ coincide: c.coincide }, fichas.filter(f => f.id === c.id)[0])).sort((p, q) => p.entrada_ms - q.entrada_ms)[0]; // la primera vez que volvió a entrar
    ver('CERRAR ' + v.id + ' (' + v.entrada_en + '): volvió a entrar ' + r.entrada_en + ' [' + r.id + ']: ' + r.coincide); res.cerradas++;
    if (aplicar && !enCandado(() => { const w = vivoPorId_(v.id); if (!w || w.estado !== 'adentro') return false; cerrarPorReingreso_(uIA, w, r, 'Las fotos coinciden: ' + r.coincide); return true; })) res.cerradas--;
  }
  if (aplicar) { Object.keys(hechos).forEach(x => { if (hechos[x] < ahora - 16 * DIA) delete hechos[x]; }); const ks = Object.keys(hechos).sort((a, b) => hechos[a] - hechos[b]); ks.slice(0, Math.max(0, ks.length - 260)).forEach(x => delete hechos[x]); setProp_('IA_FOTO_HECHOS', JSON.stringify(hechos)); }
  return res;
}
/** Para ejecutar desde el editor: muestra lo que corregiría la revisión por las fotos, sin tocar nada. */
function verRevisionFotos() { console.log('RESULTADO (simulación): ' + JSON.stringify(revisionFotos_(false, Date.now() + 280000))); }
/** Pares de salida suelta y entrada abierta ya comparados foto por foto el 27/12/2026. Se corre UNA vez desde el editor; repetirlo no cambia nada. */
const PARES_REVISADOS_ = { unir: [
    ['s5e68a341fe4a9c12e4', 'm0a5c210893e14b0f0f', 'mismo dibujo de Sonic en el guardabarros, tanque Star rojo'],
    ['s575b3af66b5bd1a8d1', 'mf3100ae3290a8bfbe7', 'Star azul con protectores de manos azules, mismo día'],
    ['s7cf4c72be4a784274a', 'm94c0ffcab59b630641', 'Taiga azul con frente negro, misma cédula'],
    ['s09dfccbc11be5f8db8', 'm35abca46f10367b81b', 'Star negra, faro cuadrado, cables sueltos y etiqueta en el tanque'],
    ['sa81d1219076e9a6bce', 'm6437ffaa0f329ff882', 'Star negra de Centurión, chapa 272 ABGR'],
    ['sa8598e9d3d0f8584e2', 'mbe1f2090cf98cfa9c3', 'Star azul con protectores de manos azules'],
    ['s84ca243514a23fe8ff', 'm6ceb50bf24835ccee3', 'chapa mal escrita: AAGM 197'],
    ['sd6b78324ce2e98c430', 'm98b0888e679545ec72', 'chapa mal escrita: ACAR 082'],
    ['s4ae5ad79a9e553c48a', 'm0f964e64a43e7e251a', 'a la salida se escribió AANUO52 con la letra O']
  ], reingreso: [
    ['m8c79eda0078357011b', 'mbe1f2090cf98cfa9c3', 'misma Star azul con protectores de manos'],
    ['m014884410b68649875', 'm6437ffaa0f329ff882', 'misma Star negra con adhesivos rojos en la horquilla'],
    ['m5df1b1cd7e97f331aa', 'mcd5f1025630c88502a', 'Star negra con blanco, mismo conductor'],
    ['m1f197828de2df888fd', 'me33fad09d3071d71da', 'chapa mal escrita: AAVU 737'],
    ['m9d63afe24798a1df04', 'mf555762773bbb7d141', 'chapa mal escrita: WFAO 783'],
    ['m6f3ebb4e6f5b25476e', 'm7659e2f4008be53623', 'chapa mal escrita: BGO 092']
  ] };
function unirParesRevisados() {
  const u = { id: 'ia', nombre: 'Revisión IA' }; let n = 0;
  conCandado_(() => {
    PARES_REVISADOS_.unir.forEach(p => { const v = vivoPorId_(p[1]), m = buscarMov_(p[0]); if (!v || v.estado !== 'adentro' || !m || m.fila.estado !== 'salio' || Number(m.fila.entrada_ms)) { console.log('ya estaba: ' + p[1]); return; }
      unirSalida_(u, { como: 'por la revisión de las fotos' }, m.fila, m.hoja, v, 'Revisión de las fotos (27/12): ' + p[2]); n++; console.log('unida: ' + p[1] + ' · ' + p[2]); });
    PARES_REVISADOS_.reingreso.forEach(p => { const v = vivoPorId_(p[0]), m = buscarMov_(p[1]); if (!v || v.estado !== 'adentro' || !m || !(Number(m.fila.entrada_ms) > Number(v.entrada_ms))) { console.log('ya estaba: ' + p[0]); return; }
      cerrarPorReingreso_(u, v, m.fila, 'Las fotos coinciden (27/12): ' + p[2]); n++; console.log('cerrada: ' + p[0] + ' · ' + p[2]); });
    if (n) { subirRev_(); proxPaso_(); } flushLog_();
  });
  console.log('RESULTADO: ' + n + ' registros corregidos.');
}
/** Disparador de cada hora (y función para correr a mano desde el editor). */
function revisionIA() {
  const t0 = Date.now(); const r = conCandado_(() => { const x = revisionIA_(false); flushLog_(); return x; });
  if (si_(parametros_().revision_fotos)) { r.por_fotos = dudasPorFotos_(r.pendientes || []); r.fotos = revisionFotos_(true, t0 + 270000); } Logger.log(JSON.stringify(r)); return r;
}
function revisionIAAhora_(u, b) { exigirAdmin_(u); return conCandado_(() => { const r = revisionIA_(true); log_(u, 'revision_ia', '', JSON.stringify(r), b.appv); return Object.assign(estado_(u, b, true), { revision: r }); }); }
function chapaCorregir_(u, b) {
  // El portero o el administrador corrigen la chapa mal anotada de un registro. Queda la chapa anterior, quién y cuándo.
  exigir_(u.rol === 'portero' || esAdmin_(u), 'Solo el portero o el administrador pueden corregir la chapa');
  const nueva = normChapa_(b.chapa); exigir_(nueva.length >= 3, 'Escriba la chapa correcta');
  return conCandado_(() => {
    const id = String(b.id || ''); let v = vivoPorId_(id), hoja = '', f = v;
    if (!v) { const r = buscarMov_(id); exigir_(r && r.fila, 'registro desconocido'); f = r.fila; hoja = r.hoja; }
    exigir_(f.estado !== 'anulado', 'El registro está anulado');
    const vieja = String(f.chapa || '');
    const esSuelta = f.estado === 'salio' && !f.entrada_ms && /^s/.test(id);
    if (vieja === nueva && !esSuelta) return Object.assign(estado_(u, b, true), { mov_id: id });
    if (f.estado === 'adentro') { const otro = abiertoPorChapa_(nueva); exigir_(!otro || otro.id === id, 'La chapa ' + fmtChapa_(nueva) + ' ya figura adentro en otro registro'); }
    const pais = /^[A-Z]{2}$/.test(String(b.pais || '')) ? String(b.pais) : '';
    const nota = (vieja ? fmtChapa_(vieja) : 'sin chapa') + ' → ' + fmtChapa_(nueva) + ' · ' + u.nombre + ' · ' + iso_(Date.now()) + (txt_(b.motivo, 120) ? ' · ' + txt_(b.motivo, 120) : '');
    // Una salida registrada «sin entrada» cuya chapa corregida es la de un vehículo que figura adentro es la salida de ese vehículo: se unen.
    if (esSuelta) { const ab = abiertoPorChapa_(nueva); if (ab) return unirSalida_(u, b, f, hoja, ab, nota); }
    if (vieja === nueva) return Object.assign(estado_(u, b, true), { mov_id: id });
    f.chapa = nueva; f.chapa_pais = pais; f.sin_chapa = ''; f.chapa_corregida = f.chapa_corregida ? f.chapa_corregida + ' | ' + nota : nota;
    if (v) guardarMov_(v); else { f.actualizado_en = iso_(Date.now()); escribir_(hoja, f); }
    // Índice de vehículos: la visita pasa a la chapa correcta; la chapa equivocada deja de figurar como conocida si era su única visita.
    const t = leer_('vehiculos'), ahora = String(Date.now());
    const ant = vieja ? t.filas.filter(x => x.chapa === vieja)[0] : null;
    if (ant) { const n = Math.max(0, ent_(ant.visitas, 0) - 1); ant.visitas = String(n); if (!n) ant.ultimo_sentido = ''; ant.actualizado_ms = ahora; escribir_('vehiculos', ant); }
    const ix = t.filas.filter(x => x.chapa === nueva)[0];
    if (ix && (Number(ix.ultima_ms) || 0) > (Number(f.entrada_ms) || 0)) { ix.visitas = String(ent_(ix.visitas, 0) + 1); ix.actualizado_ms = ahora; escribir_('vehiculos', ix); }
    else if (f.entrada_ms) indiceVehiculo_(f, f.estado === 'adentro' ? 'entrada' : 'salida');
    subirRev_(); log_(u, 'chapa_corregir', id, nota, b.appv);
    return Object.assign(estado_(u, b, true), { mov_id: id });
  });
}
function movUno_(u, b) {
  const id = String(b.id || ''); exigir_(idValido_(id), 'registro desconocido');
  const v = vivoPorId_(id); if (v) return { ok: true, mov: vivoPub_(v), hora: Date.now() };
  const r = buscarMov_(id); exigir_(r && r.fila, 'registro desconocido');
  return { ok: true, mov: movPub_(r.fila), hora: Date.now() };
}
function vehiculo_(u, b) {
  const chapa = normChapa_(b.chapa); exigir_(chapa.length >= 3, 'chapa demasiado corta');
  const ix = leer_('vehiculos').filas.filter(x => mismaChapa_(x.chapa, chapa))[0] || null; const lista = chapaLista_(chapa); const abierto = abiertoPorChapa_(chapa);
  const r = historial_(u, { chapa: chapa, limite: 15 });
  return { ok: true, chapa: chapa, indice: ix ? { visitas: ent_(ix.visitas, 0), primera_vez: ix.primera_vez, ultima_entrada: ix.ultima_entrada, ultimo_destino: ix.ultimo_destino, ultimo_motivo: ix.ultimo_motivo, ultimo_tipo: ix.ultimo_tipo, ultimo_conductor: ix.ultimo_conductor, ultima_ci: ix.ultima_ci, ultima_descripcion: ix.ultima_descripcion } : null,
    lista: lista && u.rol !== 'visor' ? { tipo: lista.tipo, categoria: lista.categoria, titular: lista.titular, hasta: String(lista.hasta || '').slice(0, 10), nota: lista.nota } : null, abierto: abierto ? vivoPub_(abierto) : null, visitas: r.filas, total: r.total, hora: Date.now() };
}

/* ---------- administración ---------- */
function anular_(u, b) {
  exigirAdmin_(u); const motivo = txt_(b.motivo, 200); exigir_(motivo, 'Escriba el motivo de la anulación');
  return conCandado_(() => {
    const id = String(b.id || ''); const v = vivoPorId_(id);
    if (v) { v.estado = 'anulado'; v.anulado_por = u.nombre; v.anulado_motivo = motivo; v.mini = ''; guardarMov_(v); borrar_('vivo', [v._fila]); }
    else { const r = buscarMov_(id); exigir_(r && r.fila, 'registro desconocido'); r.fila.estado = 'anulado'; r.fila.anulado_por = u.nombre; r.fila.anulado_motivo = motivo; r.fila.actualizado_en = iso_(Date.now()); escribir_(r.hoja, r.fila); }
    subirRev_(); proxPaso_(); log_(u, 'anular', id, motivo, b.appv);
    return estado_(u, b, true);
  });
}
/** Da de baja una visita abierta que ya salió sin que se registrara. La hora real de salida no se sabe: 'minutos' queda vacío para no ensuciar los promedios. */
function bajaMov_(u, v, motivo, ms) {
  v.estado = 'salio'; v.salida_en = iso_(ms); v.salida_ms = String(ms); v.salida_porton = ''; v.salida_por = u.nombre; v.salida_por_id = u.id; v.salida_obs = 'Cerrado por administración: ' + motivo; v.minutos = ''; v.mini = ''; agregarAlerta_(v, 'cerrado_admin'); guardarMov_(v);
}
function cerrar_(u, b) {
  exigirAdmin_(u); const motivo = txt_(b.motivo, 200); exigir_(motivo, 'Escriba por qué se cierra sin salida');
  return conCandado_(() => {
    const v = vivoPorId_(String(b.id || '')); exigir_(v && v.estado === 'adentro', 'Ese registro ya no figura adentro');
    bajaMov_(u, v, motivo, Date.now());
    subirRev_(); proxPaso_(); log_(u, 'cerrar', v.id, motivo, b.appv);
    return estado_(u, b, true);
  });
}
/** Baja de varios a la vez (v1.21.0). El app manda la lista que el administrador vio y dejó marcada, de a tandas: el candado se suelta entre una y otra y los porteros siguen registrando. */
function cerrarLote_(u, b) {
  exigirAdmin_(u); const motivo = txt_(b.motivo, 200); exigir_(motivo, 'Escriba por qué se cierran sin salida');
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x, i, l) => idValido_(x) && l.indexOf(x) === i); exigir_(ids.length, 'No hay registros marcados'); exigir_(ids.length <= 25, 'Son demasiados para una sola tanda');
  return conCandado_(() => {
    const ms = Date.now(); let cerrados = 0;
    ids.forEach(id => { const v = vivoPorId_(id); if (!v || v.estado !== 'adentro') return; bajaMov_(u, v, motivo, ms); log_(u, 'cerrar', id, motivo + ' (varios)', b.appv); cerrados++; });
    if (cerrados) { subirRev_(); proxPaso_(); }
    return Object.assign(estado_(u, b, true), { cerrados: cerrados, omitidos: ids.length - cerrados });
  });
}
function usuariosLista_(u) {
  exigirAdmin_(u);
  return { ok: true, usuarios: leer_('usuarios').filas.map(f => ({ id: f.id, nombre: f.nombre, rol: f.rol, telefono: f.telefono, idioma: f.idioma || 'es', estancias: lista_(f.estancias), avisos: avisosDe_(f.avisos), porton: f.porton, token_pista: f.token_pista, activo: si_(f.activo), nota: f.nota, creado_en: f.creado_en, ultimo_acceso: f.ultimo_acceso })) };
}
function usuarioGuardar_(u, b) {
  exigirAdmin_(u); const d = b.usuario || {};
  return conCandado_(() => {
    const t = leer_('usuarios'); let f = d.id ? t.filas.filter(x => x.id === String(d.id))[0] : null; exigir_(!d.id || f, 'usuario desconocido');
    const nombre = txt_(d.nombre, 80); exigir_(nombre, 'Falta el nombre');
    const rol = ['admin', 'portero', 'visor'].indexOf(d.rol) >= 0 ? d.rol : ''; exigir_(rol, 'Falta el papel');
    const activo = d.activo === undefined ? true : !!d.activo && d.activo !== 'no';
    exigir_(!t.filas.some(x => x !== f && x.nombre.toLowerCase() === nombre.toLowerCase() && si_(x.activo)), 'Ya hay un usuario activo con ese nombre');
    if (f && f.rol === 'admin' && si_(f.activo) && (rol !== 'admin' || !activo)) exigir_(t.filas.some(x => x !== f && x.rol === 'admin' && si_(x.activo)), 'Tiene que quedar al menos un administrador activo');
    const tel = telefono_(d.telefono); exigir_(!String(d.telefono || '').trim() || tel.length >= 10, 'El teléfono no parece válido (con código de país: 595…)');
    const est = lista_(d.estancias).filter(e => e === '*' || CONFIG.ESTANCIAS.indexOf(e) >= 0);
    const datos = { nombre: nombre, rol: rol, telefono: tel, idioma: d.idioma === 'pt_BR' ? 'pt_BR' : 'es', estancias: est.join(','), avisos: avisosGuardar_(d.avisos), porton: CONFIG.PORTONES.indexOf(d.porton) >= 0 ? d.porton : '', activo: activo ? 'si' : 'no', nota: txt_(d.nota, 200) };
    let token = '';
    if (!f) { token = tokenNuevo_(); f = Object.assign({ id: nuevoId_('u'), token: token, token_hash: hashToken_(token), token_pista: token.slice(-4), creado_en: iso_(Date.now()), creado_por: u.nombre, ultimo_acceso: '' }, datos); agregar_('usuarios', f); log_(u, 'usuario_nuevo', f.id, nombre + ' · ' + rol, b.appv); }
    else { Object.assign(f, datos); if (b.nuevo_token) { token = tokenNuevo_(); f.token = token; f.token_hash = hashToken_(token); f.token_pista = token.slice(-4); } escribir_('usuarios', f); log_(u, b.nuevo_token ? 'usuario_token' : 'usuario_editar', f.id, nombre + ' · ' + rol + (activo ? '' : ' · baja'), b.appv); }
    olvidarUsuarios_();
    const r = usuariosLista_(u); r.id = f.id; if (token) { r.token = token; r.enlace = (prop_('APP_URL') || CONFIG.APP_URL) + '#t=' + token; }
    return r;
  });
}
function chapaGuardar_(u, b) {
  exigirAdmin_(u); const chapa = normChapa_(b.chapa); exigir_(chapa.length >= 5, 'La chapa no parece válida');
  const tipo = b.tipo === 'observado' ? 'observado' : 'periodico';
  let hasta = String(b.hasta || '').slice(0, 10);
  if (tipo !== 'periodico') hasta = '';
  else if (hasta) { exigir_(/^\d{4}-\d{2}-\d{2}$/.test(hasta), 'La fecha de vencimiento no es válida'); exigir_(hasta >= dia_(Date.now()), 'La fecha de vencimiento ya pasó'); }
  return conCandado_(() => {
    const t = leer_('chapas'); const f = t.filas.filter(x => x.chapa === chapa)[0];
    const datos = { chapa: chapa, tipo: tipo, categoria: tipo === 'periodico' ? (txt_(b.categoria, 40) || 'Otro') : '', titular: txt_(b.titular, 80), estancia: tipo === 'periodico' && CONFIG.ESTANCIAS.indexOf(b.estancia) >= 0 ? b.estancia : '', hasta: hasta, nota: txt_(b.nota, 200), vehiculo: CONFIG.TIPOS.indexOf(b.vehiculo) >= 0 ? b.vehiculo : '', activo: 'si', agregado_por: u.nombre, agregado_en: iso_(Date.now()) };
    if (f) { Object.assign(f, datos); escribir_('chapas', f); } else agregar_('chapas', datos);
    subirRev_(); log_(u, 'chapa_guardar', chapa, tipo + (datos.categoria ? ' · ' + datos.categoria : '') + (datos.titular ? ' · ' + datos.titular : '') + (hasta ? ' · hasta ' + hasta : tipo === 'periodico' ? ' · sin plazo' : ''), b.appv);
    return estado_(u, b, true);
  });
}
function chapaBorrar_(u, b) {
  exigirAdmin_(u); const chapa = normChapa_(b.chapa);
  return conCandado_(() => {
    const f = leer_('chapas').filas.filter(x => x.chapa === chapa)[0]; exigir_(f, 'chapa desconocida');
    borrar_('chapas', [f._fila]); subirRev_(); log_(u, 'chapa_borrar', chapa, f.tipo, b.appv);
    return estado_(u, b, true);
  });
}
/** Límites de tiempo (camión, de paso y por motivo) de una sola vez; después se reevalúan todos los que están adentro. */
function limitesGuardar_(u, b) {
  exigirAdmin_(u);
  const num = (x, msj) => { const n = ent_(x, null); exigir_(n !== null && n >= 0 && n <= 100000, msj); return n; };
  const paso = num(b.paso_min, 'El límite de los que van de paso no es válido'); exigir_(paso >= 1, 'El límite de los que van de paso tiene que ser de al menos 1 minuto');
  const cam = num(b.camion_min, 'El límite del camión no es válido');
  const o = b.motivos && typeof b.motivos === 'object' ? b.motivos : {}; const ant = limites_(); const r = {};
  CONFIG.MOTIVOS.forEach(m => { r[m] = o[m] === undefined ? ant[m] || 0 : num(o[m], 'El límite de «' + m + '» no es válido'); });
  return conCandado_(() => {
    const t = leer_('parametros');
    [['limite_paso_min', String(paso)], ['limite_camion_min', String(cam)], ['limites_motivo', JSON.stringify(r)]].forEach(kv => {
      const f = t.filas.filter(x => x.clave === kv[0])[0];
      if (f) { f.valor = kv[1]; escribir_('parametros', f); } else agregar_('parametros', { clave: kv[0], valor: kv[1], descripcion: PARAMETROS_INICIALES.filter(p => p[0] === kv[0])[0][2] });
    });
    delete TABLAS_.parametros; const n = reevaluarLimites_();
    subirRev_(); proxPaso_(); log_(u, 'limites_guardar', '', 'paso ' + paso + ' · camión ' + cam + ' · ' + JSON.stringify(r) + ' · reevaluados ' + n.quitadas + '/' + n.nuevas, b.appv);
    return Object.assign(estado_(u, b, true), { reevaluados: n });
  });
}
/** Con límites nuevos, los que están adentro se vuelven a medir: si dejaron de estar pasados se les quita la alerta; los que ahora pasan su límite se alertan (y avisan) ya. */
function reevaluarLimites_() {
  const p = parametros_(), ahora = Date.now(); let quitadas = 0;
  leer_('vivo').filas.forEach(v => {
    if (v.estado !== 'adentro' || !v.alerta_paso_en) return;
    const lim = limiteMov_(v, p); if (lim && (ahora - Number(v.entrada_ms)) / 60000 >= lim) { if (String(lim) !== String(v.limite_min)) { v.limite_min = String(lim); guardarMov_(v); } return; }
    v.alerta_paso_en = ''; v.limite_min = ''; v.alertas = lista_(v.alertas).filter(a => a !== 'tiempo_excedido' && a !== 'paso_demora').join(','); guardarMov_(v); quitadas++;
  });
  return { quitadas: quitadas, nuevas: revisarPaso_() };
}
function paramGuardar_(u, b) {
  exigirAdmin_(u); const clave = String(b.clave || ''); const def = PARAMETROS_INICIALES.filter(p => p[0] === clave)[0]; exigir_(def, 'parámetro desconocido');
  let valor = txt_(b.valor, clave === 'limites_motivo' ? 600 : 40);
  if (/^(aviso|revision)_/.test(clave) || clave === 'registro_abierto' || clave === 'fase_implementacion' || clave === 'modo_restricto' || clave === 'baul_obligatorio') valor = si_(valor) ? 'si' : 'no';
  else if (clave === 'limites_motivo') { let o = null; try { o = JSON.parse(valor); } catch (e) {} exigir_(o && typeof o === 'object', 'Los límites no son válidos'); const r = {}; CONFIG.MOTIVOS.forEach(m => { const n = ent_(o[m], 0); exigir_(n >= 0 && n <= 100000, 'El límite de «' + m + '» tiene que ser un número de minutos'); r[m] = n; }); valor = JSON.stringify(r); }
  else { const n = ent_(valor, null); exigir_(n !== null && n >= 0 && n <= 100000, 'El valor tiene que ser un número'); exigir_(clave !== 'limite_paso_min' || n >= 1, 'El límite tiene que ser de al menos 1 minuto'); valor = String(n); }
  return conCandado_(() => {
    const f = leer_('parametros').filas.filter(x => x.clave === clave)[0];
    if (f) { f.valor = valor; escribir_('parametros', f); } else agregar_('parametros', { clave: clave, valor: valor, descripcion: def[2] });
    delete TABLAS_.parametros; if (clave === 'limites_motivo' || clave === 'limite_paso_min' || clave === 'limite_camion_min') reevaluarLimites_();
    subirRev_(); proxPaso_(); log_(u, 'param_guardar', clave, valor, b.appv);
    return estado_(u, b, true);
  });
}

/* ---------- WhatsApp ---------- */
function vehiculoTxt_(v) { return (TIPO_TXT[v.tipo] || 'Vehículo') + (v.chapa ? ' ' + fmtChapa_(v.chapa) : ' sin chapa') + (v.descripcion ? ' (' + v.descripcion + ')' : ''); }
function personasTxt_(v) { const o = ent_(v.otras_personas, 0); return (v.conductor_nombre || 'sin nombre registrado') + (o > 0 ? ' + ' + o + (o === 1 ? ' persona' : ' personas') : ', sin acompañantes'); }
function motivoTxt_(v) { return v.motivo + (v.motivo_detalle ? ' (' + v.motivo_detalle + ')' : '') + ' · ' + (v.carga === 'si' ? 'con carga' + (v.carga_detalle ? ': ' + v.carga_detalle : '') : 'sin carga'); }
function varWA_(s) { return String(s === undefined || s === null || s === '' ? '-' : s).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, 300); }
/* Tipos de aviso que cada usuario puede recibir (columna «avisos»: lista separada por coma; «si» = los de siempre; «no» = ninguno). */
const TIPOS_AVISO = ['ingresos', 'salidas', 'paso', 'tiempo', 'novedades'];
const AVISOS_DEF = ['ingresos', 'paso', 'tiempo', 'novedades'];
function avisosDe_(v) { const s = String(v === undefined || v === null ? '' : v).trim().toLowerCase(); if (s === '' || s === 'si' || s === 'sí') return AVISOS_DEF.slice(); if (s === 'no') return []; return lista_(s).filter(t => TIPOS_AVISO.indexOf(t) >= 0); }
function avisosGuardar_(v) { const l = Array.isArray(v) ? v.map(x => String(x).toLowerCase()).filter(t => TIPOS_AVISO.indexOf(t) >= 0) : v === false || v === 'no' ? [] : v === true || v === 'si' || v === undefined ? AVISOS_DEF.slice() : avisosDe_(v); return l.length ? TIPOS_AVISO.filter(t => l.indexOf(t) >= 0).join(',') : 'no'; }
const tipoAvisoDe_ = evento => evento === 'ingreso' ? 'ingresos' : evento === 'alerta_paso' ? 'paso' : 'novedades';
function destinatarios_(evento, v, tipo) {
  tipo = tipo || tipoAvisoDe_(evento);
  const us = usuarios_().filter(x => si_(x.activo) && x.telefono && avisosDe_(x.avisos).indexOf(tipo) >= 0);
  const deEstancia = e => us.filter(x => { const l = lista_(x.estancias); return l.indexOf('*') >= 0 || l.indexOf(e) >= 0; });
  if (evento === 'ingreso') return deEstancia(v.destino);
  if (evento === 'alerta_paso') return us;
  return CONFIG.ESTANCIAS.indexOf(v.destino) >= 0 ? deEstancia(v.destino) : us;
}
function encolar_(evento, v, vars, clave, tipo) {
  const prueba = telefono_(prop_('WHATSAPP_PRUEBA')); let dest = destinatarios_(evento, v, tipo);
  if (prueba) dest = dest.length ? [{ nombre: 'PRUEBA (' + dest.map(x => x.nombre).join(', ') + ')', telefono: prueba, idioma: 'es' }] : [];
  if (!dest.length) return 0;
  const ya = {}; leerCola_(400).forEach(r => { if (r.mov_id === v.id && r.evento === evento && r.clave === String(clave)) ya[r.numero] = 1; });
  const ahora = iso_(Date.now()); let n = 0; const vistos = {};
  dest.forEach(d => { if (ya[d.telefono] || vistos[d.telefono]) return; vistos[d.telefono] = 1; agregar_('whatsapp', { fecha: ahora, mov_id: v.id, evento: evento, clave: String(clave), para: d.nombre, numero: d.telefono, idioma: d.idioma === 'pt_BR' ? 'pt_BR' : 'es', modelo: MODELOS[evento], vars: JSON.stringify(vars.map(varWA_)), estado: 'pendiente', intentos: '0' }); n++; });
  if (n) setProp_('WA_PEND', '1');
  return n;
}
function leerCola_(n) {
  const h = hoja_('whatsapp'), cab = cab_('whatsapp'), ult = h.getLastRow(); if (ult < 2) return [];
  const desde = Math.max(2, ult - n + 1); return h.getRange(desde, 1, ult - desde + 1, cab.length).getValues().map((r, i) => { const o = { _fila: desde + i }; cab.forEach((k, j) => o[k] = valor_(r[j])); return o; });
}
function enviarWhatsApp_(numero, modelo, idioma, vars, boton) {
  const tok = prop_('WHATSAPP_TOKEN'), tel = prop_('WHATSAPP_PHONE_ID'); if (!tok || !tel) return { estado: 'error', error: 'falta ' + (tok ? 'WHATSAPP_PHONE_ID' : 'WHATSAPP_TOKEN') };
  const comps = [{ type: 'body', parameters: vars.map(t => ({ type: 'text', text: varWA_(t) })) }];
  if (boton) comps.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(boton) }] });
  const cuerpo = { messaging_product: 'whatsapp', to: numero, type: 'template', template: { name: modelo, language: { code: idioma }, components: comps } };
  let res; try { res = UrlFetchApp.fetch('https://graph.facebook.com/' + CONFIG.WA.api + '/' + tel + '/messages', { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify(cuerpo), muteHttpExceptions: true }); }
  catch (e) { return { estado: 'error', error: 'sin conexión con la Meta', pasajero: true }; }
  const code = res.getResponseCode(); let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) {}
  if (code >= 200 && code < 300 && j.messages && j.messages[0]) return { estado: 'enviado', wamid: j.messages[0].id };
  const er = j.error || {}; const pasajero = code >= 500 || code === 429 || [1, 2, 4, 80007, 130429, 131000, 131016, 133004].indexOf(Number(er.code)) >= 0;
  return { estado: 'error', error: (code + ' ' + (er.code || '') + ' ' + (er.message || '')).trim().slice(0, 250), pasajero: pasajero };
}
function procesarColaWhatsApp_() {
  const c = cache_(); if (c && c.get('wa_proc')) return 0; if (c) c.put('wa_proc', '1', 120);
  try {
    const activo = prop_('WHATSAPP_ACTIVO').toLowerCase() === 'si'; const h = hoja_('whatsapp'), cab = cab_('whatsapp');
    const pend = leerCola_(600).filter(r => r.estado === 'pendiente'); let hechos = 0, quedan = 0;
    for (let i = 0; i < pend.length; i++) {
      const r = pend[i]; if (hechos >= 25) { quedan++; continue; }
      let vars = []; try { vars = JSON.parse(r.vars); } catch (e) {}
      let res; if (!activo) res = { estado: 'simulado' }; else { res = enviarWhatsApp_(r.numero, r.modelo, r.idioma, vars, r.mov_id); Utilities.sleep(350); }
      const n = ent_(r.intentos, 0) + 1; r.intentos = String(n);
      const viejo = Date.now() - new Date(r.fecha).getTime() > 48 * 3600000;
      if (res.estado === 'error' && res.pasajero && n < 30 && !viejo) { r.error = res.error; quedan++; }
      else { r.estado = res.estado; r.wamid = res.wamid || ''; r.error = res.error || ''; r.enviado_en = iso_(Date.now()); }
      h.getRange(r._fila, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(k => celda_(r[k]))]); hechos++;
    }
    setProp_('WA_PEND', quedan ? '1' : ''); return hechos;
  } finally { if (c) try { c.remove('wa_proc'); } catch (e) {} }
}
function revisarPaso_() {
  const ahora = Date.now(); const p = parametros_(); let n = 0;
  leer_('vivo').filas.forEach(v => {
    if (v.estado !== 'adentro' || v.alerta_paso_en) return;
    const lim = limiteMov_(v, p); if (!lim) return;
    const min = (ahora - Number(v.entrada_ms)) / 60000; if (min < lim) return;
    const paso = v.destino === CONFIG.PASO;
    v.alerta_paso_en = iso_(ahora); v.limite_min = String(lim); agregarAlerta_(v, paso ? 'paso_demora' : 'tiempo_excedido'); guardarMov_(v); n++;
    if (paso) { if (si_(p.aviso_paso)) encolar_('alerta_paso', v, [duracionTxt_(min), String(lim), vehiculoTxt_(v), personasTxt_(v), v.entrada_porton + ', ' + diaHora_(Number(v.entrada_ms))], 'paso'); }
    else if (si_(p.aviso_novedades)) encolar_('novedad', v, ['superó el tiempo límite de su visita a ' + v.destino + ' (' + (v.tipo === 'camion' ? 'límite del camión' : v.motivo) + ': ' + duracionTxt_(lim) + ') y sigue adentro', vehiculoTxt_(v), 'Lleva ' + duracionTxt_(min) + ' adentro. ' + personasTxt_(v) + '. A la salida se le pide el protocolo completo', v.entrada_porton + ', ' + diaHora_(Number(v.entrada_ms))], 'tiempo', 'tiempo');
  });
  if (n) subirRev_(); proxPaso_(); return n;
}
/** Disparador de cada minuto: alerta de "de paso" con demora y cola de WhatsApp. No abre la planilla si no hay nada que hacer. */
function tic() {
  const prox = Number(prop_('PROX_PASO')) || 0; const pend = prop_('WA_PEND') === '1'; const toca = prox && Date.now() >= prox;
  if (!toca && !pend) return;
  if (toca) { const lock = LockService.getScriptLock(); if (lock.tryLock(20000)) { try { revisarPaso_(); flushLog_(); SpreadsheetApp.flush(); } finally { lock.releaseLock(); } } }
  if (prop_('WA_PEND') === '1') procesarColaWhatsApp_();
}
/** Disparador diario: limpia la base viva y, si se configuró, borra las fotos de cédulas viejas. */
function mantenimientoDiario() {
  conCandado_(() => { purgarVivo_(); proxPaso_(); });
  const dias = ent_(parametros_().retencion_ci_dias, 0); if (!(dias > 0)) return;
  const corte = Utilities.formatDate(new Date(Date.now() - dias * 86400000), CONFIG.ZONA, 'yyyy-MM-dd'); const raiz = subcarpeta_(carpeta_(), 'fotos'); const meses = raiz.getFolders(); let n = 0;
  while (meses.hasNext()) { const mes = meses.next(); if (mes.getName() > corte.slice(0, 7)) continue; const ds = mes.getFolders();
    while (ds.hasNext()) { const d = ds.next(); if (mes.getName() + '-' + d.getName() >= corte) continue; const fs = d.getFiles(); while (fs.hasNext()) { const f = fs.next(); if (/_ci\.jpg$/.test(f.getName())) { f.setTrashed(true); n++; } } } }
  if (n) console.log('fotos de cédulas borradas: ' + n);
}
function whatsappEstado_(u, b) {
  exigirAdmin_(u);
  const r = { ok: true, activo: prop_('WHATSAPP_ACTIVO').toLowerCase() === 'si', token: !!(prop_('WHATSAPP_TOKEN') && prop_('WHATSAPP_PHONE_ID')), prueba: !!prop_('WHATSAPP_PRUEBA'), ia: !!prop_('ANTHROPIC_API_KEY'), version: VERSION,
    ultimos: leerCola_(40).reverse().map(x => ({ fecha: x.fecha, evento: x.evento, para: x.para, estado: x.estado, error: x.error })) };
  if (b.modelos && r.token) { try { r.modelos = modelosMeta_().map(m => ({ nombre: m.name, idioma: m.language, estado: m.status, motivo: m.rejected_reason && m.rejected_reason !== 'NONE' ? m.rejected_reason : '' })); } catch (e) { r.modelos_error = String(e.message || e); } }
  return r;
}
function whatsappPrueba_(u, b) {
  exigirAdmin_(u); const yo = leer_('usuarios').filas.filter(x => x.id === u.id)[0]; exigir_(yo && yo.telefono, 'Cargue primero su teléfono en Usuarios');
  const res = enviarWhatsApp_(yo.telefono, MODELOS.novedad, yo.idioma === 'pt_BR' ? 'pt_BR' : 'es', ['PRUEBA DEL SISTEMA, puede ignorar', 'ninguno', 'Mensaje de prueba pedido por ' + u.nombre, diaHora_(Date.now())], 'prueba');
  agregar_('whatsapp', { fecha: iso_(Date.now()), mov_id: 'prueba', evento: 'prueba', clave: String(Date.now()), para: yo.nombre, numero: yo.telefono, idioma: yo.idioma, modelo: MODELOS.novedad, vars: '[]', estado: res.estado, intentos: '1', wamid: res.wamid || '', error: res.error || '', enviado_en: iso_(Date.now()) });
  log_(u, 'whatsapp_prueba', '', res.estado + (res.error ? ' · ' + res.error : ''), b.appv);
  return { ok: res.estado === 'enviado', error: res.error || '', estado: res.estado };
}

/* ---------- modelos de la Meta (se ejecutan desde el editor) ---------- */
function definicionesModelos_() {
  const url = (prop_('APP_URL') || CONFIG.APP_URL) + '?r={{1}}'; const ej = url.replace('{{1}}', 'p1a2b3c4d5e6f7');
  const boton = { es: 'Ver el registro', pt_BR: 'Ver o registro' };
  const T = {
    porteria_ingreso: {
      es: ['Aviso de la portería: ingresó un vehículo con destino a {{1}}. Vehículo: {{2}}. Conductor y acompañantes: {{3}}. Motivo y carga: {{4}}. Portón y hora: {{5}}. Mensaje automático de la portería.', ['Ypoti', 'Camioneta AAAA 123 (Toyota Hilux blanca)', 'Juan Pérez + 2 personas', 'Proveedor (entrega de sal mineral) · con carga: 40 bolsas', 'Arroyito, 26/11 18:25']],
      pt_BR: ['Aviso da portaria: entrou um veículo com destino a {{1}}. Veículo: {{2}}. Motorista e acompanhantes: {{3}}. Motivo e carga: {{4}}. Portão e horário: {{5}}. Mensagem automática da portaria.', ['Ypoti', 'Camioneta AAAA 123 (Toyota Hilux blanca)', 'Juan Pérez + 2 personas', 'Proveedor (entrega de sal mineral) · con carga: 40 bolsas', 'Arroyito, 26/11 18:25']]
    },
    porteria_alerta_paso: {
      es: ['Alerta de la portería: un vehículo que entró solo de paso lleva {{1}} sin salir y el límite es de {{2}} minutos. Vehículo: {{3}}. Conductor y acompañantes: {{4}}. Portón y hora de entrada: {{5}}. Conviene verificar. Mensaje automático de la portería.', ['47 min', '40', 'Auto ABC 123 (Toyota Corolla gris)', 'Juan Pérez, sin acompañantes', 'Azotey, 26/11 17:38']],
      pt_BR: ['Alerta da portaria: um veículo que entrou só de passagem está há {{1}} sem sair e o limite é de {{2}} minutos. Veículo: {{3}}. Motorista e acompanhantes: {{4}}. Portão e horário de entrada: {{5}}. Convém verificar. Mensagem automática da portaria.', ['47 min', '40', 'Auto ABC 123 (Toyota Corolla gris)', 'Juan Pérez, sin acompañantes', 'Azotey, 26/11 17:38']]
    },
    porteria_novedad: {
      es: ['Novedad en la portería: {{1}}. Vehículo: {{2}}. Detalle: {{3}}. Portón y hora: {{4}}. Mensaje automático de la portería.', ['en la salida no coincide la cantidad de personas (entraron 3, salen 2)', 'Camioneta AAAA 123 (Toyota Hilux blanca)', 'El vehículo iba a Ypoti y estuvo 2 h 10 min adentro. Sin observaciones', 'Azotey, 26/11 20:35']],
      pt_BR: ['Novidade na portaria: {{1}}. Veículo: {{2}}. Detalhe: {{3}}. Portão e horário: {{4}}. Mensagem automática da portaria.', ['en la salida no coincide la cantidad de personas (entraron 3, salen 2)', 'Camioneta AAAA 123 (Toyota Hilux blanca)', 'El vehículo iba a Ypoti y estuvo 2 h 10 min adentro. Sin observaciones', 'Azotey, 26/11 20:35']]
    }
  };
  const out = [];
  Object.keys(T).forEach(nombre => ['es', 'pt_BR'].forEach(idioma => out.push({ name: nombre, language: idioma, category: 'UTILITY', components: [{ type: 'BODY', text: T[nombre][idioma][0], example: { body_text: [T[nombre][idioma][1]] } }, { type: 'BUTTONS', buttons: [{ type: 'URL', text: boton[idioma], url: url, example: [ej] }] }] })));
  return out;
}
function metaApi_(metodo, ruta, cuerpo) {
  const tok = prop_('WHATSAPP_TOKEN'); if (!tok) throw new Error('Falta WHATSAPP_TOKEN en Propiedades del script');
  const o = { method: metodo, headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true }; if (cuerpo) { o.contentType = 'application/json'; o.payload = JSON.stringify(cuerpo); }
  const res = UrlFetchApp.fetch('https://graph.facebook.com/' + CONFIG.WA.api + '/' + ruta, o); let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) {}
  return { code: res.getResponseCode(), j: j };
}
function waba_() { const w = prop_('WHATSAPP_WABA_ID'); if (!w) throw new Error('Falta WHATSAPP_WABA_ID en Propiedades del script'); return w; }
function modelosMeta_() { const r = metaApi_('get', waba_() + '/message_templates?fields=name,language,status,category,rejected_reason,id&limit=200'); if (r.code !== 200) throw new Error('La Meta respondió ' + r.code + ': ' + ((r.j.error && r.j.error.message) || '')); return (r.j.data || []).filter(m => /^porteria_/.test(m.name)); }
function crearModelosWhatsApp() {
  const ya = {}; modelosMeta_().forEach(m => ya[m.name + '|' + m.language] = m.status);
  definicionesModelos_().forEach(d => { const k = d.name + '|' + d.language; if (ya[k]) { console.log(k + ': ya existe (' + ya[k] + ')'); return; } const r = metaApi_('post', waba_() + '/message_templates', d); console.log(k + ': ' + (r.code === 200 ? 'creado, estado ' + (r.j.status || 'PENDING') : 'ERROR ' + r.code + ' ' + JSON.stringify(r.j.error || r.j))); });
}
function estadoModelosWhatsApp() { const ms = modelosMeta_(); if (!ms.length) console.log('Todavía no hay modelos de la portería: ejecute crearModelosWhatsApp.'); ms.forEach(m => console.log(m.name + ' [' + m.language + ']: ' + m.status + (m.rejected_reason && m.rejected_reason !== 'NONE' ? ' · motivo: ' + m.rejected_reason : '') + ' · id ' + m.id)); }
function corregirModelosRechazadosWhatsApp() {
  const defs = {}; definicionesModelos_().forEach(d => defs[d.name + '|' + d.language] = d);
  modelosMeta_().filter(m => m.status === 'REJECTED').forEach(m => { const d = defs[m.name + '|' + m.language]; if (!d) return; const r = metaApi_('post', m.id, { category: d.category, components: d.components }); console.log(m.name + ' [' + m.language + ']: ' + (r.code === 200 ? 'enviado de nuevo a revisión' : 'ERROR ' + r.code + ' ' + JSON.stringify(r.j.error || r.j))); });
}
function destinatariosWhatsApp() {
  CONFIG.ESTANCIAS.forEach(e => console.log('Ingreso a ' + e + ' → ' + (destinatarios_('ingreso', { destino: e }).map(x => x.nombre + ' (' + x.telefono + ')').join(', ') || 'nadie')));
  console.log('De paso con demora → ' + (destinatarios_('alerta_paso', {}).map(x => x.nombre + ' (' + x.telefono + ')').join(', ') || 'nadie'));
  console.log('WHATSAPP_ACTIVO = ' + (prop_('WHATSAPP_ACTIVO') || '(vacío: solo simula)') + ' · WHATSAPP_PRUEBA = ' + (prop_('WHATSAPP_PRUEBA') ? 'sí (todo va a ese número)' : 'no'));
}
function probarWhatsApp() {
  const n = telefono_(prop_('WHATSAPP_PRUEBA')); if (!n) { console.log('Cargue WHATSAPP_PRUEBA (su número) en Propiedades del script.'); return; }
  const r = enviarWhatsApp_(n, MODELOS.novedad, 'es', ['PRUEBA DEL SISTEMA, puede ignorar', 'ninguno', 'Mensaje de prueba de la portería', diaHora_(Date.now())], 'prueba'); console.log(JSON.stringify(r));
}

/* ---------- instalación (se ejecuta desde el editor) ---------- */
function instalar() {
  secreto_(); const ss = planilla_(); Object.keys(CAB).forEach(n => hoja_(n)); hoja_(hojaMov_(Date.now()));
  try { const h1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Página1'); if (h1 && ss.getSheets().length > 1 && h1.getLastRow() === 0) ss.deleteSheet(h1); } catch (e) {}
  const ps = leer_('parametros').filas.map(f => f.clave); PARAMETROS_INICIALES.forEach(p => { if (ps.indexOf(p[0]) < 0) agregar_('parametros', { clave: p[0], valor: p[1], descripcion: p[2] }); });
  const chapas = leer_('chapas').filas.map(f => f.chapa);
  lista_(prop_('CHAPAS_INICIALES')).map(normChapa_).filter(c => c.length >= 5 && chapas.indexOf(c) < 0).forEach(c => { agregar_('chapas', { chapa: c, tipo: 'periodico', categoria: 'Director', titular: 'Dirección', estancia: '', hasta: '', nota: 'Cargada en la instalación', activo: 'si', agregado_por: 'instalación', agregado_en: iso_(Date.now()) }); console.log('Chapa periódica cargada (Director, sin plazo): ' + fmtChapa_(c)); });
  if (!leer_('usuarios').filas.some(f => f.rol === 'admin' && si_(f.activo))) {
    const token = tokenNuevo_(); agregar_('usuarios', { id: nuevoId_('u'), nombre: prop_('ADMIN_NOMBRE') || 'Administrador', rol: 'admin', telefono: '', idioma: 'es', estancias: '*', avisos: 'si', porton: '', token: token, token_hash: hashToken_(token), token_pista: token.slice(-4), activo: 'si', nota: 'Primer administrador', creado_en: iso_(Date.now()), creado_por: 'instalación', ultimo_acceso: '' });
    console.log('=== TOKEN DEL ADMINISTRADOR: ' + token + ' === (también queda en la hoja usuarios, columna token)');
  }
  olvidarUsuarios_(); subirRev_(); proxPaso_();
  const ts = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
  if (ts.indexOf('tic') < 0) ScriptApp.newTrigger('tic').timeBased().everyMinutes(1).create();
  if (ts.indexOf('mantenimientoDiario') < 0) ScriptApp.newTrigger('mantenimientoDiario').timeBased().everyDays(1).atHour(3).create();
  if (ts.indexOf('revisionIA') < 0) ScriptApp.newTrigger('revisionIA').timeBased().everyHours(1).create();
  console.log('Servidor de la portería v' + VERSION + ' listo.');
  console.log('Planilla: ' + ss.getUrl());
  console.log('IA (lectura de chapa y cédula): ' + (prop_('ANTHROPIC_API_KEY') ? 'configurada' : 'FALTA ANTHROPIC_API_KEY (el app funciona igual, pero sin lectura automática)'));
  console.log('WhatsApp: ' + (prop_('WHATSAPP_TOKEN') ? 'token cargado' : 'FALTA WHATSAPP_TOKEN') + (prop_('WHATSAPP_PHONE_ID') && prop_('WHATSAPP_WABA_ID') ? '' : ' · FALTAN WHATSAPP_PHONE_ID y/o WHATSAPP_WABA_ID') + ' · WHATSAPP_ACTIVO = ' + (prop_('WHATSAPP_ACTIVO') || '(vacío: solo simula)'));
}
/** Si se perdió el token del administrador: crea uno nuevo para el primer administrador activo. Queda en la columna «token» de la hoja usuarios. */
function nuevoTokenAdmin() {
  const f = leer_('usuarios').filas.filter(x => x.rol === 'admin' && si_(x.activo))[0]; if (!f) { console.log('No hay administrador: ejecute instalar.'); return; }
  const token = tokenNuevo_(); f.token = token; f.token_hash = hashToken_(token); f.token_pista = token.slice(-4); escribir_('usuarios', f); olvidarUsuarios_();
  console.log('=== TOKEN NUEVO de ' + f.nombre + ': ' + token + ' === (también queda en la hoja usuarios, columna token)');
}
