#!/usr/bin/env python3
"""Arma el app (index.html, sw.js, manifest) a partir de fuente/. Uso: python3 build.py
La versión se cambia SOLO acá; config.json conserva la dirección del servidor que ya tenga."""
import json, pathlib
VERSION = '1.23.0'
R = pathlib.Path(__file__).parent; F = R / 'fuente'
css = (F / 'estilos.css').read_text(encoding='utf-8')
libs = (F / 'libs' / 'qrgen.min.js').read_text(encoding='utf-8') + '\n' + (F / 'credencial.js').read_text(encoding='utf-8') + '\n'  # QR y dibujo de la credencial: los usan el app y la página de autocadastro
js = libs + '\n'.join((F / n).read_text(encoding='utf-8') for n in ['app_1_base.js', 'app_2_porton.js', 'app_5_credenciales.js', 'app_3_vistas.js', 'app_4_admin.js'])
assert '</script' not in js.lower(), 'el JS no puede contener </script'
html = (F / 'plantilla.html').read_text(encoding='utf-8').replace('/*__CSS__*/', css).replace('/*__JS__*/', js).replace('__VERSION__', VERSION)
(R / 'index.html').write_text(html, encoding='utf-8')
reg = libs + (F / 'registro.js').read_text(encoding='utf-8'); assert '</script' not in reg.lower()
(R / 'registro').mkdir(exist_ok=True); (R / 'registro' / 'index.html').write_text((F / 'registro.html').read_text(encoding='utf-8').replace('/*__JS__*/', reg).replace('__VERSION__', VERSION), encoding='utf-8')
(R / 'sw.js').write_text((F / 'sw.js').read_text(encoding='utf-8').replace('__VERSION__', VERSION), encoding='utf-8')
cfgp = R / 'config.json'; cfg = json.loads(cfgp.read_text(encoding='utf-8')) if cfgp.exists() else {'endpoint': ''}
cfg['version'] = VERSION; cfgp.write_text(json.dumps(cfg, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
(R / 'manifest.webmanifest').write_text(json.dumps({
    'name': 'Portería · Arroyito y Azotey', 'short_name': 'Portería', 'description': 'Entradas y salidas de los portones de Ypoti, Itavera y Guayevi',
    'start_url': './index.html', 'scope': './', 'display': 'standalone', 'orientation': 'portrait', 'background_color': '#0C1710', 'theme_color': '#0C1710', 'lang': 'es',
    'icons': [{'src': 'icono-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'}, {'src': 'icono-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'}, {'src': 'icono-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]
}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
(R / '.nojekyll').write_text('')
print('index.html', len(html) // 1024, 'KB · versión', VERSION)
