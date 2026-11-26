# Portería · portones Arroyito y Azotey

App de campo para los porteros de guardia de los dos portones que comparten las estancias **Ypoti**, **Itavera** y **Guayevi**. El camino entre los portones es público: quien pasa puede ir a una de las tres estancias o solo estar de paso. El app registra cada entrada y cada salida, mantiene una base viva de quién está adentro y avisa cuando algo no cierra.

Sigue la misma receta de los otros apps de campo (Registro de manejo, Orden de compra, Maquinaria): un PWA que funciona sin señal y un servidor en Google Apps Script con su propia planilla y su propia carpeta de Drive.

- **Versión**: app 1.0.0 · servidor 1.0.0
- **App**: `index.html`, `sw.js`, `manifest.webmanifest`, `config.json`, iconos (se arman con `python3 build.py` desde `fuente/`)
- **Servidor**: `servidor/porteria.gs` (un solo archivo; no contiene claves, chapas ni teléfonos)
- **Pruebas**: `pruebas/` (el servidor real corre sobre un emulador de Apps Script; el app se prueba en Chrome)

## Quién usa el app

Cada persona entra con un **código de acceso personal** (12 caracteres, tipo `XXXX-XXXX-XXXX`) que sirve de usuario y contraseña. El administrador lo genera en el app, se muestra una sola vez y el servidor guarda solo su firma (HMAC), nunca el código. También se puede entregar como enlace: al abrirlo, el app entra solo.

| Papel | Qué puede hacer |
|---|---|
| **Portero** | Es el único que registra entradas y salidas. Ve la base viva y el historial. |
| **Visualizador** | Ve todo (base viva, historial, fotos) y no registra nada. Es el papel de los directores. |
| **Administrador** | Ve todo; carga usuarios, chapas de patrón y en observación, y parámetros; puede anular un registro o cerrarlo sin salida. No registra entradas ni salidas. |

## Qué hace el portero

La pantalla del portón empieza por un solo campo: la **chapa**. Al escribirla (o leerla con una foto), el app decide solo.

1. **Es una chapa de patrón**: pantalla verde «PATRÓN · ABRIR EL PORTÓN», sin preguntar nada. Queda el registro del paso (entrada o salida, según el último paso; el portero puede corregir el sentido).
2. **Ese vehículo está adentro**: abre la **salida**. Muestra cuánto tiempo lleva adentro en días, horas, minutos y segundos (el reloj corre), la foto de la entrada, cuántas personas entraron, el conductor, la carga y el motivo. El portero cuenta cuántas salen; si no coincide, el app lo marca en rojo y pide verificar documentos y abrir el baúl.
3. **No está adentro**: abre la **entrada**.

Datos de la entrada:

- **Foto del vehículo** (que se vean la chapa y las personas): la IA lee la chapa, propone el tipo de vehículo y cuenta las personas visibles. El portero verifica; si lo escrito no coincide con lo leído, el app avisa y no pisa lo que escribió el portero.
- **A dónde va**: Ypoti, Itavera, Guayevi o solo de paso.
- **Motivo** y detalle (a quién busca, qué viene a hacer).
- **Cédula del conductor**: foto del documento; la IA completa número, nombre y apellido, y avisa si figura vencido. El portero verifica. Se puede marcar «no presentó documento».
- **Otras personas**, **carga** (sí o no, qué lleva, foto opcional) y la **hora**, que se toma sola.

Bicicletas, peatones y motos sin chapa entran por «Entra sin chapa» y salen eligiéndolos de la lista de los que están adentro. Si alguien sale y no tenía entrada, se registra como **salida sin entrada**.

## La inteligencia

- **Base viva** (pestaña *Adentro*): visitas y personas adentro ahora, con filtros por estancia, de paso, patrón, motivo y búsqueda por chapa, nombre o cédula. También quién salió en las últimas 24 horas.
- **De paso con demora**: quien dijo que iba de paso y no sale en **40 minutos** (parámetro) dispara una alerta en todos los teléfonos (cartel rojo, sonido, contador) y un WhatsApp a todos.
- **Vehículo conocido**: al escribir una chapa que ya vino, el app muestra cuántas veces, cuándo fue la última, a dónde y quién manejaba, y permite reusar los datos del conductor.
- **Chapa en observación**: el administrador la carga con una nota; cuando aparece, el portero ve un aviso rojo y los directores reciben la novedad.
- **Lo que no cierra queda marcado**: personas que no coinciden, salida sin entrada, vehículo que vuelve a entrar sin haber registrado la salida, entrada sin documento, visita muy larga.
- **Historial** con filtros por fecha, destino, portón y tipo de alerta; ficha de cada chapa con todas sus visitas; descarga en CSV para el administrador.

## Sin señal

Lo que se registra sin señal queda guardado en el teléfono (con las fotos) y se envía solo cuando vuelve la conexión, aunque se haya cerrado el app. La hora que vale es la del momento del registro, corregida si el reloj del teléfono está mal. La lectura por IA y el historial necesitan conexión; el registro, no.

Un límite que conviene conocer: los dos portones se enteran uno del otro a través del servidor. Si el portón de entrada no tiene señal, el de salida todavía no ve esa entrada y la registrará como salida sin entrada hasta que el primero la envíe.

## Avisos por WhatsApp

Salen del servidor, por la API oficial de la Meta, con tres modelos fijos (categoría *Utilidad*, en español y en portugués). Cada uno lleva el botón «Ver el registro», que abre ese registro en el app con las fotos.

| Modelo | Cuándo | A quién |
|---|---|---|
| `porteria_ingreso` | Alguien ingresa con destino a una estancia | Directores de esa estancia (usuarios con esa estancia marcada) |
| `porteria_alerta_paso` | Un vehículo de paso supera el límite | Todos los usuarios con teléfono |
| `porteria_novedad` | Personas que no coinciden, salida sin entrada, chapa en observación (y cada salida, si se enciende) | Directores de la estancia; todos si era de paso |

Los pasos de patrón no generan avisos. La cola está en la hoja `whatsapp`: no se manda dos veces el mismo aviso, los errores pasajeros se reintentan y el resto queda anotado. Si la Meta falla, el registro del portón no se ve afectado.

## Instalación

### 1. Servidor (Google Apps Script)

1. En [script.google.com](https://script.google.com), con la cuenta que va a ser dueña de la planilla: **Nuevo proyecto**, nombre `Servidor portería`. Borrar el contenido de `Código.gs`, pegar `servidor/porteria.gs` entero y guardar.
2. ⚙ **Configuración del proyecto**: zona horaria `(GMT-03:00) Asunción`. En **Propiedades del script**, agregar:

| Propiedad | Valor |
|---|---|
| `CHAPAS_INICIALES` | Chapas de patrón para la instalación, separadas por coma. No van en el código porque el repositorio es público. |
| `ADMIN_NOMBRE` | Nombre del primer administrador |
| `ANTHROPIC_API_KEY` | Clave de la API de Claude (lectura de chapa y cédula). Sin ella el app funciona igual, sin lectura automática. |
| `WHATSAPP_TOKEN` | Token del usuario del sistema de WhatsApp |
| `WHATSAPP_PHONE_ID` | Identificador del número (phone_number_id) |
| `WHATSAPP_WABA_ID` | Identificador de la cuenta de WhatsApp Business (WABA) |
| `WHATSAPP_PRUEBA` | Su número, mientras se prueba: todos los avisos van solo ahí |

3. Elegir la función **`instalar`** › Ejecutar y aceptar los permisos. Crea la carpeta «Portería Arroyito-Azotey (base de datos)», la planilla, los dos disparadores y el primer administrador. En el registro de ejecución aparece **una sola vez** el **token del administrador**: guardarlo. (Si se pierde: función `nuevoTokenAdmin`.)
4. **Implementar › Nueva implementación › Aplicación web** · Ejecutar como: *Yo* · Quién tiene acceso: *Cualquier persona*. Copiar la URL que termina en `/exec`.

### 2. App

5. Poner esa URL en `config.json` (`"endpoint": "https://script.google.com/macros/s/…/exec"`) y subirlo al repositorio. Ningún teléfono necesita configurarla.
6. Abrir el app, entrar con el token del administrador y crear los usuarios en **Más › Usuarios**: los porteros (con su portón habitual) y los directores como visualizadores, con su teléfono y las estancias de las que reciben ingresos.

### 3. WhatsApp

7. `crearModelosWhatsApp` crea los seis modelos (tres, en dos idiomas). `estadoModelosWhatsApp` muestra el estado y, si hubo rechazo, el motivo; `corregirModelosRechazadosWhatsApp` los vuelve a presentar.
8. Con los modelos en APPROVED: `probarWhatsApp` (manda solo a `WHATSAPP_PRUEBA`). Después poner `WHATSAPP_ACTIVO` = `si` con la prueba todavía activa y registrar una entrada de prueba.
9. Borrar `WHATSAPP_PRUEBA` para encender los avisos a todos. `destinatariosWhatsApp` lista quién recibe cada aviso, sin enviar nada.

El botón «Ver el registro» apunta a `CONFIG.APP_URL` (o a la propiedad `APP_URL`). Si el app cambia de dirección hay que cambiar ese valor y volver a crear los modelos, porque la Meta fija la dirección del botón al aprobarlos.

### Actualizar

- **App**: cambiar `VERSION` en `build.py`, correr `python3 build.py` y subir. Los teléfonos se actualizan solos en un momento seguro (nunca en medio de un registro).
- **Servidor**: pegar el archivo nuevo, guardar, ejecutar `instalar` (agrega hojas y columnas nuevas sin tocar los datos) e **Implementar › Administrar implementaciones › lápiz › Nueva versión**.

## Datos

Planilla «Portería (base de datos)»:

| Hoja | Contenido |
|---|---|
| `movimientos_AAAA` | Historial: una fila por visita, con la entrada y la salida en la misma fila |
| `vivo` | Base viva: quién está adentro y quién salió en las últimas 24 h |
| `vehiculos` | Índice por chapa: visitas, última entrada, último conductor |
| `chapas` | Chapas de patrón y en observación |
| `usuarios` | Personas, papel, teléfono, estancias de las que reciben avisos y la firma de su código |
| `parametros` | Límite de paso, avisos encendidos, retención de fotos de cédulas |
| `whatsapp` | Cada aviso: destinatario, modelo, estado y error si lo hubo |
| `log` | Quién hizo qué y cuándo |

Las fotos quedan en Drive, en `fotos/AAAA-MM/DD`, y solo se ven desde el app con sesión iniciada. El parámetro `retencion_ci_dias` permite que las fotos de cédulas se borren solas pasado un plazo (0 = no se borran).

## Pruebas

```
node pruebas/servidor.test.js   # el servidor real sobre el emulador: 19 grupos
node pruebas/app.test.js        # el app en Chrome contra ese servidor: 11 recorridos (necesita playwright)
node pruebas/local.js           # levanta el app en http://localhost:8765 con datos de prueba
```

Lo que las pruebas no pueden cubrir, porque depende de servicios reales: la aprobación de los modelos por la Meta, la entrega efectiva de los mensajes, la precisión de la IA con fotos reales de chapas y cédulas, y los permisos y límites de la cuenta de Google donde se instale el servidor.
