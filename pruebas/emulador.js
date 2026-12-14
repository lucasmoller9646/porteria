// Emulador mínimo de Google Apps Script para correr el servidor REAL (servidor/porteria.gs) en Node.
// Cada llamada (doPost o una función del editor) corre en un contexto nuevo, como en Apps Script: las variables
// globales del script no sobreviven entre ejecuciones; sí sobreviven la planilla, Drive, las propiedades y el caché.
'use strict';
const vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto');

function crear(opc) {
  opc = opc || {};
  const fuente = fs.readFileSync(opc.archivo || path.join(__dirname, '..', 'servidor', 'porteria.gs'), 'utf8');
  const reloj = { desfase: 0, ahora() { return Date.now() + this.desfase; } };
  const E = { reloj, props: Object.assign({}, opc.props || {}), cache: new Map(), libros: new Map(), archivos: new Map(), carpetas: new Map(), fetches: [], logs: [], disparadores: [], llamadasPlanilla: 0,
    fetch: null /* (url, opciones) => {code, body} */ };
  let sec = 0; const nid = p => p + (++sec).toString(36).padStart(6, '0') + crypto.randomBytes(8).toString('hex');

  /* ----- planillas ----- */
  function Hoja(nombre) { this.nombre = nombre; this.datos = []; this.texto = new Set(); this.maxFilas = 1000; this.maxCols = 26; this.congeladas = 0; }
  const esVacio = v => v === '' || v === null || v === undefined;
  Hoja.prototype = {
    getName() { return this.nombre; },
    getLastRow() { E.llamadasPlanilla++; for (let i = this.datos.length - 1; i >= 0; i--) if ((this.datos[i] || []).some(v => !esVacio(v))) return i + 1; return 0; },
    getLastColumn() { let m = 0; this.datos.forEach(r => { for (let j = (r || []).length - 1; j >= m; j--) if (!esVacio(r[j])) { m = j + 1; break; } }); return m; },
    getMaxRows() { return Math.max(this.maxFilas, this.datos.length); }, getMaxColumns() { return this.maxCols; },
    setFrozenRows(n) { this.congeladas = n; return this; },
    deleteRow(f) { E.llamadasPlanilla++; if (f < 1) throw new Error('fila inválida'); this.datos.splice(f - 1, 1); const t = new Set(); this.texto.forEach(k => { const [r, c] = k.split(',').map(Number); if (r < f) t.add(k); else if (r > f) t.add((r - 1) + ',' + c); }); this.texto = t; },
    getRange(f, c, nf, nc) {
      nf = nf === undefined ? 1 : nf; nc = nc === undefined ? 1 : nc;
      if (!(f >= 1 && c >= 1 && nf >= 1 && nc >= 1)) throw new Error('Rango inválido: ' + [f, c, nf, nc].join(','));
      const h = this;
      return {
        getValues() { E.llamadasPlanilla++; const out = []; for (let i = 0; i < nf; i++) { const r = h.datos[f - 1 + i] || []; const fila = []; for (let j = 0; j < nc; j++) { const v = r[c - 1 + j]; fila.push(esVacio(v) ? '' : v); } out.push(fila); } return out; },
        setValues(vals) {
          E.llamadasPlanilla++;
          if (!Array.isArray(vals) || vals.length !== nf || vals.some(r => !Array.isArray(r) || r.length !== nc)) throw new Error('Los datos no coinciden con el rango (' + nf + '×' + nc + ')');
          if (c - 1 + nc > h.maxCols) h.maxCols = c - 1 + nc;
          for (let i = 0; i < nf; i++) { const ri = f - 1 + i; while (h.datos.length <= ri) h.datos.push([]); for (let j = 0; j < nc; j++) { let v = vals[i][j];
            // Como en Sheets: en una celda que NO está en formato de texto, lo que parece número o fecha deja de ser texto.
            if (typeof v === 'string' && !h.texto.has((ri + 1) + ',' + (c + j))) { if (/^-?\d+([.,]\d+)?$/.test(v)) v = Number(v.replace(',', '.')); else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) v = new Date(v + 'T00:00:00'); }
            h.datos[ri][c - 1 + j] = v; } }
          return this;
        },
        setNumberFormat(fmt) { for (let i = 0; i < nf; i++) for (let j = 0; j < nc; j++) { const k = (f + i) + ',' + (c + j); if (fmt === '@') h.texto.add(k); else h.texto.delete(k); } return this; },
        setFontWeight() { return this; }
      };
    }
  };
  function Libro(nombre) { this.id = nid('ss'); this.nombre = nombre; this.hojas = [new Hoja('Hoja 1')]; this.zona = 'Etc/GMT'; }
  Libro.prototype = {
    getId() { return this.id; }, getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; },
    getSheetByName(n) { E.llamadasPlanilla++; return this.hojas.filter(h => h.nombre === n)[0] || null; },
    insertSheet(n) { if (this.getSheetByName(n)) throw new Error('Ya existe la hoja ' + n); const h = new Hoja(n); this.hojas.push(h); return h; },
    getSheets() { return this.hojas.slice(); }, deleteSheet(h) { this.hojas = this.hojas.filter(x => x !== h); },
    setSpreadsheetTimeZone(z) { this.zona = z; }, getSpreadsheetTimeZone() { return this.zona; }
  };
  const SpreadsheetApp = {
    create(n) { const l = new Libro(n); E.libros.set(l.id, l); E.archivos.set(l.id, { id: l.id, nombre: n, libro: true }); return l; },
    openById(id) { E.llamadasPlanilla++; const l = E.libros.get(id); if (!l) throw new Error('No existe la planilla ' + id); return l; },
    flush() {}
  };

  /* ----- Drive ----- */
  const iter = arr => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  function Carpeta(nombre, padre) { this.id = nid('fo'); this.nombre = nombre; this.padre = padre || null; this.hijas = []; this.archivos = []; E.carpetas.set(this.id, this); }
  Carpeta.prototype = {
    getId() { return this.id; }, getName() { return this.nombre; },
    getFoldersByName(n) { return iter(this.hijas.filter(c => c.nombre === n)); }, getFolders() { return iter(this.hijas.slice()); },
    createFolder(n) { const c = new Carpeta(n, this); this.hijas.push(c); return c; },
    getFiles() { return iter(this.archivos.filter(a => !a.papelera)); },
    createFile(blob) { const a = new Archivo(blob.getName(), blob.getBytes(), this); this.archivos.push(a); return a; }
  };
  function Archivo(nombre, bytes, carpeta) { this.id = nid('fi'); this.nombre = nombre; this.bytes = bytes; this.carpeta = carpeta; this.desc = ''; this.papelera = false; E.archivos.set(this.id, this); }
  Archivo.prototype = { getId() { return this.id; }, getName() { return this.nombre; }, setDescription(d) { this.desc = d; return this; }, getDescription() { return this.desc; }, isTrashed() { return this.papelera; }, setTrashed(v) { this.papelera = !!v; return this; }, getBlob() { const b = this.bytes; return { getBytes: () => b }; }, moveTo(c) { this.carpeta = c; return this; } };
  const raiz = new Carpeta('Mi unidad');
  const DriveApp = {
    getFolderById(id) { const c = E.carpetas.get(id); if (!c) throw new Error('No existe la carpeta'); return c; },
    getFoldersByName(n) { return raiz.getFoldersByName(n); }, createFolder(n) { return raiz.createFolder(n); },
    getFileById(id) { const a = E.archivos.get(id); if (!a) throw new Error('No existe el archivo'); if (a.libro) return { moveTo() {}, getId: () => id }; return a; }
  };

  /* ----- Utilities ----- */
  const firmados = buf => Array.from(buf).map(b => (b > 127 ? b - 256 : b));
  function formatDate(d, zona, fmt) {
    const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d).forEach(x => p[x.type] = x.value);
    if (p.hour === '24') p.hour = '00';
    const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second); const dif = Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 60000);
    const zz = (dif < 0 ? '-' : '+') + String(Math.floor(Math.abs(dif) / 60)).padStart(2, '0') + ':' + String(Math.abs(dif) % 60).padStart(2, '0');
    return fmt.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss|XXX/g, (m, lit) => lit !== undefined ? lit : ({ yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second, XXX: zz })[m]);
  }
  const Utilities = {
    getUuid: () => crypto.randomUUID(), sleep() {}, formatDate,
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, s) => firmados(crypto.createHash('sha256').update(String(s), 'utf8').digest()),
    computeHmacSha256Signature: (valor, clave) => firmados(crypto.createHmac('sha256', String(clave)).update(String(valor), 'utf8').digest()),
    base64Decode: s => firmados(Buffer.from(String(s), 'base64')), base64Encode: bytes => Buffer.from(bytes.map(b => b & 255)).toString('base64'),
    newBlob: (bytes, tipo, nombre) => ({ getBytes: () => bytes, getName: () => nombre, getContentType: () => tipo })
  };

  /* ----- propiedades, caché, candado, disparadores, red ----- */
  const PropertiesService = { getScriptProperties: () => ({ getProperty: k => (k in E.props ? E.props[k] : null), setProperty(k, v) { E.props[k] = String(v); return this; }, getProperties: () => Object.assign({}, E.props), deleteProperty(k) { delete E.props[k]; return this; } }) };
  const CacheService = { getScriptCache: () => ({ get(k) { const x = E.cache.get(k); if (!x) return null; if (x.vence < reloj.ahora()) { E.cache.delete(k); return null; } return x.v; }, put(k, v, seg) { if (String(v).length > 100000) throw new Error('valor demasiado grande para el caché'); E.cache.set(k, { v: String(v), vence: reloj.ahora() + (seg || 600) * 1000 }); }, remove(k) { E.cache.delete(k); } }) };
  const LockService = { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) };
  const ScriptApp = { getProjectTriggers: () => E.disparadores.map(f => ({ getHandlerFunction: () => f })), newTrigger(f) { const b = { timeBased: () => b, everyMinutes: () => b, everyDays: () => b, everyHours: () => b, atHour: () => b, create() { E.disparadores.push(f); } }; return b; } };
  const ContentService = { MimeType: { JSON: 'json' }, createTextOutput(s) { return { contenido: s, setMimeType() { return this; }, getContent() { return this.contenido; } }; } };
  const UrlFetchApp = { fetch(url, o) { const reg = { url, opciones: o, cuerpo: o && o.payload ? JSON.parse(o.payload) : null }; E.fetches.push(reg); const r = (E.fetch && E.fetch(url, o, reg)) || { code: 200, body: '{}' }; if (r.lanzar) throw new Error(r.lanzar); return { getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) }; } };

  function contexto() {
    class Fecha extends Date { constructor(...a) { if (a.length === 0) super(reloj.ahora()); else super(...a); } static now() { return reloj.ahora(); } }
    const consola = { log: (...a) => E.logs.push(a.join(' ')), error: (...a) => E.logs.push('ERROR ' + a.join(' ')), warn: (...a) => E.logs.push(a.join(' ')) };
    const ctx = vm.createContext({ SpreadsheetApp, DriveApp, Utilities, PropertiesService, CacheService, LockService, ScriptApp, ContentService, UrlFetchApp, console: consola, Logger: { log: consola.log }, Date: Fecha });
    vm.runInContext(fuente, ctx, { filename: 'porteria.gs' });
    return ctx;
  }
  E.post = body => { const ctx = contexto(); ctx.__b = JSON.stringify(body); const out = vm.runInContext('doPost({ postData: { contents: __b } }).getContent()', ctx); return JSON.parse(out); };
  E.postCrudo = texto => { const ctx = contexto(); ctx.__b = texto; return vm.runInContext('doPost({ postData: { contents: __b } }).getContent()', ctx); };
  E.ejecutar = fn => { const ctx = contexto(); return vm.runInContext(fn + '()', ctx); };
  E.evaluar = codigo => { const ctx = contexto(); return vm.runInContext(codigo, ctx); };
  E.avanzar = ms => { reloj.desfase += ms; };
  E.libro = () => E.libros.get(E.props.SHEET_ID);
  E.tabla = nombre => { const h = E.libro().getSheetByName(nombre); if (!h) return []; const cab = h.datos[0] || []; return h.datos.slice(1).filter(r => (r || []).some(v => !esVacio(v))).map(r => { const o = {}; cab.forEach((k, j) => o[k] = esVacio(r[j]) ? '' : r[j]); return o; }); };
  return E;
}
module.exports = { crear };
