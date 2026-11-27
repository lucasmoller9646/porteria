// GENERADO a partir de supabase/functions/porteria (index.ts + nucleo.ts) del repositorio ypoti-campo. No editar acá.
// Servidor de la portería sobre Supabase (Edge Function "porteria"). No contiene claves.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from 'npm:@supabase/server@1';
import postgres from 'npm:postgres@3.4.5';

// ===== nucleo.ts (en el repositorio, archivo aparte) =====
/**
 * Servidor de la portería (portones Arroyito y Azotey) sobre Supabase — versión 2.0.0
 *
 * Es el mismo servidor del app web (Apps Script 1.3.0): mismas acciones, mismas
 * respuestas y mismas reglas, con las hojas de la planilla convertidas en tablas
 * del esquema "porteria". Así el app web funciona igual, cambiando solo la
 * dirección del servidor.
 *
 * Cambios respecto del Apps Script:
 *  - Los avisos de WhatsApp pasan a ser notificaciones del Ypoti Campo.
 *  - Acción nueva "sso": quien abre la portería desde el Ypoti Campo recibe un
 *    código de acceso propio de ese teléfono, sin escribir nada.
 *  - Las fotos van al storage privado de Supabase (bucket "porteria").
 *  - Acción "tic" (cada minuto, desde pg_cron): alertas de tiempo y envío de avisos.
 *
 * Este archivo no depende de Deno: lo usan la Edge Function (index.ts) y las
 * pruebas en Node (supabase/tests/porteria.test.ts).
 */

export const VERSION = '2.0.0';

/* ---------- lo que pone quien lo usa (Edge Function o pruebas) ---------- */
export interface Db {
  q<T = Fila>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Base extends Db {
  /** Transacción con el candado de la portería (una escritura por vez, como LockService). */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
}
export interface Almacen {
  subir(ruta: string, bytes: Uint8Array): Promise<void>;
  bajar(ruta: string): Promise<Uint8Array | null>;
  borrar(rutas: string[]): Promise<void>;
}
export interface Notificacion {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
}
export interface ResultadoPush {
  ok: boolean;
  error?: string;
  /** El token ya no sirve (desinstalaron el app): se borra. */
  tokenMuerto?: boolean;
}
export interface Entorno {
  ahora(): number;
  /** Id del perfil del Ypoti Campo dueño de esa sesión, o null si no vale. */
  perfilDeSesion(jwt: string): Promise<string | null>;
  /** Lectura de la foto por la IA; null si no está configurada. */
  ia: ((tipo: 'vehiculo' | 'ci', base64: string) => Promise<{ o: Record<string, unknown> | null; error: string }>) | null;
  push(mensajes: Notificacion[]): Promise<ResultadoPush[]>;
  azar(n: number): Uint8Array;
  hmac(secreto: string, texto: string): Promise<string>;
}

type Fila = Record<string, unknown>;
type Mov = Record<string, string>;
type Cuerpo = Record<string, unknown> & { accion?: string };
interface Usuario {
  id: string;
  perfil_id: string | null;
  nombre: string;
  rol: string;
  telefono: string;
  idioma: string;
  estancias: string;
  avisos: string;
  porton: string;
  activo: boolean;
}

/* ---------- configuración (igual que el Apps Script) ---------- */
export const CONFIG = {
  ZONA: 'America/Asuncion',
  ESTANCIAS: ['Ypoti', 'Itavera', 'Guayevi'],
  PASO: 'De paso',
  PORTONES: ['Arroyito', 'Azotey'],
  TIPOS: ['auto', 'camioneta', 'camion', 'moto', 'bicicleta', 'a_pie', 'maquinaria', 'otro'],
  CATEGORIAS: ['Director', 'Funcionario', 'Proveedor habitual', 'Vecino', 'Otro'],
  MOTIVOS: ['Trabajo', 'Proveedor o servicio', 'Descarga de materia prima', 'Entrega o retiro de carga', 'Visita', 'Paseo o conocer', 'Vecino', 'Otro'],
};
/** Estancias del Ypoti Campo (ids de public.estancias) que corresponden a las de la portería. */
const ESTANCIA_DE_PERFIL: Record<string, string> = { ypoti: 'Ypoti' };
const TIPO_TXT: Record<string, string> = { auto: 'Auto', camioneta: 'Camioneta', camion: 'Camión', moto: 'Moto', bicicleta: 'Bicicleta', a_pie: 'Persona a pie', maquinaria: 'Maquinaria agrícola', otro: 'Vehículo' };
export const COLS_MOV = ['id', 'estado', 'periodico', 'fecha', 'entrada_en', 'chapa', 'conductor_nombre', 'conductor_ci', 'destino', 'motivo', 'tipo',
  'entrada_porton', 'salida_porton', 'alertas', 'descripcion', 'sin_chapa', 'chapa_ia', 'motivo_detalle', 'ci_ia', 'sin_documento',
  'otras_personas', 'personas', 'carga', 'carga_detalle', 'entrada_ms', 'entrada_por', 'entrada_por_id', 'entrada_hora_tel', 'entrada_recibida_en',
  'foto_vehiculo', 'foto_ci', 'foto_carga', 'salida_en', 'salida_ms', 'salida_por', 'salida_por_id', 'personas_salida', 'salida_obs', 'revisado',
  'foto_salida', 'minutos', 'alerta_paso_en', 'anulado_por', 'anulado_motivo', 'actualizado_en', 'app_version', 'reingreso', 'foto_mini',
  'acompanantes', 'docs_salida', 'foto_baul', 'limite_min', 'protocolo'];
const COLS_GUARDAR = COLS_MOV.concat(['mini']);
const COLS_VEH = ['chapa', 'visitas', 'primera_vez', 'ultima_entrada', 'ultimo_destino', 'ultimo_motivo', 'ultimo_tipo', 'ultimo_conductor', 'ultima_ci',
  'ultima_descripcion', 'ultimo_sentido', 'ultima_foto_ci', 'ultimo_detalle', 'ultimas_otras', 'ultima_carga', 'ultima_carga_detalle',
  'ultima_foto_mini', 'ultima_foto_vehiculo', 'ultima_ms', 'actualizado_ms'];
export const PARAMETROS_INICIALES: [string, string, string][] = [
  ['fase_implementacion', 'si', 'Fase de implementación: una salida sin entrada (o una entrada de quien figuraba adentro) se registra sin alerta ni aviso'],
  ['modo_restricto', 'no', 'Modo restricto: se fotografía la cédula de TODOS los ocupantes (no solo del conductor), a la entrada y a la salida'],
  ['limite_paso_min', '40', 'Minutos que tiene un vehículo "de paso" para salir antes de la alerta'],
  ['limites_motivo', JSON.stringify({ 'Trabajo': 720, 'Proveedor o servicio': 240, 'Descarga de materia prima': 180, 'Entrega o retiro de carga': 180, 'Visita': 480, 'Paseo o conocer': 240, 'Vecino': 720, 'Otro': 240 }), 'Tiempo límite (minutos) por motivo de la visita; 0 = sin límite. Al superarlo hay alerta y protocolo de salida'],
  ['aviso_ingresos', 'si', 'Notificación a los directores de la estancia cada vez que alguien ingresa con destino a ella'],
  ['aviso_paso', 'si', 'Notificación a todos cuando un vehículo de paso supera el límite'],
  ['aviso_novedades', 'si', 'Notificación por novedades: personas que no coinciden, salida sin entrada, chapa en observación'],
  ['aviso_salidas', 'no', 'Notificación a los directores de la estancia también en cada salida'],
  ['retencion_ci_dias', '0', 'Días que se guardan las fotos de las cédulas (0 = no se borran)'],
];

/* ---------- utilidades (iguales al Apps Script) ---------- */
class Rechazo extends Error {
  sesion: boolean;
  constructor(msg: string, sesion = false) {
    super(msg);
    this.sesion = sesion;
  }
}
const rechazo = (msg: string, sesion = false) => new Rechazo(msg, sesion);
function exigir(cond: unknown, msg: string): asserts cond {
  if (!cond) throw rechazo(msg);
}
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const txt = (v: unknown, max = 300) => str(v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const si = (v: unknown) => { const s = str(v).toLowerCase().trim(); return s === 'si' || s === 'sí' || s === 'true' || s === '1' || s === 'x'; };
const lista = (v: unknown) => (Array.isArray(v) ? v : str(v).split(/[|,;]/)).map((x) => String(x).trim()).filter(Boolean);
function ent(v: unknown, def: number | null): number | null {
  const s = str(v).trim().replace(',', '.');
  if (s === '') return def;
  const n = Math.round(Number(s));
  return isFinite(n) ? n : def;
}
const entN = (v: unknown, def: number) => ent(v, def) as number;
const idValido = (id: unknown) => /^[A-Za-z0-9_-]{8,60}$/.test(str(id));
export const normChapa = (s: unknown) => str(s).toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 12);
function fmtChapa(c: string) { const m = /^([A-Z]{3,4})(\d{3})$/.exec(c) || /^(\d{3})([A-Z]{4})$/.exec(c); return m ? m[1] + ' ' + m[2] : c; }
function duracionTxt(min: number) { min = Math.max(0, Math.round(min)); const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60; return (d ? d + ' d ' : '') + (d || h ? h + ' h ' : '') + m + ' min'; }
function telefono(v: unknown) {
  let d = str(v).replace(/\D/g, '');
  if (!d) return '';
  if (/^5950\d{9}$/.test(d)) d = '595' + d.slice(4);
  else if (/^0\d{9}$/.test(d)) d = '595' + d.slice(1);
  else if (/^9\d{8}$/.test(d)) d = '595' + d;
  return d;
}
const normToken = (t: unknown) => str(t).toUpperCase().replace(/[^A-Z0-9]/g, '');
const ciLimpia = (v: unknown) => str(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

/* Fechas en hora de Asunción, como Utilities.formatDate. */
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: CONFIG.ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
function partes(ms: number) {
  const o: Record<string, string> = {};
  FMT.formatToParts(new Date(ms)).forEach((p) => { o[p.type] = p.value; });
  if (o.hour === '24') o.hour = '00';
  return o;
}
export function iso(ms: number) {
  const p = partes(ms);
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const off = Math.round((local - Math.floor(ms / 1000) * 1000) / 60000);
  const s = off < 0 ? '-' : '+', a = Math.abs(off);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
export const dia = (ms: number) => { const p = partes(ms); return `${p.year}-${p.month}-${p.day}`; };
const diaHora = (ms: number) => { const p = partes(ms); return `${p.day}/${p.month} ${p.hour}:${p.minute}`; };
const mes = (ms: number) => { const p = partes(ms); return `${p.year}-${p.month}`; };

/* ---------- el servidor ---------- */
export function crearPorteria(base: Base, almacen: Almacen, ent0: Entorno) {
  const E = ent0;
  const ahora = () => E.ahora();
  const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const azarDe = (alfabeto: string, n: number) => Array.from(E.azar(n)).map((b) => alfabeto[b % alfabeto.length]).join('');
  const nuevoId = (pref: string) => pref + Array.from(E.azar(7)).map((b) => b.toString(16).padStart(2, '0')).join('');
  function tokenNuevo(grupos = 3) {
    const s = azarDe(ALFA, grupos * 4);
    return s.match(/.{4}/g)!.join('-');
  }

  /* --- estado interno (Propiedades del script) --- */
  async function leerEstado(db: Db, clave: string) {
    const r = await db.q<{ valor: string }>('select valor from porteria.estado where clave = $1', [clave]);
    return r[0]?.valor ?? '';
  }
  const ponerEstado = (db: Db, clave: string, valor: string) =>
    db.q('insert into porteria.estado (clave, valor) values ($1, $2) on conflict (clave) do update set valor = excluded.valor', [clave, valor]);
  async function secreto(db: Db) {
    let s = await leerEstado(db, 'SECRETO');
    if (!s) {
      s = azarDe(BASE62, 48);
      await db.q('insert into porteria.estado (clave, valor) values ($1, $2) on conflict (clave) do nothing', ['SECRETO', s]);
      s = await leerEstado(db, 'SECRETO');
    }
    return s;
  }
  const hashToken = async (db: Db, t: string) => E.hmac(await secreto(db), 'token|' + normToken(t));
  const rev = (db: Db) => leerEstado(db, 'REV').then((r) => r || '0');
  const subirRev = (db: Db) => ponerEstado(db, 'REV', String(ahora()));

  /* --- registro de lo que pasa --- */
  let LOG: Fila[] = [];
  const log = (u: Usuario | null, accion: string, ref: string, detalle: string, appv?: unknown) =>
    LOG.push({ usuario_id: u ? u.id : '', usuario: u ? u.nombre : '', accion, ref: ref || '', detalle: txt(detalle, 500), app_version: txt(appv, 12) });
  async function volcarLog(db: Db) {
    if (!LOG.length) return;
    const l = LOG; LOG = [];
    for (const x of l) await db.q('insert into porteria.log (usuario_id, usuario, accion, ref, detalle, app_version) values ($1,$2,$3,$4,$5,$6)', [x.usuario_id, x.usuario, x.accion, x.ref, x.detalle, x.app_version]);
  }

  /* --- parámetros --- */
  async function parametros(db: Db) {
    const o: Record<string, string> = {};
    PARAMETROS_INICIALES.forEach((p) => { o[p[0]] = p[1]; });
    (await db.q<{ clave: string; valor: string }>('select clave, valor from porteria.parametros')).forEach((f) => { if (f.clave) o[f.clave] = f.valor; });
    return o;
  }
  const limitePaso = (p: Record<string, string>) => { const n = entN(p.limite_paso_min, 40); return n > 0 ? n : 40; };
  function limites(p: Record<string, string>) {
    let o: Record<string, unknown> = {};
    try { o = JSON.parse(p.limites_motivo || '{}') || {}; } catch { o = {}; }
    const r: Record<string, number> = {};
    CONFIG.MOTIVOS.forEach((m) => { const n = entN(o[m], 0); r[m] = n > 0 ? n : 0; });
    return r;
  }
  function limiteMov(v: Mov, p: Record<string, string>) {
    if (si(v.periodico) || !Number(v.entrada_ms)) return 0;
    if (v.destino === CONFIG.PASO) return limitePaso(p);
    return limites(p)[v.motivo] || 0;
  }

  /* --- movimientos: fila de la tabla ⇄ objeto con textos (como la planilla) --- */
  function aMov(f: Fila): Mov {
    const o: Mov = {};
    COLS_GUARDAR.forEach((k) => { o[k] = str(f[k]); });
    return o;
  }
  async function guardarMov(db: Db, v: Mov) {
    v.actualizado_en = iso(ahora());
    const vals = COLS_GUARDAR.map((k) => (k === 'entrada_ms' || k === 'salida_ms' ? (Number(v[k]) ? Number(v[k]) : null) : str(v[k])));
    const cols = COLS_GUARDAR.join(', ');
    const ph = COLS_GUARDAR.map((_, i) => '$' + (i + 1)).join(', ');
    const upd = COLS_GUARDAR.filter((k) => k !== 'id').map((k) => `${k} = excluded.${k}`).join(', ');
    await db.q(`insert into porteria.movimientos (${cols}) values (${ph}) on conflict (id) do update set ${upd}`, vals);
  }
  async function vivo(db: Db): Promise<Mov[]> {
    const limite = ahora() - 24 * 3600000;
    return (await db.q(`select * from porteria.movimientos where estado = 'adentro' or (estado = 'salio' and coalesce(salida_ms, entrada_ms, 0) >= $1) order by orden`, [limite])).map(aMov);
  }
  async function movPorId(db: Db, id: string) {
    const r = await db.q('select * from porteria.movimientos where id = $1', [id]);
    return r[0] ? aMov(r[0]) : null;
  }
  async function abiertoPorChapa(db: Db, chapa: string) {
    if (!chapa) return null;
    const r = await db.q(`select * from porteria.movimientos where estado = 'adentro' and chapa = $1 order by orden limit 1`, [chapa]);
    return r[0] ? aMov(r[0]) : null;
  }
  function vivoPub(f: Mov) {
    const o: Record<string, unknown> = {};
    COLS_MOV.forEach((k) => { o[k] = f[k]; });
    o.entrada_ms = Number(f.entrada_ms) || 0;
    o.salida_ms = Number(f.salida_ms) || 0;
    if (f.estado === 'adentro' && f.mini) o.mini = f.mini;
    return o;
  }
  const movPub = (f: Mov) => { const o = vivoPub(f); delete o.mini; return o; };
  function agregarAlerta(v: Mov, a: string) { const l = lista(v.alertas); if (l.indexOf(a) < 0) l.push(a); v.alertas = l.join(','); }

  /* --- chapas y vehículos --- */
  const vigente = (c: Fila) => { const h = str(c.hasta).slice(0, 10); return c.tipo !== 'periodico' || !h || h >= dia(ahora()); };
  async function chapaLista(db: Db, chapa: string) {
    if (!chapa) return null;
    const r = await db.q('select * from porteria.chapas where chapa = $1 and activo', [chapa]);
    return r[0] && vigente(r[0]) ? r[0] : null;
  }
  async function vehiculoDe(db: Db, chapa: string) {
    const r = await db.q('select * from porteria.vehiculos where chapa = $1', [chapa]);
    return r[0] || null;
  }
  async function guardarVeh(db: Db, x: Fila) {
    const vals = COLS_VEH.map((k) => (k === 'visitas' ? entN(x[k], 0) : k === 'ultima_ms' ? (Number(x[k]) || null) : k === 'actualizado_ms' ? (Number(x[k]) || 1) : str(x[k])));
    const ph = COLS_VEH.map((_, i) => '$' + (i + 1)).join(', ');
    const upd = COLS_VEH.filter((k) => k !== 'chapa').map((k) => `${k} = excluded.${k}`).join(', ');
    await db.q(`insert into porteria.vehiculos (${COLS_VEH.join(', ')}) values (${ph}) on conflict (chapa) do update set ${upd}`, vals);
  }
  async function indiceVehiculo(db: Db, v: Mov, sentido: string) {
    if (!v.chapa) return;
    const f = await vehiculoDe(db, v.chapa);
    const datos = { ultima_entrada: v.entrada_en, ultimo_destino: v.destino, ultimo_motivo: v.motivo, ultimo_tipo: v.tipo, ultimo_conductor: v.conductor_nombre, ultima_ci: v.conductor_ci, ultima_descripcion: v.descripcion, ultimo_sentido: sentido || 'entrada', ultima_foto_ci: v.foto_ci || '',
      ultimo_detalle: v.motivo_detalle || '', ultimas_otras: v.otras_personas || '0', ultima_carga: v.carga || '', ultima_carga_detalle: v.carga_detalle || '', ultima_foto_mini: v.foto_mini || '', ultima_foto_vehiculo: v.foto_vehiculo || '', ultima_ms: str(v.entrada_ms), actualizado_ms: String(ahora()) };
    if (f) await guardarVeh(db, Object.assign({}, f, datos, { visitas: entN(f.visitas, 0) + 1 }));
    else await guardarVeh(db, Object.assign({ chapa: v.chapa, visitas: 1, primera_vez: v.entrada_en }, datos));
  }
  const vehPub = (x: Fila) => ({ c: x.chapa, n: entN(x.visitas, 0), t: x.ultimo_tipo, d: x.ultima_descripcion, de: x.ultimo_destino, m: x.ultimo_motivo, md: x.ultimo_detalle || '', cn: x.ultimo_conductor, ci: x.ultima_ci, o: entN(x.ultimas_otras, 0), ca: x.ultima_carga || '', cd: x.ultima_carga_detalle || '', fc: x.ultima_foto_ci || '', fm: x.ultima_foto_mini || '', fv: x.ultima_foto_vehiculo || '', e: Number(x.ultima_ms) || 0, ue: x.ultima_entrada, am: Number(x.actualizado_ms) || 1 });

  /* --- usuarios y sesión --- */
  const aUsuario = (f: Fila): Usuario => ({ id: str(f.id), perfil_id: (f.perfil_id as string) || null, nombre: str(f.nombre), rol: str(f.rol), telefono: str(f.telefono), idioma: str(f.idioma) || 'es', estancias: str(f.estancias), avisos: str(f.avisos), porton: str(f.porton), activo: !!f.activo });
  // Un usuario vinculado al Ypoti Campo vale mientras su perfil esté activo y tenga el módulo.
  const CON_PERFIL = `(u.perfil_id is null or exists (select 1 from public.perfiles p where p.id = u.perfil_id and p.estado = 'activo' and (p.rol = 'admin' or 'porteria' = any (p.modulos))))`;
  async function sesion(b: Cuerpo): Promise<Usuario> {
    const t = normToken(b.token);
    if (t.length < 10) throw rechazo('Falta el código de acceso', true);
    const h = await hashToken(base, t);
    const r = await base.q(`select u.* from porteria.usuarios u where u.activo and ${CON_PERFIL} and (u.token_hash = $1 or exists (select 1 from porteria.accesos a where a.token_hash = $1 and a.usuario_id = u.id)) limit 1`, [h]);
    if (!r[0]) { await new Promise((res) => setTimeout(res, 400)); throw rechazo('Código de acceso inválido o dado de baja', true); }
    await base.q('update porteria.accesos set ultimo_uso = now() where token_hash = $1', [h]);
    return aUsuario(r[0]);
  }
  const pub = (u: Usuario) => ({ id: u.id, nombre: u.nombre, rol: u.rol, porton: u.porton || '', estancias: lista(u.estancias), idioma: u.idioma || 'es' });
  const esAdmin = (u: Usuario) => u.rol === 'admin';
  const exigirPortero = (u: Usuario) => exigir(u.rol === 'portero', 'Solo el portero de guardia puede registrar entradas y salidas');
  const exigirAdmin = (u: Usuario) => exigir(esAdmin(u), 'Solo el administrador puede hacer esto');

  /** Entrada desde el Ypoti Campo: con la sesión del app, un código propio de este teléfono. */
  async function sso(b: Cuerpo, jwt: string) {
    const perfilId = jwt ? await E.perfilDeSesion(jwt) : null;
    if (!perfilId) throw rechazo('La sesión del Ypoti Campo venció: cierre y abra el app', true);
    const disp = txt(b.disp, 60) || 'ypoti-campo';
    return base.tx(async (db) => {
      const p = (await db.q(`select id, nombre, telefono, rol, estado, modulos, estancias from public.perfiles where id = $1`, [perfilId]))[0];
      exigir(p && p.estado === 'activo' && (p.rol === 'admin' || (p.modulos as string[]).includes('porteria')), 'No tiene habilitada la portería: pídasela al administrador');
      let f = (await db.q('select * from porteria.usuarios where perfil_id = $1', [perfilId]))[0];
      if (!f) {
        const ests = (p.estancias as string[]).map((e) => ESTANCIA_DE_PERFIL[e]).filter(Boolean);
        const id = nuevoId('u');
        await db.q(`insert into porteria.usuarios (id, perfil_id, nombre, rol, telefono, estancias, creado_por) values ($1, $2, $3, $4, $5, $6, 'Ypoti Campo')`,
          [id, perfilId, txt(p.nombre, 80), p.rol === 'admin' ? 'admin' : 'visor', telefono(p.telefono), p.rol === 'admin' ? '*' : ests.join(',')]);
        f = (await db.q('select * from porteria.usuarios where id = $1', [id]))[0];
        log(aUsuario(f), 'usuario_nuevo', id, 'desde el Ypoti Campo', b.appv);
      } else {
        exigir(f.activo, 'Su usuario de la portería está dado de baja: hable con el administrador');
        await db.q('update porteria.usuarios set nombre = $2 where id = $1 and nombre <> $2', [f.id, txt(p.nombre, 80)]);
      }
      const token = tokenNuevo(6);
      await db.q('delete from porteria.accesos where usuario_id = $1 and disp = $2', [f.id, disp]);
      await db.q('insert into porteria.accesos (token_hash, usuario_id, disp) values ($1, $2, $3)', [await hashToken(db, token), f.id, disp]);
      await db.q('update porteria.usuarios set ultimo_acceso = now() where id = $1', [f.id]);
      const u = aUsuario((await db.q('select * from porteria.usuarios where id = $1', [f.id]))[0]);
      log(u, 'entrar', '', 'Ypoti Campo · ' + disp, b.appv);
      await volcarLog(db);
      return { ok: true, token, usuario: pub(u), v: VERSION };
    });
  }
  /** Al cerrar sesión en el Ypoti Campo: el código de ese teléfono deja de valer. */
  async function salirApp(b: Cuerpo) {
    const t = normToken(b.token);
    if (t.length >= 10) await base.q('delete from porteria.accesos where token_hash = $1', [await hashToken(base, t)]);
    return { ok: true };
  }

  async function entrar(u: Usuario, b: Cuerpo) {
    await base.q('update porteria.usuarios set ultimo_acceso = now() where id = $1', [u.id]);
    log(u, 'entrar', '', txt(b.disp, 40), b.appv);
    await volcarLog(base);
    return estado(base, u, b, true);
  }

  /* --- base viva y estado para el teléfono --- */
  async function estado(db: Db, u: Usuario, b: Cuerpo, forzar: boolean) {
    const r = await rev(db);
    const res: Record<string, unknown> = { ok: true, v: VERSION, hora: ahora(), usuario: pub(u), rev: r };
    if (!forzar && str(b.rev) === r) { res.igual = true; return res; }
    res.vivo = (await vivo(db)).map(vivoPub);
    res.chapas = u.rol === 'visor' ? [] : (await db.q('select * from porteria.chapas where activo order by chapa')).map((c) => ({ chapa: c.chapa, tipo: c.tipo, categoria: c.categoria, titular: c.titular, estancia: c.estancia, hasta: str(c.hasta).slice(0, 10), nota: c.nota }));
    const p = await parametros(db);
    res.params = { limite_paso_min: limitePaso(p), limites: limites(p), modo_restricto: si(p.modo_restricto), fase_implementacion: si(p.fase_implementacion), todos: esAdmin(u) ? p : undefined };
    res.config = { estancias: CONFIG.ESTANCIAS, paso: CONFIG.PASO, portones: CONFIG.PORTONES, categorias: CONFIG.CATEGORIAS, motivos: CONFIG.MOTIVOS, hoy: dia(ahora()), ia: !!E.ia };
    if (u.rol === 'portero') {
      const vd = Number(b.vd) || 0;
      res.veh = (await db.q('select * from porteria.vehiculos where actualizado_ms > $1 order by actualizado_ms desc limit 3000', [vd])).map(vehPub);
    }
    return res;
  }

  function horaTel(b: Cuerpo) {
    const ah = ahora();
    let t = Number(b.hora_tel_ms) || 0;
    const env = Number(b.enviado_ms) || 0;
    if (!t) return ah;
    if (env) { const dif = ah - env; if (Math.abs(dif) > 90000) t += dif; }
    if (t > ah) t = ah;
    if (t < ah - 7 * 86400000) t = ah;
    return t;
  }

  /* --- fotos --- */
  function base64aBytes(b64: string) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesABase64(b: Uint8Array) {
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function guardarFoto(db: Db, movId: string, clase: string, dataUrl: unknown) {
    const m = /^data:(image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(str(dataUrl));
    exigir(m && m[2].length < 4000000, 'foto inválida o demasiado grande');
    exigir(idValido(movId) && /^(vehiculo|ci|carga|salida|mini|baul|s?doc\d{1,2})$/.test(clase), 'foto sin referencia');
    const t = ahora();
    const id = 'f' + azarDe(BASE62, 23);
    const ruta = `${mes(t)}/${dia(t).slice(8)}/por_${movId}_${clase}_${id}.jpg`;
    await almacen.subir(ruta, base64aBytes(m![2]));
    await db.q('insert into porteria.fotos (id, mov_id, clase, ruta) values ($1, $2, $3, $4)', [id, movId, clase, ruta]);
    return id;
  }
  async function fotoDe(db: Db, mov: Record<string, unknown>, fotos: unknown, clase: string) {
    const id = str(mov['foto_' + clase]);
    if (/^[A-Za-z0-9_-]{15,80}$/.test(id)) return id;
    const fs = (fotos || {}) as Record<string, unknown>;
    if (fs[clase]) return guardarFoto(db, str(mov.id), clase, fs[clase]);
    return '';
  }
  async function foto(b: Cuerpo) {
    const id = str(b.id);
    exigir(/^[A-Za-z0-9_-]{15,80}$/.test(id), 'foto desconocida');
    const f = (await base.q<{ ruta: string }>('select ruta from porteria.fotos where id = $1', [id]))[0];
    exigir(f, 'la foto ya no está disponible');
    const bytes = await almacen.bajar(f.ruta);
    exigir(bytes, 'la foto ya no está disponible');
    return { ok: true, id, imagen: 'data:image/jpeg;base64,' + bytesABase64(bytes!) };
  }

  /* --- IA: lee la chapa y la cédula --- */
  async function iaFoto(u: Usuario, b: Cuerpo) {
    exigirPortero(u);
    const clase = str(b.clase);
    const fotoId = await base.tx((db) => guardarFoto(db, str(b.mov_id), clase, b.imagen));
    const r: Record<string, unknown> = { ok: true, foto: fotoId, clase, ia: false, lectura: null };
    const tipo = clase === 'vehiculo' ? 'vehiculo' : /^(ci|s?doc\d+)$/.test(clase) ? 'ci' : '';
    if (!tipo || !E.ia) return r;
    const x = await E.ia(tipo, str(b.imagen).replace(/^data:image\/jpeg;base64,/, ''));
    if (!x.o) { r.ia_error = x.error; return r; }
    r.ia = true;
    const o = x.o;
    const conf = ['alta', 'media', 'baja'].indexOf(str(o.confianza)) >= 0 ? o.confianza : 'media';
    const nulo = (v: unknown) => (v === null || v === undefined || /^(null|ninguno|no se lee|n\/a)$/i.test(str(v).trim()) ? '' : v);
    if (tipo === 'vehiculo') {
      const pv = ent(o.personas_visibles, null);
      r.lectura = { chapa: normChapa(nulo(o.chapa)), tipo: o.tipo === 'tractor' ? 'maquinaria' : CONFIG.TIPOS.indexOf(str(o.tipo)) >= 0 ? o.tipo : '', descripcion: txt(nulo(o.descripcion), 80), personas_visibles: pv !== null && pv >= 0 ? pv : null, confianza: conf };
    } else {
      r.lectura = { tipo_documento: txt(o.tipo_documento, 30), numero: str(nulo(o.numero)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), nombres: txt(nulo(o.nombres), 80), apellidos: txt(nulo(o.apellidos), 80), nacimiento: /^\d{4}-\d{2}-\d{2}$/.test(str(o.nacimiento)) ? o.nacimiento : '', vencimiento: /^\d{4}-\d{2}-\d{2}$/.test(str(o.vencimiento)) ? o.vencimiento : '', confianza: conf };
    }
    return r;
  }

  /* --- pedidos ya procesados (el teléfono puede mandar dos veces lo mismo) --- */
  async function procesado(db: Db, clave: string) {
    const r = await db.q<{ respuesta: Record<string, unknown> }>(`select respuesta from porteria.procesados where clave = $1 and creado_en > now() - interval '6 hours'`, [clave]);
    return r[0] ? r[0].respuesta || {} : null;
  }
  const marcarProcesado = (db: Db, clave: string, respuesta: Record<string, unknown> = {}) =>
    db.q('insert into porteria.procesados (clave, respuesta) values ($1, $2) on conflict (clave) do update set respuesta = excluded.respuesta, creado_en = now()', [clave, JSON.stringify(respuesta)]);

  async function docs(db: Db, lst: unknown, fotos: unknown, movId: string, pref: string) {
    const out: Record<string, string>[] = [];
    const fs = (fotos || {}) as Record<string, unknown>;
    const arr = Array.isArray(lst) ? lst.slice(0, 30) : [];
    for (let i = 0; i < arr.length; i++) {
      const d = (arr[i] || {}) as Record<string, unknown>;
      let f = /^[A-Za-z0-9_-]{15,80}$/.test(str(d.foto)) ? str(d.foto) : '';
      if (!f && fs[pref + (i + 1)]) { try { f = await guardarFoto(db, movId, pref + (i + 1), fs[pref + (i + 1)]); } catch { /* sigue sin foto */ } }
      out.push({ nombre: txt(d.nombre, 120), ci: ciLimpia(d.ci), foto: f, sin: si(d.sin) || d.sin === true ? 'si' : '' });
    }
    return out;
  }
  async function nuevaFila(db: Db, v: Mov, mini: string) {
    v.mini = mini || '';
    await guardarMov(db, v);
  }

  /* --- entrada --- */
  async function entrada(u: Usuario, b: Cuerpo) {
    exigirPortero(u);
    const m = (b.mov || {}) as Record<string, unknown>;
    exigir(idValido(m.id), 'registro sin identificador');
    const id = str(m.id);
    return escribir(async (db) => {
      if ((await procesado(db, 'mov_' + id)) || (await movPorId(db, id))) return Object.assign(await estado(db, u, b, true), { mov_id: id, repetido: true });
      const ah = ahora(); const ms = horaTel(m);
      const tipo = CONFIG.TIPOS.indexOf(str(m.tipo)) >= 0 ? str(m.tipo) : 'otro';
      const chapa = normChapa(m.chapa); const sinChapa = !chapa;
      const destino = str(m.destino); exigir(destino === CONFIG.PASO || CONFIG.ESTANCIAS.indexOf(destino) >= 0, 'Falta elegir a dónde va');
      const motivo = txt(m.motivo, 60); exigir(motivo, 'Falta el motivo');
      const otras = Math.max(0, Math.min(200, entN(m.otras_personas, 0)));
      exigir(CONFIG.PORTONES.indexOf(str(m.porton)) >= 0, 'Falta elegir el portón');
      const lst = await chapaLista(db, chapa);
      const v: Mov = {
        id, estado: 'adentro', periodico: lst && lst.tipo === 'periodico' ? 'si' : '', fecha: dia(ms), entrada_en: iso(ms), chapa,
        conductor_nombre: txt(m.conductor_nombre, 120), conductor_ci: ciLimpia(m.conductor_ci),
        destino, motivo, tipo, entrada_porton: str(m.porton), salida_porton: '', alertas: '',
        descripcion: txt(m.descripcion, 80), sin_chapa: sinChapa ? 'si' : '', chapa_ia: normChapa(m.chapa_ia), motivo_detalle: txt(m.motivo_detalle, 200),
        ci_ia: txt(m.ci_ia, 200), sin_documento: si(m.sin_documento) ? 'si' : '', otras_personas: String(otras), personas: String(otras + 1),
        carga: si(m.carga) ? 'si' : 'no', carga_detalle: txt(m.carga_detalle, 200), entrada_ms: String(ms), entrada_por: u.nombre, entrada_por_id: u.id,
        entrada_hora_tel: Number(m.hora_tel_ms) ? iso(Number(m.hora_tel_ms)) : '', entrada_recibida_en: iso(ah),
        foto_vehiculo: await fotoDe(db, m, b.fotos, 'vehiculo'), foto_ci: await fotoDe(db, m, b.fotos, 'ci'), foto_carga: await fotoDe(db, m, b.fotos, 'carga'),
        app_version: txt(b.appv, 12), reingreso: si(m.reingreso) ? 'si' : '', foto_mini: '',
      };
      const acomp = await docs(db, m.acompanantes, b.fotos, id, 'doc'); v.acompanantes = acomp.length ? JSON.stringify(acomp) : '';
      // Reingreso de un vehículo conocido: si es el mismo conductor, vale la foto de la cédula de la visita anterior.
      if (!v.foto_ci && v.reingreso && chapa && v.conductor_ci) { const ant = await vehiculoDe(db, chapa); if (ant && ant.ultima_ci === v.conductor_ci && ant.ultima_foto_ci) v.foto_ci = str(ant.ultima_foto_ci); }
      if (lst && lst.tipo === 'observado') agregarAlerta(v, 'chapa_observada');
      if (v.sin_documento || acomp.some((d) => d.sin)) agregarAlerta(v, 'sin_documento');
      // El mismo vehículo figuraba adentro: faltó registrar su salida. Se cierra la visita anterior y queda marcada.
      const previo = await abiertoPorChapa(db, chapa); const p = await parametros(db); const fase = si(p.fase_implementacion);
      if (previo) {
        previo.estado = 'salio'; previo.salida_en = v.entrada_en; previo.salida_ms = v.entrada_ms; previo.salida_obs = 'Sin salida registrada: se cerró al volver a entrar' + (fase ? ' (fase de implementación)' : ''); previo.mini = ''; previo.minutos = String(Math.round((ms - Number(previo.entrada_ms)) / 60000));
        if (!fase) { agregarAlerta(previo, 'sin_salida'); agregarAlerta(v, 'entrada_repetida'); }
        await guardarMov(db, previo);
      }
      const mini = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,16000}$/.test(str(m.mini)) ? str(m.mini) : '';
      if (mini) { try { v.foto_mini = await guardarFoto(db, id, 'mini', mini); } catch { /* sin miniatura */ } }
      await nuevaFila(db, v, mini); await indiceVehiculo(db, v, 'entrada'); await marcarProcesado(db, 'mov_' + id);
      if (!v.periodico) {
        if (CONFIG.ESTANCIAS.indexOf(destino) >= 0 && si(p.aviso_ingresos)) await encolar(db, 'ingreso', v, [destino, vehiculoTxt(v), personasTxt(v), motivoTxt(v), v.entrada_porton + ', ' + diaHora(ms)], '1');
        if (lst && lst.tipo === 'observado' && si(p.aviso_novedades)) await encolar(db, 'novedad', v, ['ingresó una chapa que está en observación' + (lst.nota ? ' (' + txt(lst.nota, 80) + ')' : ''), vehiculoTxt(v), 'Destino: ' + destino + '. ' + personasTxt(v), v.entrada_porton + ', ' + diaHora(ms)], 'obs');
      }
      await subirRev(db);
      log(u, 'entrada', id, (chapa || 'sin chapa') + ' → ' + destino + ' · ' + motivo + ' · ' + v.personas + ' pers.', b.appv);
      return Object.assign(await estado(db, u, b, true), { mov_id: id });
    });
  }

  /* --- salida --- */
  async function salida(u: Usuario, b: Cuerpo) {
    exigirPortero(u);
    const sid = str(b.sal_id); exigir(idValido(sid), 'salida sin identificador');
    return escribir(async (db) => {
      if (await procesado(db, 'sal_' + sid)) return Object.assign(await estado(db, u, b, true), { repetido: true });
      const ms = horaTel(b); const chapa = normChapa(b.chapa);
      const porton = CONFIG.PORTONES.indexOf(str(b.porton)) >= 0 ? str(b.porton) : ''; exigir(porton, 'Falta elegir el portón');
      const pers = ent(b.personas_salida, null); exigir(pers !== null && pers >= 0 && pers <= 200, 'Falta la cantidad de personas que salen');
      let v = b.id ? await movPorId(db, str(b.id)) : null; if (v && v.estado !== 'adentro') v = null;
      if (!v && !b.id) v = await abiertoPorChapa(db, chapa);
      const p = await parametros(db);
      const fotoSalida = await fotoDe(db, { id: (v && v.id) || sid, foto_salida: b.foto_salida }, b.fotos, 'salida');
      if (!v) {
        if (b.id && (await movPorId(db, str(b.id)))) { await marcarProcesado(db, 'sal_' + sid); return Object.assign(await estado(db, u, b, true), { repetido: true }); }
        exigir(si(b.sin_entrada), 'Ese vehículo no figura adentro');
        exigir(chapa || txt(b.salida_obs, 300), 'Falta la chapa o una nota de quién sale');
        const lst = await chapaLista(db, chapa); const fase = si(p.fase_implementacion); const esPer = !!(lst && lst.tipo === 'periodico');
        // En fase de implementación es normal que salga quien entró antes de empezar a usar el app: se registra sin alerta.
        const n: Mov = { id: sid, estado: 'salio', periodico: esPer ? 'si' : '', fecha: dia(ms), entrada_en: '', chapa, conductor_nombre: txt(b.conductor_nombre, 120), conductor_ci: ciLimpia(b.conductor_ci), destino: '', motivo: fase ? 'Sin entrada (fase de implementación)' : '', tipo: CONFIG.TIPOS.indexOf(str(b.tipo)) >= 0 ? str(b.tipo) : 'otro', entrada_porton: '', salida_porton: porton, alertas: fase ? '' : 'salida_sin_entrada', sin_chapa: chapa ? '' : 'si', entrada_ms: '', salida_en: iso(ms), salida_ms: String(ms), salida_por: u.nombre, salida_por_id: u.id, personas_salida: String(pers), salida_obs: txt(b.salida_obs, 300), revisado: lista(b.revisado).join(','), foto_salida: fotoSalida, foto_mini: '', app_version: txt(b.appv, 12) };
        const ds = await docs(db, b.docs_salida, b.fotos, sid, 'sdoc'); n.docs_salida = ds.length ? JSON.stringify(ds) : '';
        if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,16000}$/.test(str(b.mini))) { try { n.foto_mini = await guardarFoto(db, sid, 'mini', b.mini); } catch { /* sin miniatura */ } }
        await nuevaFila(db, n, ''); await marcarProcesado(db, 'sal_' + sid);
        if (!esPer && !fase && si(p.aviso_novedades)) await encolar(db, 'novedad', n, ['salió un vehículo que no tenía entrada registrada', vehiculoTxt(n), 'Salieron ' + pers + ' persona(s). ' + (n.conductor_nombre ? 'Conductor: ' + n.conductor_nombre + '. ' : '') + (n.salida_obs || 'Sin observaciones'), porton + ', ' + diaHora(ms)], 'sinent');
        await subirRev(db); log(u, 'salida_sin_entrada', sid, (chapa || 'sin chapa') + ' · ' + pers + ' pers.', b.appv);
        return Object.assign(await estado(db, u, b, true), { mov_id: sid, sin_entrada: true });
      }
      const min = Math.max(0, Math.round((ms - Number(v.entrada_ms)) / 60000));
      v.estado = 'salio'; v.salida_en = iso(ms); v.salida_ms = String(ms); v.salida_porton = porton; v.salida_por = u.nombre; v.salida_por_id = u.id;
      v.personas_salida = String(pers); v.salida_obs = txt(b.salida_obs, 300); v.revisado = lista(b.revisado).join(','); v.foto_salida = fotoSalida; v.minutos = String(min); v.mini = '';
      const esPeriodico = si(v.periodico); const noCoinciden = !esPeriodico && String(pers) !== String(v.personas);
      if (noCoinciden) agregarAlerta(v, 'personas_no_coinciden');
      const ds = await docs(db, b.docs_salida, b.fotos, v.id, 'sdoc'); v.docs_salida = ds.length ? JSON.stringify(ds) : '';
      v.foto_baul = await fotoDe(db, { id: v.id, foto_baul: b.foto_baul }, b.fotos, 'baul');
      // Superó el tiempo límite (de paso o según el motivo): queda la alerta y se comprueba el protocolo de salida.
      const lim = limiteMov(v, p); const excedido = lim > 0 && min > lim;
      if (excedido) {
        agregarAlerta(v, v.destino === CONFIG.PASO ? 'paso_demora' : 'tiempo_excedido'); v.limite_min = String(lim);
        const completo = v.foto_salida && v.foto_baul && ds.filter((d) => d.foto || d.sin).length >= pers!;
        v.protocolo = completo ? 'completo' : 'incompleto'; if (!completo) agregarAlerta(v, 'protocolo_incompleto');
      }
      if (ds.some((d) => d.sin)) agregarAlerta(v, 'sin_documento');
      // Con la lista completa de quienes entraron, una cédula que sale y no figura en la entrada queda marcada.
      {
        let entr: { ci?: string }[] = []; try { entr = JSON.parse(v.acompanantes || '[]'); } catch { /* vacío */ }
        const cis = entr.map((d) => d.ci).concat([v.conductor_ci]).filter(Boolean);
        if (entr.length && entr.length + 1 >= entN(v.personas, 0) && ds.some((d) => d.ci && cis.indexOf(d.ci) < 0)) agregarAlerta(v, 'documentos_no_coinciden');
      }
      await guardarMov(db, v); await marcarProcesado(db, 'sal_' + sid);
      const aQuien = v.destino === CONFIG.PASO ? 'iba de paso' : 'iba a ' + v.destino;
      if (!esPeriodico && noCoinciden && si(p.aviso_novedades)) await encolar(db, 'novedad', v, ['en la salida no coincide la cantidad de personas (entraron ' + v.personas + ', salen ' + pers + ')', vehiculoTxt(v), 'El vehículo ' + aQuien + ' y estuvo ' + duracionTxt(min) + ' adentro. ' + (v.salida_obs || 'Sin observaciones'), porton + ', ' + diaHora(ms)], 'pers');
      else if (!esPeriodico && CONFIG.ESTANCIAS.indexOf(v.destino) >= 0 && si(p.aviso_salidas)) await encolar(db, 'novedad', v, ['salió el vehículo que había ingresado a ' + v.destino, vehiculoTxt(v), 'Estuvo ' + duracionTxt(min) + ' adentro. Salieron ' + pers + ' persona(s)', porton + ', ' + diaHora(ms)], 'sal');
      await subirRev(db);
      log(u, 'salida', v.id, (v.chapa || 'sin chapa') + ' · ' + duracionTxt(min) + ' · entraron ' + v.personas + ', salen ' + pers, b.appv);
      return Object.assign(await estado(db, u, b, true), { mov_id: v.id, minutos: min });
    });
  }

  /* --- periódico: pasa sin verificación --- */
  async function pasoPeriodico(u: Usuario, b: Cuerpo) {
    exigirPortero(u);
    const pid = str(b.pid); exigir(idValido(pid), 'paso sin identificador');
    return escribir(async (db) => {
      const prev = await procesado(db, 'pat_' + pid);
      if (prev) return Object.assign(await estado(db, u, b, true), prev, { repetido: true });
      const chapa = normChapa(b.chapa); const lst = await chapaLista(db, chapa);
      exigir(lst && lst.tipo === 'periodico', 'Esa chapa no está en la lista de periódicos o se le venció el plazo');
      const porton = CONFIG.PORTONES.indexOf(str(b.porton)) >= 0 ? str(b.porton) : ''; exigir(porton, 'Falta elegir el portón');
      const ms = horaTel(b); let v = await abiertoPorChapa(db, chapa); let sentido: string, id: string;
      if (v) {
        sentido = 'salida'; id = v.id; v.estado = 'salio'; v.salida_en = iso(ms); v.salida_ms = String(ms); v.salida_porton = porton; v.salida_por = u.nombre; v.salida_por_id = u.id;
        v.minutos = String(Math.max(0, Math.round((ms - Number(v.entrada_ms)) / 60000))); v.mini = ''; await guardarMov(db, v);
      } else {
        sentido = 'entrada'; id = pid; const ant = await vehiculoDe(db, chapa);
        v = { id: pid, estado: 'adentro', periodico: 'si', fecha: dia(ms), entrada_en: iso(ms), chapa, conductor_nombre: txt(lst!.titular, 120), destino: CONFIG.ESTANCIAS.indexOf(str(lst!.estancia)) >= 0 ? str(lst!.estancia) : '', motivo: 'Periódico', motivo_detalle: txt(lst!.categoria, 40), tipo: (ant && CONFIG.TIPOS.indexOf(str(ant.ultimo_tipo)) >= 0 && str(ant.ultimo_tipo)) || 'camioneta', descripcion: ant ? txt(ant.ultima_descripcion, 80) : '', entrada_porton: porton, salida_porton: '', alertas: '', entrada_ms: String(ms), entrada_por: u.nombre, entrada_por_id: u.id, entrada_recibida_en: iso(ahora()), app_version: txt(b.appv, 12) };
        await nuevaFila(db, v, '');
      }
      const ix = await vehiculoDe(db, chapa);
      if (ix) await db.q('update porteria.vehiculos set ultimo_sentido = $2 where chapa = $1', [chapa, sentido]);
      else await indiceVehiculo(db, v, sentido);
      const r = { mov_id: id, sentido, titular: str(lst!.titular), categoria: str(lst!.categoria) };
      await marcarProcesado(db, 'pat_' + pid, r);
      await subirRev(db); log(u, 'periodico_' + sentido, id, chapa + ' · ' + porton, b.appv);
      return Object.assign(await estado(db, u, b, true), r);
    });
  }
  async function periodicoCorregir(u: Usuario, b: Cuerpo) {
    // El sistema supuso el sentido (entrada/salida) por el último paso; si faltó registrar uno, el portero lo corrige.
    exigirPortero(u);
    const sentido = b.sentido === 'entrada' ? 'entrada' : 'salida';
    return escribir(async (db) => {
      const v = await movPorId(db, str(b.id)); exigir(v && si(v.periodico) && v.estado !== 'anulado', 'Ese paso ya no se puede corregir');
      const porton = CONFIG.PORTONES.indexOf(str(b.porton)) >= 0 ? str(b.porton) : (v.salida_porton || v.entrada_porton);
      if (sentido === 'entrada' && v.estado === 'salio') {
        // Se había tomado como salida: la visita anterior queda "sin salida registrada" y se abre una entrada nueva a esa hora.
        const ms = Number(v.salida_ms) || ahora();
        v.salida_obs = 'Sin salida registrada (corregido por el portero)'; agregarAlerta(v, 'sin_salida'); await guardarMov(db, v);
        const n: Mov = { id: nuevoId('p'), estado: 'adentro', periodico: 'si', fecha: dia(ms), entrada_en: iso(ms), chapa: v.chapa, conductor_nombre: v.conductor_nombre, destino: v.destino || '', motivo: 'Periódico', motivo_detalle: v.motivo_detalle || '', descripcion: v.descripcion || '', tipo: v.tipo || 'camioneta', entrada_porton: porton, salida_porton: '', alertas: '', entrada_ms: String(ms), entrada_por: u.nombre, entrada_por_id: u.id, entrada_recibida_en: iso(ahora()) };
        await nuevaFila(db, n, ''); await subirRev(db); log(u, 'periodico_corregir', n.id, v.chapa + ' → entrada', b.appv);
        return Object.assign(await estado(db, u, b, true), { mov_id: n.id, sentido: 'entrada' });
      }
      if (sentido === 'salida' && v.estado === 'adentro') {
        // Se había tomado como entrada: en realidad salía y faltó registrar cuándo entró.
        v.estado = 'salio'; v.salida_en = v.entrada_en; v.salida_ms = v.entrada_ms; v.salida_porton = porton; v.salida_por = u.nombre; v.salida_por_id = u.id; v.entrada_en = ''; v.entrada_ms = ''; v.entrada_porton = ''; v.salida_obs = 'Sin entrada registrada (corregido por el portero)'; agregarAlerta(v, 'salida_sin_entrada'); v.mini = ''; await guardarMov(db, v);
        await subirRev(db); log(u, 'periodico_corregir', v.id, v.chapa + ' → salida', b.appv);
        return Object.assign(await estado(db, u, b, true), { mov_id: v.id, sentido: 'salida' });
      }
      return Object.assign(await estado(db, u, b, true), { mov_id: v.id, sentido });
    });
  }

  /* --- consultas --- */
  async function historial(u: Usuario, b: Cuerpo) {
    const hoyD = dia(ahora());
    const hasta = /^\d{4}-\d{2}-\d{2}$/.test(str(b.hasta)) ? str(b.hasta) : hoyD;
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(str(b.desde)) ? str(b.desde) : '';
    const q = txt(b.q, 60).toUpperCase(); const qc = normChapa(q);
    const limite = Math.max(1, Math.min(500, entN(b.limite, 200))); const saltar = Math.max(0, entN(b.saltar, 0));
    const f = { destino: txt(b.destino, 40), motivo: txt(b.motivo, 60), tipo: txt(b.tipo, 20), porton: txt(b.porton, 20), estado: txt(b.estado, 20), alerta: txt(b.alerta, 30), periodico: txt(b.periodico, 5), chapa: normChapa(b.chapa) };
    const w: string[] = ['left(fecha, 10) <= $1']; const ps: unknown[] = [hasta];
    const p = (v: unknown) => { ps.push(v); return '$' + ps.length; };
    if (desde) w.push(`left(fecha, 10) >= ${p(desde)}`);
    if (!esAdmin(u)) w.push(`estado <> 'anulado'`);
    if (f.estado) w.push(`estado = ${p(f.estado)}`);
    if (f.destino) w.push(`destino = ${p(f.destino)}`);
    if (f.motivo) w.push(`motivo = ${p(f.motivo)}`);
    if (f.tipo) w.push(`tipo = ${p(f.tipo)}`);
    if (f.porton) { const x = p(f.porton); w.push(`(entrada_porton = ${x} or salida_porton = ${x})`); }
    if (f.periodico === 'si') w.push(`lower(periodico) in ('si', 'sí', 'true', '1', 'x')`);
    else if (f.periodico === 'no') w.push(`lower(periodico) not in ('si', 'sí', 'true', '1', 'x')`);
    if (f.alerta === 'cualquiera') w.push(`alertas <> ''`);
    else if (f.alerta) w.push(`${p(f.alerta)} = any (string_to_array(alertas, ','))`);
    if (f.chapa) w.push(`chapa = ${p(f.chapa)}`);
    if (q) {
      const conds = [`upper(conductor_nombre) like ${p('%' + q.replace(/[%_\\]/g, '\\$&') + '%')}`];
      if (qc) { const x = p('%' + qc + '%'); conds.push(`chapa like ${x}`, `conductor_ci like ${x}`); }
      w.push('(' + conds.join(' or ') + ')');
    }
    const filas = await base.q(`select *, count(*) over () as total from porteria.movimientos where ${w.join(' and ')}
      order by coalesce(nullif(entrada_ms, 0), salida_ms, 0) desc, orden desc limit ${p(limite)} offset ${p(saltar)}`, ps);
    let total = filas[0] ? Number(filas[0].total) : 0;
    if (!filas.length && saltar) total = Number((await base.q(`select count(*) as n from porteria.movimientos where ${w.join(' and ')}`, ps.slice(0, -2)))[0].n);
    return { ok: true, filas: filas.map((x) => movPub(aMov(x))), total, mas: total > saltar + filas.length, hora: ahora() };
  }
  async function movUno(b: Cuerpo) {
    const id = str(b.id); exigir(idValido(id), 'registro desconocido');
    const v = await movPorId(base, id); exigir(v, 'registro desconocido');
    return { ok: true, mov: v.estado === 'adentro' ? vivoPub(v) : movPub(v), hora: ahora() };
  }
  async function vehiculo(u: Usuario, b: Cuerpo) {
    const chapa = normChapa(b.chapa); exigir(chapa.length >= 3, 'chapa demasiado corta');
    const ix = await vehiculoDe(base, chapa); const lst = await chapaLista(base, chapa); const ab = await abiertoPorChapa(base, chapa);
    const r = await historial(u, { chapa, limite: 15 });
    return { ok: true, chapa, indice: ix ? { visitas: entN(ix.visitas, 0), primera_vez: ix.primera_vez, ultima_entrada: ix.ultima_entrada, ultimo_destino: ix.ultimo_destino, ultimo_motivo: ix.ultimo_motivo, ultimo_tipo: ix.ultimo_tipo, ultimo_conductor: ix.ultimo_conductor, ultima_ci: ix.ultima_ci, ultima_descripcion: ix.ultima_descripcion } : null,
      lista: lst && u.rol !== 'visor' ? { tipo: lst.tipo, categoria: lst.categoria, titular: lst.titular, hasta: str(lst.hasta).slice(0, 10), nota: lst.nota } : null, abierto: ab ? vivoPub(ab) : null, visitas: r.filas, total: r.total, hora: ahora() };
  }

  /* --- administración --- */
  async function anular(u: Usuario, b: Cuerpo) {
    exigirAdmin(u); const motivo = txt(b.motivo, 200); exigir(motivo, 'Escriba el motivo de la anulación');
    return escribir(async (db) => {
      const id = str(b.id); const v = await movPorId(db, id); exigir(v, 'registro desconocido');
      v.estado = 'anulado'; v.anulado_por = u.nombre; v.anulado_motivo = motivo; v.mini = ''; await guardarMov(db, v);
      await subirRev(db); log(u, 'anular', id, motivo, b.appv);
      return estado(db, u, b, true);
    });
  }
  async function cerrar(u: Usuario, b: Cuerpo) {
    exigirAdmin(u); const motivo = txt(b.motivo, 200); exigir(motivo, 'Escriba por qué se cierra sin salida');
    return escribir(async (db) => {
      const v = await movPorId(db, str(b.id)); exigir(v && v.estado === 'adentro', 'Ese registro ya no figura adentro');
      const ms = ahora(); v.estado = 'salio'; v.salida_en = iso(ms); v.salida_ms = String(ms); v.salida_por = u.nombre; v.salida_por_id = u.id; v.salida_obs = 'Cerrado por administración: ' + motivo; v.minutos = String(Math.round((ms - Number(v.entrada_ms)) / 60000)); v.mini = ''; agregarAlerta(v, 'cerrado_admin'); await guardarMov(db, v);
      await subirRev(db); log(u, 'cerrar', v.id, motivo, b.appv);
      return estado(db, u, b, true);
    });
  }
  async function usuariosLista(db: Db, u: Usuario) {
    exigirAdmin(u);
    const fs = await db.q('select * from porteria.usuarios order by creado_en, id');
    return { ok: true, usuarios: fs.map((f) => ({ id: f.id, nombre: f.nombre, rol: f.rol, telefono: f.telefono, idioma: f.idioma || 'es', estancias: lista(f.estancias), avisos: f.avisos || 'si', porton: f.porton, token_pista: f.perfil_id ? 'Ypoti Campo' : f.token_pista, activo: !!f.activo, nota: f.nota, creado_en: f.creado_en ? iso(new Date(f.creado_en as string).getTime()) : '', ultimo_acceso: f.ultimo_acceso ? iso(new Date(f.ultimo_acceso as string).getTime()) : '' })) };
  }
  async function usuarioGuardar(u: Usuario, b: Cuerpo) {
    exigirAdmin(u); const d = (b.usuario || {}) as Record<string, unknown>;
    return escribir(async (db) => {
      const todos = await db.q('select * from porteria.usuarios');
      const f = d.id ? todos.filter((x) => x.id === str(d.id))[0] : null; exigir(!d.id || f, 'usuario desconocido');
      const nombre = txt(d.nombre, 80); exigir(nombre, 'Falta el nombre');
      const rol = ['admin', 'portero', 'visor'].indexOf(str(d.rol)) >= 0 ? str(d.rol) : ''; exigir(rol, 'Falta el papel');
      const activo = d.activo === undefined ? true : !!d.activo && d.activo !== 'no';
      exigir(!todos.some((x) => x !== f && str(x.nombre).toLowerCase() === nombre.toLowerCase() && x.activo), 'Ya hay un usuario activo con ese nombre');
      if (f && f.rol === 'admin' && f.activo && (rol !== 'admin' || !activo)) exigir(todos.some((x) => x !== f && x.rol === 'admin' && x.activo), 'Tiene que quedar al menos un administrador activo');
      const tel = telefono(d.telefono); exigir(!str(d.telefono).trim() || tel.length >= 10, 'El teléfono no parece válido (con código de país: 595…)');
      const est = lista(d.estancias).filter((e) => e === '*' || CONFIG.ESTANCIAS.indexOf(e) >= 0);
      const datos = [nombre, rol, tel, d.idioma === 'pt_BR' ? 'pt_BR' : 'es', est.join(','), d.avisos === 'no' || d.avisos === false ? 'no' : 'si', CONFIG.PORTONES.indexOf(str(d.porton)) >= 0 ? str(d.porton) : '', activo, txt(d.nota, 200)];
      let token = ''; let id = f ? str(f.id) : '';
      if (!f) {
        token = tokenNuevo(); id = nuevoId('u');
        await db.q(`insert into porteria.usuarios (id, nombre, rol, telefono, idioma, estancias, avisos, porton, activo, nota, token_hash, token_pista, creado_por)
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`, [id, ...datos, await hashToken(db, token), token.slice(-4), u.nombre]);
        log(u, 'usuario_nuevo', id, nombre + ' · ' + rol, b.appv);
      } else {
        await db.q('update porteria.usuarios set nombre = $2, rol = $3, telefono = $4, idioma = $5, estancias = $6, avisos = $7, porton = $8, activo = $9, nota = $10 where id = $1', [id, ...datos]);
        if (b.nuevo_token) { token = tokenNuevo(); await db.q('update porteria.usuarios set token_hash = $2, token_pista = $3 where id = $1', [id, await hashToken(db, token), token.slice(-4)]); }
        if (!activo) await db.q('delete from porteria.accesos where usuario_id = $1', [id]);
        log(u, b.nuevo_token ? 'usuario_token' : 'usuario_editar', id, nombre + ' · ' + rol + (activo ? '' : ' · baja'), b.appv);
      }
      const r: Record<string, unknown> = await usuariosLista(db, u); r.id = id;
      if (token) { r.token = token; r.enlace = 'https://ypoti.com/apps/porteria/#t=' + token; }
      return r;
    });
  }
  async function chapaGuardar(u: Usuario, b: Cuerpo) {
    exigirAdmin(u); const chapa = normChapa(b.chapa); exigir(chapa.length >= 5, 'La chapa no parece válida');
    const tipo = b.tipo === 'observado' ? 'observado' : 'periodico';
    let hasta = str(b.hasta).slice(0, 10);
    if (tipo !== 'periodico') hasta = '';
    else if (hasta) { exigir(/^\d{4}-\d{2}-\d{2}$/.test(hasta), 'La fecha de vencimiento no es válida'); exigir(hasta >= dia(ahora()), 'La fecha de vencimiento ya pasó'); }
    return escribir(async (db) => {
      const categoria = tipo === 'periodico' ? (txt(b.categoria, 40) || 'Otro') : '';
      const titular = txt(b.titular, 80);
      const estancia = tipo === 'periodico' && CONFIG.ESTANCIAS.indexOf(str(b.estancia)) >= 0 ? str(b.estancia) : '';
      await db.q(`insert into porteria.chapas (chapa, tipo, categoria, titular, estancia, hasta, nota, activo, agregado_por, agregado_en) values ($1,$2,$3,$4,$5,$6,$7,true,$8,$9)
        on conflict (chapa) do update set tipo = excluded.tipo, categoria = excluded.categoria, titular = excluded.titular, estancia = excluded.estancia, hasta = excluded.hasta, nota = excluded.nota, activo = true, agregado_por = excluded.agregado_por, agregado_en = excluded.agregado_en`,
        [chapa, tipo, categoria, titular, estancia, hasta, txt(b.nota, 200), u.nombre, iso(ahora())]);
      await subirRev(db); log(u, 'chapa_guardar', chapa, tipo + (categoria ? ' · ' + categoria : '') + (titular ? ' · ' + titular : '') + (hasta ? ' · hasta ' + hasta : tipo === 'periodico' ? ' · sin plazo' : ''), b.appv);
      return estado(db, u, b, true);
    });
  }
  async function chapaBorrar(u: Usuario, b: Cuerpo) {
    exigirAdmin(u); const chapa = normChapa(b.chapa);
    return escribir(async (db) => {
      const f = (await db.q('delete from porteria.chapas where chapa = $1 returning tipo', [chapa]))[0]; exigir(f, 'chapa desconocida');
      await subirRev(db); log(u, 'chapa_borrar', chapa, str(f.tipo), b.appv);
      return estado(db, u, b, true);
    });
  }
  async function paramGuardar(u: Usuario, b: Cuerpo) {
    exigirAdmin(u); const clave = str(b.clave); const def = PARAMETROS_INICIALES.filter((p) => p[0] === clave)[0]; exigir(def, 'parámetro desconocido');
    let valor = txt(b.valor, clave === 'limites_motivo' ? 600 : 40);
    if (/^aviso_/.test(clave) || clave === 'fase_implementacion' || clave === 'modo_restricto') valor = si(valor) ? 'si' : 'no';
    else if (clave === 'limites_motivo') {
      let o: Record<string, unknown> | null = null; try { o = JSON.parse(valor); } catch { /* inválido */ }
      exigir(o && typeof o === 'object', 'Los límites no son válidos');
      const r: Record<string, number> = {};
      CONFIG.MOTIVOS.forEach((m) => { const n = entN(o![m], 0); exigir(n >= 0 && n <= 100000, 'El límite de «' + m + '» tiene que ser un número de minutos'); r[m] = n; });
      valor = JSON.stringify(r);
    } else {
      const n = ent(valor, null); exigir(n !== null && n >= 0 && n <= 100000, 'El valor tiene que ser un número');
      exigir(clave !== 'limite_paso_min' || n >= 1, 'El límite tiene que ser de al menos 1 minuto'); valor = String(n);
    }
    return escribir(async (db) => {
      await db.q('insert into porteria.parametros (clave, valor, descripcion) values ($1, $2, $3) on conflict (clave) do update set valor = excluded.valor', [clave, valor, def[2]]);
      await subirRev(db); log(u, 'param_guardar', clave, valor, b.appv);
      return estado(db, u, b, true);
    });
  }

  /* --- avisos: notificaciones del Ypoti Campo (antes, WhatsApp) --- */
  function vehiculoTxt(v: Mov) { return (TIPO_TXT[v.tipo] || 'Vehículo') + (v.chapa ? ' ' + fmtChapa(v.chapa) : ' sin chapa') + (v.descripcion ? ' (' + v.descripcion + ')' : ''); }
  function personasTxt(v: Mov) { const o = entN(v.otras_personas, 0); return (v.conductor_nombre || 'sin nombre registrado') + (o > 0 ? ' + ' + o + (o === 1 ? ' persona' : ' personas') : ', sin acompañantes'); }
  function motivoTxt(v: Mov) { return v.motivo + (v.motivo_detalle ? ' (' + v.motivo_detalle + ')' : '') + ' · ' + (v.carga === 'si' ? 'con carga' + (v.carga_detalle ? ': ' + v.carga_detalle : '') : 'sin carga'); }
  const varTxt = (s: unknown) => str(s === '' ? '-' : s).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, 300);
  /** Los mismos textos de los modelos de WhatsApp, como título y cuerpo de la notificación. */
  function textoAviso(evento: string, vars: string[]) {
    const x = vars.map(varTxt);
    if (evento === 'ingreso') return { titulo: `Portería: ingreso a ${x[0]}`, cuerpo: `${x[1]}. ${x[2]}. ${x[3]}. ${x[4]}.` };
    if (evento === 'alerta_paso') return { titulo: 'Portería: de paso con demora', cuerpo: `Lleva ${x[0]} sin salir (límite ${x[1]} min). ${x[2]}. ${x[3]}. Entró: ${x[4]}.` };
    return { titulo: 'Novedad en la portería', cuerpo: `${x[0].charAt(0).toUpperCase() + x[0].slice(1)}. ${x[1]}. ${x[2]}. ${x[3]}.` };
  }
  async function destinatarios(db: Db, evento: string, v: Mov) {
    const us = (await db.q(`select u.* from porteria.usuarios u where u.activo and u.perfil_id is not null and lower(u.avisos) <> 'no' and ${CON_PERFIL}`)).map(aUsuario);
    const deEstancia = (e: string) => us.filter((x) => { const l = lista(x.estancias); return l.indexOf('*') >= 0 || l.indexOf(e) >= 0; });
    if (evento === 'ingreso') return deEstancia(v.destino);
    if (evento === 'alerta_paso') return us;
    return CONFIG.ESTANCIAS.indexOf(v.destino) >= 0 ? deEstancia(v.destino) : us;
  }
  async function encolar(db: Db, evento: string, v: Mov, vars: string[], clave: string) {
    const t = textoAviso(evento, vars);
    let n = 0;
    for (const d of await destinatarios(db, evento, v)) {
      const r = await db.q(`insert into porteria.avisos (mov_id, evento, clave, perfil_id, para, titulo, cuerpo) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning id`, [v.id, evento, String(clave), d.perfil_id, d.nombre, t.titulo, t.cuerpo]);
      n += r.length;
    }
    if (n) hayAvisos = true;
    return n;
  }
  let hayAvisos = false;
  /** Manda las notificaciones pendientes. Va fuera del candado: la red puede tardar. */
  async function enviarAvisos() {
    hayAvisos = false;
    const pend = await base.q<{ id: number; perfil_id: string; titulo: string; cuerpo: string; mov_id: string; intentos: number; fecha: string }>(
      `select id, perfil_id, titulo, cuerpo, mov_id, intentos, fecha from porteria.avisos where estado = 'pendiente' order by id limit 50`);
    let hechos = 0;
    for (const a of pend) {
      const disps = await base.q<{ token: string }>('select token from public.dispositivos where perfil_id = $1', [a.perfil_id]);
      if (!disps.length) { await base.q(`update porteria.avisos set estado = 'sin_telefono', intentos = intentos + 1, enviado_en = now() where id = $1`, [a.id]); continue; }
      const res = await E.push(disps.map((d) => ({ to: d.token, title: a.titulo, body: a.cuerpo, data: { modulo: 'porteria', r: a.mov_id } })));
      const muertos = disps.filter((_, i) => res[i] && res[i].tokenMuerto).map((d) => d.token);
      if (muertos.length) await base.q('delete from public.dispositivos where token in (select jsonb_array_elements_text($1::jsonb))', [JSON.stringify(muertos)]);
      const alguno = res.some((x) => x && x.ok);
      const viejo = ahora() - new Date(a.fecha).getTime() > 48 * 3600000;
      if (alguno) await base.q(`update porteria.avisos set estado = 'enviado', intentos = intentos + 1, error = '', enviado_en = now() where id = $1`, [a.id]);
      else if (a.intentos + 1 >= 30 || viejo || muertos.length === disps.length) await base.q(`update porteria.avisos set estado = 'error', intentos = intentos + 1, error = $2, enviado_en = now() where id = $1`, [a.id, txt(res.map((x) => x && x.error).filter(Boolean).join('; '), 250)]);
      else await base.q(`update porteria.avisos set intentos = intentos + 1, error = $2 where id = $1`, [a.id, txt(res.map((x) => x && x.error).filter(Boolean).join('; '), 250)]);
      hechos++;
    }
    return hechos;
  }
  async function avisosEstado(u: Usuario, b: Cuerpo) {
    exigirAdmin(u);
    const ult = await base.q(`select fecha, evento, para, estado, error from porteria.avisos order by id desc limit 40`);
    void b;
    return { ok: true, activo: true, token: true, prueba: false, ia: !!E.ia, version: VERSION, notificaciones: true,
      ultimos: ult.map((x) => ({ fecha: iso(new Date(x.fecha as string).getTime()), evento: x.evento, para: x.para, estado: x.estado, error: x.error })) };
  }
  async function avisoPrueba(u: Usuario, b: Cuerpo) {
    exigirAdmin(u);
    exigir(u.perfil_id, 'La prueba llega al teléfono donde usa el Ypoti Campo: entre a la portería desde el app');
    const disps = await base.q<{ token: string }>('select token from public.dispositivos where perfil_id = $1', [u.perfil_id]);
    exigir(disps.length, 'Este teléfono todavía no tiene las notificaciones activadas en el Ypoti Campo');
    const res = await E.push(disps.map((d) => ({ to: d.token, title: 'Novedad en la portería', body: 'PRUEBA DEL SISTEMA, puede ignorar. Pedida por ' + u.nombre + ', ' + diaHora(ahora()) + '.', data: { modulo: 'porteria' } })));
    const ok = res.some((x) => x && x.ok);
    log(u, 'aviso_prueba', '', ok ? 'enviado' : 'error ' + res.map((x) => x && x.error).join('; '), b.appv);
    await volcarLog(base);
    return { ok, estado: ok ? 'enviado' : 'error', error: ok ? '' : res.map((x) => x && x.error).filter(Boolean).join('; ') || 'no se pudo enviar' };
  }

  /* --- cada minuto (pg_cron): alertas de tiempo, avisos y limpieza --- */
  async function revisarPaso() {
    return escribir(async (db) => {
      const ah = ahora(); const p = await parametros(db); let n = 0;
      const adentro = (await db.q(`select * from porteria.movimientos where estado = 'adentro' and alerta_paso_en = '' order by orden`)).map(aMov);
      for (const v of adentro) {
        const lim = limiteMov(v, p); if (!lim) continue;
        const min = (ah - Number(v.entrada_ms)) / 60000; if (min < lim) continue;
        const paso = v.destino === CONFIG.PASO;
        v.alerta_paso_en = iso(ah); v.limite_min = String(lim); agregarAlerta(v, paso ? 'paso_demora' : 'tiempo_excedido'); await guardarMov(db, v); n++;
        if (paso) { if (si(p.aviso_paso)) await encolar(db, 'alerta_paso', v, [duracionTxt(min), String(lim), vehiculoTxt(v), personasTxt(v), v.entrada_porton + ', ' + diaHora(Number(v.entrada_ms))], 'paso'); }
        else if (si(p.aviso_novedades)) await encolar(db, 'novedad', v, ['superó el tiempo límite de su visita a ' + v.destino + ' (' + v.motivo + ': ' + duracionTxt(lim) + ') y sigue adentro', vehiculoTxt(v), 'Lleva ' + duracionTxt(min) + ' adentro. ' + personasTxt(v) + '. A la salida se le pide el protocolo completo', v.entrada_porton + ', ' + diaHora(Number(v.entrada_ms))], 'tiempo');
      }
      if (n) await subirRev(db);
      return n;
    });
  }
  async function mantenimientoDiario() {
    const hoy = dia(ahora());
    if ((await leerEstado(base, 'ULT_DIARIO')) === hoy) return 0;
    await ponerEstado(base, 'ULT_DIARIO', hoy);
    await base.q(`delete from porteria.procesados where creado_en < now() - interval '1 day'`);
    const dias = entN((await parametros(base)).retencion_ci_dias, 0);
    if (!(dias > 0)) return 0;
    const viejas = await base.q<{ id: string; ruta: string }>(`select id, ruta from porteria.fotos where clase = 'ci' and creado_en < now() - make_interval(days => $1)`, [dias]);
    if (viejas.length) { await almacen.borrar(viejas.map((f) => f.ruta)); await base.q('delete from porteria.fotos where id in (select jsonb_array_elements_text($1::jsonb))', [JSON.stringify(viejas.map((f) => f.id))]); }
    return viejas.length;
  }
  async function tic() {
    const alertas = await revisarPaso();
    const avisos = await enviarAvisos();
    const fotos = await mantenimientoDiario();
    return { ok: true, alertas, avisos, fotos_borradas: fotos };
  }

  /* --- escritura con candado --- */
  function escribir<T>(fn: (db: Db) => Promise<T>) {
    return base.tx(async (db) => {
      const r = await fn(db);
      await volcarLog(db);
      return r;
    });
  }

  /* --- entrada de cada pedido --- */
  async function despachar(b: Cuerpo, jwt: string) {
    const a = str(b.accion);
    if (a === 'ping') return { ok: true, v: VERSION, hora: ahora() };
    if (a === 'tic') return tic();
    if (a === 'sso') return sso(b, jwt);
    if (a === 'salir_app') return salirApp(b);
    const u = await sesion(b);
    switch (a) {
      case 'entrar': return entrar(u, b);
      case 'sync': return estado(base, u, b, false);
      case 'ia_foto': return iaFoto(u, b);
      case 'entrada': return entrada(u, b);
      case 'salida': return salida(u, b);
      case 'paso_periodico': return pasoPeriodico(u, b);
      case 'periodico_corregir': return periodicoCorregir(u, b);
      case 'vehiculo': return vehiculo(u, b);
      case 'historial': return historial(u, b);
      case 'mov': return movUno(b);
      case 'foto': return foto(b);
      case 'anular': return anular(u, b);
      case 'cerrar': return cerrar(u, b);
      case 'usuarios_lista': return usuariosLista(base, u);
      case 'usuario_guardar': return usuarioGuardar(u, b);
      case 'chapa_guardar': return chapaGuardar(u, b);
      case 'chapa_borrar': return chapaBorrar(u, b);
      case 'param_guardar': return paramGuardar(u, b);
      case 'whatsapp_estado': return avisosEstado(u, b);
      case 'whatsapp_prueba': return avisoPrueba(u, b);
    }
    throw rechazo('acción desconocida: ' + a);
  }

  return {
    /** Atiende un pedido del app web. Siempre devuelve el JSON que espera el app (nunca lanza). */
    async atender(b: Cuerpo, jwt = ''): Promise<Record<string, unknown>> {
      LOG = [];
      try {
        return (await despachar(b || {}, jwt)) as Record<string, unknown>;
      } catch (err) {
        if (err instanceof Rechazo) return { ok: false, error: err.message, sesion_invalida: err.sesion };
        console.error('porteria ' + (b && b.accion) + ': ' + ((err as Error)?.stack || err));
        return { ok: false, interno: true, error: 'error del servidor: ' + ((err as Error)?.message || err) };
      }
    },
    /** Después de responder: manda las notificaciones que quedaron en cola. */
    async despues() {
      if (hayAvisos) await enviarAvisos();
    },
  };
}

// ===== index.ts =====
// Edge Function "porteria" — servidor de la portería sobre Supabase.
//
// Atiende al app web de la portería (ypoti.com/apps/porteria) cuando se abre
// dentro del Ypoti Campo: mismo protocolo que el Apps Script (POST con JSON y
// "accion"), mismas respuestas. La lógica está en nucleo.ts.
//
// - Sin "Verify JWT": el app web se identifica con su código de acceso (token
//   en el cuerpo). Solo la acción "sso" usa la sesión del Ypoti Campo
//   (Authorization: Bearer), para entregar ese código sin escribir nada.
// - Base: conexión directa (SUPABASE_DB_URL), con transacción y candado en
//   cada escritura. El esquema "porteria" no está en la API pública.
// - Fotos: bucket privado "porteria" con la llave de servicio.
// - IA (opcional): secreto ANTHROPIC_API_KEY (y ANTHROPIC_MODEL).
// - Notificaciones: servicio de Expo, a los teléfonos de public.dispositivos.

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 4, idle_timeout: 20 });
const aDb = (t: postgres.Sql | postgres.TransactionSql): Db => ({
  q: async (texto, params) => (await t.unsafe(texto, (params ?? []) as postgres.ParameterOrJSON<never>[])) as never,
});
const base: Base = {
  ...aDb(sql),
  tx: (fn) =>
    sql.begin(async (t) => {
      await t.unsafe(`select pg_advisory_xact_lock(hashtext('porteria'))`);
      return fn(aDb(t));
    }) as never,
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};

/* ---------- IA: lee la chapa y la cédula (igual que el Apps Script 1.3.0) ---------- */
const IA_PROMPT = {
  vehiculo: 'La foto fue tomada en la portería de una estancia en Paraguay y muestra un vehículo (auto, camioneta, camión, moto, bicicleta, tractor) o una persona a pie que quiere pasar. Lea la chapa (matrícula). Formatos habituales: Paraguay Mercosur 4 letras + 3 números (AAAA 123), Paraguay anterior 3 letras + 3 números (ABC 123), motos 3 números + 4 letras (123 AAAA); también puede ser de Brasil (ABC1D23 o ABC1234) o de Argentina (AB 123 CD). Si la chapa no se ve o no se lee con seguridad, no invente: use null. Cuente las personas que se ven dentro o sobre el vehículo. Responda SOLO con JSON, sin texto alrededor: {"chapa": "letras y números sin espacios ni guiones, o null", "tipo": "auto" | "camioneta" | "camion" | "moto" | "bicicleta" | "a_pie" | "tractor" | "otro", "descripcion": "marca, modelo y color en pocas palabras", "personas_visibles": número o null, "confianza": "alta" | "media" | "baja"}',
  ci: 'La foto muestra un documento de identidad presentado en una portería (normalmente la cédula de identidad civil de Paraguay; puede ser de otro país, una licencia de conducir o un pasaporte). Transcriba exactamente lo impreso, sin corregir ni completar. Si un dato no se lee con seguridad, use null. Responda SOLO con JSON, sin texto alrededor: {"tipo_documento": "cedula_py" | "cedula_extranjera" | "licencia" | "pasaporte" | "otro", "numero": "número del documento, sin puntos ni espacios", "nombres": "nombres", "apellidos": "apellidos", "nacimiento": "AAAA-MM-DD o null", "vencimiento": "AAAA-MM-DD o null", "confianza": "alta" | "media" | "baja"}',
};
const IA_ESQUEMA = {
  vehiculo: { type: 'object', additionalProperties: false, required: ['chapa', 'tipo', 'descripcion', 'personas_visibles', 'confianza'], properties: { chapa: { type: 'string', description: 'letras y números sin espacios; vacío si no se lee con seguridad' }, tipo: { type: 'string', enum: ['auto', 'camioneta', 'camion', 'moto', 'bicicleta', 'a_pie', 'tractor', 'otro'] }, descripcion: { type: 'string' }, personas_visibles: { type: 'integer', description: '-1 si no se puede contar' }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] } } },
  ci: { type: 'object', additionalProperties: false, required: ['tipo_documento', 'numero', 'nombres', 'apellidos', 'nacimiento', 'vencimiento', 'confianza'], properties: { tipo_documento: { type: 'string', enum: ['cedula_py', 'cedula_extranjera', 'licencia', 'pasaporte', 'otro'] }, numero: { type: 'string' }, nombres: { type: 'string' }, apellidos: { type: 'string' }, nacimiento: { type: 'string', description: 'AAAA-MM-DD o vacío' }, vencimiento: { type: 'string', description: 'AAAA-MM-DD o vacío' }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] } } },
};
const CLAVE_IA = Deno.env.get('ANTHROPIC_API_KEY') || '';
async function iaLeer(tipo: 'vehiculo' | 'ci', data: string) {
  const cuerpoBase = { model: Deno.env.get('ANTHROPIC_MODEL') || 'claude-haiku-5-5', max_tokens: 4096, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }, { type: 'text', text: IA_PROMPT[tipo] + ' Si un dato de texto no se lee, déjelo vacío. La foto puede estar girada o tomada de noche.' }] }] };
  const formato = { type: 'json_schema', schema: IA_ESQUEMA[tipo] };
  const variantes = [{ output_config: { effort: 'low', format: formato } }, { output_config: { format: formato } }, {}];
  let ultimo = '';
  for (let i = 0; i < variantes.length; i++) {
    let res: Response;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': CLAVE_IA, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ ...cuerpoBase, ...variantes[i] }) });
    } catch {
      return { o: null, error: 'sin conexión con la IA' };
    }
    const t = await res.text();
    let j: { error?: { message?: string }; content?: { type: string; text?: string }[]; stop_reason?: string } | null = null;
    try { j = JSON.parse(t); } catch { /* no es JSON */ }
    if (res.status === 400 && i < variantes.length - 1) { ultimo = 'la IA respondió 400: ' + (j?.error?.message ?? '').slice(0, 160); continue; }
    if (res.status !== 200) return { o: null, error: 'la IA respondió ' + res.status + (j?.error?.message ? ': ' + j.error.message.slice(0, 160) : '') };
    const texto = (j?.content ?? []).map((c) => (c.type === 'text' ? c.text ?? '' : '')).join('');
    const m = /\{[\s\S]*\}/.exec(texto);
    let o: Record<string, unknown> | null = null;
    try { o = m ? JSON.parse(m[0]) : null; } catch { o = null; }
    if (!o) return { o: null, error: 'la IA no devolvió datos' + (j?.stop_reason ? ' (' + j.stop_reason + ')' : '') };
    return { o, error: '' };
  }
  return { o: null, error: ultimo || 'la IA no respondió' };
}

/* ---------- notificaciones (servicio de Expo) ---------- */
async function push(mensajes: Notificacion[]): Promise<ResultadoPush[]> {
  if (!mensajes.length) return [];
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(mensajes.map((m) => ({ ...m, sound: 'default', priority: 'high', channelId: 'avisos' }))),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(j.data)) return mensajes.map(() => ({ ok: false, error: 'Expo respondió ' + res.status }));
    return j.data.map((x: { status: string; message?: string; details?: { error?: string } }) =>
      x.status === 'ok' ? { ok: true } : { ok: false, error: x.message || x.details?.error || 'error', tokenMuerto: x.details?.error === 'DeviceNotRegistered' });
  } catch {
    return mensajes.map(() => ({ ok: false, error: 'sin conexión con Expo' }));
  }
}

async function hmac(secreto: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const f = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto)));
  return Array.from(f).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const responder = (o: unknown) => new Response(JSON.stringify(o), { headers: { ...CORS, 'Content-Type': 'application/json' } });
    if (req.method === 'GET') return new Response('Servidor de la portería listo (Supabase)', { headers: CORS });
    let cuerpo: Record<string, unknown> = {};
    try { cuerpo = JSON.parse((await req.text()) || '{}'); } catch { return responder({ ok: false, error: 'pedido inválido' }); }

    const admin = ctx.supabaseAdmin;
    const almacen = {
      subir: async (ruta: string, bytes: Uint8Array) => {
        const { error } = await admin.storage.from('porteria').upload(ruta, bytes, { contentType: 'image/jpeg', upsert: false });
        if (error) throw new Error('no se pudo guardar la foto: ' + error.message);
      },
      bajar: async (ruta: string) => {
        const { data, error } = await admin.storage.from('porteria').download(ruta);
        return error || !data ? null : new Uint8Array(await data.arrayBuffer());
      },
      borrar: async (rutas: string[]) => { if (rutas.length) await admin.storage.from('porteria').remove(rutas); },
    };
    const p = crearPorteria(base, almacen, {
      ahora: () => Date.now(),
      perfilDeSesion: async (jwt) => {
        const { data, error } = await admin.auth.getUser(jwt);
        return error || !data.user ? null : data.user.id;
      },
      ia: CLAVE_IA ? iaLeer : null,
      push,
      azar: (n) => crypto.getRandomValues(new Uint8Array(n)),
      hmac,
    });
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const r = await p.atender(cuerpo, cuerpo.accion === 'sso' ? jwt : '');
    EdgeRuntime.waitUntil(p.despues().catch((e) => console.error('porteria avisos: ' + e)));
    return responder(r);
  }),
};
