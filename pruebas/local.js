// Servidor local para probar el app sin Google: sirve los archivos del app y atiende /exec con el servidor REAL
// (servidor/porteria.gs) corriendo sobre el emulador. Uso: node pruebas/local.js  → http://localhost:8765
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'); const { crear } = require('./emulador');
const RAIZ = path.join(__dirname, '..'); const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.css': 'text/css' };
function levantar(opc) {
  opc = opc || {}; const E = opc.emulador || crear({ props: Object.assign({ CHAPAS_INICIALES: 'ZZZZ 999', ADMIN_NOMBRE: 'Lucas' }, opc.props || {}) });
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/exec') { let b = ''; req.on('data', c => b += c); req.on('end', () => { let out; try { out = E.postCrudo(b); } catch (e) { out = JSON.stringify({ ok: false, interno: true, error: String(e.message) }); } if (opc.demora) return setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(out); }, opc.demora); res.writeHead(200, { 'content-type': 'application/json' }); res.end(out); }); return; }
    if (u.pathname === '/config.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ endpoint: 'http://localhost:' + srv.address().port + '/exec' })); return; }
    let p = u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname; const f = path.join(RAIZ, path.normalize(p)); if (f.indexOf(RAIZ) !== 0 || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise(ok => srv.listen(opc.puerto || 0, () => ok({ E, srv, url: 'http://localhost:' + srv.address().port + '/' })));
}
module.exports = { levantar };
if (require.main === module) levantar({ puerto: 8765 }).then(({ E, url }) => {
  E.ejecutar('instalar'); const admin = /: ([A-Z0-9-]{14}) ===/.exec(E.logs.join('\n'))[1];
  const nuevo = u => E.post({ accion: 'usuario_guardar', token: admin, usuario: u }).token;
  console.log('App: ' + url + '\nAdministrador: ' + admin + '\nPortero Arroyito: ' + nuevo({ nombre: 'Portero Arroyito', rol: 'portero', porton: 'Arroyito' }) + '\nPortero Azotey: ' + nuevo({ nombre: 'Portero Azotey', rol: 'portero', porton: 'Azotey' }) + '\nDirector (visualizador): ' + nuevo({ nombre: 'Director Ypoti', rol: 'visor', estancias: ['Ypoti'] }));
  setInterval(() => { try { E.ejecutar('tic'); } catch (e) {} }, 60000);
});
