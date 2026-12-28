# Portería · portones Arroyito y Azotey

App de campo para los porteros de guardia de los dos portones que comparten las estancias **Ypoti**, **Itavera** y **Guayevi**. El camino entre los portones es público: quien pasa puede ir a una de las tres estancias o solo estar de paso. El app registra cada entrada y cada salida, mantiene una base viva de quién está adentro y avisa cuando algo no cierra.

Sigue la misma receta de los otros apps de campo (Registro de manejo, Orden de compra, Maquinaria): un PWA que funciona sin señal y un servidor en Google Apps Script con su propia planilla y su propia carpeta de Drive.

- **Versión**: app 1.4.0 · servidor 1.3.0 (Apps Script) · servidor 2.0.0 (Supabase, dentro del Ypoti Campo)

## Novedades 1.23.0: credencial con QR para los funcionarios

- **Autocadastro** (`registro/`): el funcionario abre el enlace que le manda la administración, elige su estancia y carga cédula, selfie, vehículo y chapa (si tiene). La IA avisa en el momento si una foto no sirve y llena el nombre y la cédula. Al terminar sale la credencial: fondo del color de la estancia, su marca, QR grande, nombre, cara y fecha.
- **El QR recién vale cuando lo autorizan**: el administrador, o el visualizador de esa estancia, en la pestaña nueva «Periódicos». Hasta entonces el portero ve un aviso amarillo y puede registrar la entrada de siempre con los datos ya cargados.
- **Portón**: «Leer el QR del funcionario» abre un lector que queda leyendo uno tras otro, también sin señal. Muestra la foto y registra la entrada o la salida como con un periódico. Sin el QR a mano se busca por el nombre. Auto y camioneta siguen pidiendo la foto del baúl.
- **Periódicos**: autorizar, no autorizar, dar de baja, reactivar, corregir, volver a sacar la misma credencial y cambiar el QR (el anterior deja de valer).
- **Servidor 1.23.0**: hoja `personas`, parámetro `registro_abierto`, propiedad `REGISTRO_CLAVE`. Después de pegar el código hay que correr `instalar` una vez. El código del QR no se guarda en claro: la planilla solo tiene su huella.
- Pruebas: `node pruebas/credencial.test.js` (servidor) y `node pruebas/credencial_app.test.js` (de punta a punta, leyendo el QR con la cámara simulada).
- `lector-qr.js` es jsQR 1.4.0 (Apache-2.0); el QR se dibuja con qrcode-generator 1.4.4 (MIT).

## Servidor 1.22.1 (27/12/2026)

- La comparación de fotos de la revisión de cada hora corre siempre fuera del candado: el portón no espera a la IA. Solo cada corrección entra al candado, uno o dos segundos.

## Novedades 1.22.0 · Sale sin chapa: la foto primero y la IA ayuda a encontrarlo (27/12/2026)

- Al tocar **SALE** sin chapa se abre la cámara. Mientras el portero mira la grilla, la IA compara la foto con las de los que figuran adentro (sin chapa, y las motos con chapa) y muestra hasta tres parecidas; después las confirma con las fotos grandes («Muy parecida» / «Podría ser»). Tocar una abre su salida con las dos fotos juntas. Nunca hace esperar: se puede elegir de la grilla o registrar la salida igual, y la foto queda con la salida.
- Compara la **moto** y, si pasaron menos de 18 horas, también la ropa, la gorra y la mochila, que deciden entre motos iguales. No compara caras: eso lo mira el portero.
- **Revisión por las fotos** (parámetro `revision_fotos`, apagado de fábrica; se enciende en Más › Tiempos límite, alta seguridad y avisos): cada hora une las salidas sueltas sin chapa con su entrada y cierra las motos sin chapa que volvieron a entrar. Solo corrige con parecido alto y una sola candidata. Los casos de confianza media de la revisión de siempre se deciden con las fotos.
- Servidor 1.22.0: acción `buscar_sin_chapa` (paso 1 y 2). Modelo: `claude-sonnet-5-6` en los dos pasos (propiedades `ANTHROPIC_MODEL_ELEGIR` y `ANTHROPIC_MODEL_COMPARAR`). Medido el 27/12 con 10 salidas reales entre 41 entradas: la correcta salió entre las tres en 9 y primera en 8, en unos 10 s; con `claude-haiku-5-5`, 6 y 5.
- Funciones del editor: `unirParesRevisados` (15 pares comparados foto por foto el 27/12; se corre una vez), `probarBusquedaSinChapa` (mide aciertos con salidas reales, no escribe) y `verRevisionFotos` (muestra qué corregiría, no escribe).
- Corregido: las llaves «Revisar cada hora» y «Corregir sola cuando está segura» no se podían apagar; el doble toque en un periódico podía registrar dos pasos.

## Novedades 1.21.0 · Baja de varios sin salida (27/12/2026)

- El administrador tiene en «Adentro» el botón **Dar de baja varios sin salida**: elige por días desde la entrada («hace más de» o «en los últimos» X días), opcionalmente solo los sin chapa, desmarca los que sigan adentro, escribe el motivo y los cierra juntos. Quedan en el historial como «Cerrado por administración»; los periódicos no aparecen.
- «Sale sin chapa»: en lugar de la lista con fotos chicas, una grilla de fotos grandes con los que entraron en las últimas 24 h; los más viejos quedan plegados. Se puede buscar por nombre o por el color de la moto.
- Servidor 1.21.0: acción `cerrar_lote` (solo administrador, hasta 25 por tanda). Con un servidor anterior el app cierra de a uno.
- Una baja de administración ya no anota minutos de estadía: la hora real de salida no se sabe.

## Novedades 1.20.0 · Servidor en Supabase (18/12/2026)

- El app manda cada pedido a la función `porteria-puente` del Supabase (`https://qrzziubrtdvlblukdtff.supabase.co/functions/v1/porteria-puente`), que hoy lo reenvía al mismo Apps Script (1.19) y anota cada pedido (acción, portero, tiempo, error). `config.json` apunta allí, y los teléfonos lo toman solos.
- Respaldo: si el Supabase no atiende (sin conexión o HTTP distinto de 200), el pedido va al Apps Script de antes (el pedido no había salido: no hay movimientos repetidos).
- Dentro del Ypoti Campo, pasar del Apps Script al puente no borra lo guardado en el teléfono: es la misma base.

## Novedades 1.4.0 · Dentro del Ypoti Campo (27/11/2026)
- Abierto dentro del app **Ypoti Campo**, el app web recibe del app nativo (`window.YPOTI_CAMPO`) la dirección del servidor nuevo en **Supabase** y un código de acceso propio de ese teléfono: no pide el código y no lee `config.json`.
- Cada registro (entrada, salida, periódico) y cada cambio de administración se confirma con **Face ID o huella** (o la contraseña del Ypoti Campo) por `window.YpotiCampo.confirmar`. Sin confirmar, no se registra nada.
- Si el código deja de valer, el app web le pide uno nuevo al Ypoti Campo en lugar de mostrar el ingreso.
- Los avisos de WhatsApp pasan a ser notificaciones del Ypoti Campo.
- **Fuera del Ypoti Campo todo sigue igual**: mismo servidor (Apps Script), misma planilla y mismo ingreso con código.
- `servidor/supabase-porteria.ts`: copia generada del servidor nuevo (la fuente está en el repositorio del Ypoti Campo). No contiene claves.
- **App**: `index.html`, `sw.js`, `manifest.webmanifest`, `config.json`, iconos (se arman con `python3 build.py` desde `fuente/`)
- **Servidor**: `servidor/porteria.gs` (un solo archivo; no contiene claves, chapas ni teléfonos)
- **Pruebas**: `pruebas/` (el servidor real corre sobre un emulador de Apps Script; el app se prueba en Chrome)

## Quién usa el app

Cada persona entra con un **código de acceso personal** (12 caracteres, tipo `XXXX-XXXX-XXXX`) que sirve de usuario y contraseña. El administrador lo genera en el app, se muestra una sola vez y el servidor guarda solo su firma (HMAC), nunca el código. También se puede entregar como enlace: al abrirlo, el app entra solo.

| Papel | Qué puede hacer |
|---|---|
| **Portero** | Es el único que registra entradas y salidas. Ve la base viva y el historial. |
| **Visualizador** | Ve todo (base viva, historial, fotos) y no registra nada. Es el papel de los directores. |
| **Administrador** | Ve todo; carga usuarios, periódicos y chapas en observación, y parámetros; puede anular un registro o cerrarlo sin salida. No registra entradas ni salidas. |

## Qué hace el portero

La pantalla del portón empieza por un solo campo: **primero, la chapa**. Debajo hay una llave **ENTRA / SALE**: el app marca lo que sugiere según lo que tiene registrado (SALE si ese vehículo figura adentro, ENTRA si no) y el portero puede cambiarlo. Si elige lo contrario de lo sugerido es porque algo no se registró, y el app lo avisa antes de continuar (ver *Fase de implementación*). Con la chapa y el sentido, el app decide solo.

1. **Es un periódico**: pantalla verde «PERIÓDICO · ABRIR EL PORTÓN», sin foto ni datos. Queda el registro del paso (entrada o salida, según el último paso; el portero puede corregir el sentido).
2. **Ese vehículo está adentro**: abre la **salida**. Muestra cuánto tiempo lleva adentro en días, horas, minutos y segundos (el reloj corre), la foto de la entrada, cuántas personas entraron, el conductor, la carga y el motivo. El portero cuenta cuántas salen; si no coincide, el app lo marca en rojo y pide verificar documentos y abrir el baúl.
3. **Ya vino antes** (vehículo conocido): abre el **reingreso**. Trae cargado todo lo de la última visita (conductor, número y foto de la cédula, tipo de vehículo, destino, motivo, personas y carga) y muestra la foto del vehículo de esa vez para comparar. El portero saca la foto de hoy y confirma con un toque. Si cambió algo, «Cambió algo» abre el formulario completo con esos datos para corregir; si maneja otra persona, pide la foto de su cédula.
4. **Chapa nueva**: abre la **entrada** completa.

### La foto

Todo el que no es periódico se fotografía en cada entrada, de frente, con las personas adentro. La cámara se abre dentro del app con un **dibujo de guía** para encuadrar: la silueta de un vehículo de frente, con el lugar de la chapa y de los ocupantes; un marco de documento para la cédula; un marco libre para bicicletas, peatones y máquinas. La IA lee la chapa en la foto y avisa si no es la que se escribió, propone el tipo de vehículo y cuenta las personas visibles. Una miniatura de esa foto acompaña la tarjeta del vehículo en el portón, en la base viva y en el historial. Si el teléfono no deja abrir la cámara dentro del app, se ofrece la cámara del propio teléfono (sin guía).

### Datos de la entrada completa

- **A dónde va**: Ypoti, Itavera, Guayevi o solo de paso.
- **Motivo** y detalle (a quién busca, qué viene a hacer).
- **Cédula del conductor**: foto del documento; la IA completa número, nombre y apellido, y avisa si figura vencido. El portero verifica. Se puede marcar «no presentó documento».
- **Otras personas**, **carga** (sí o no, qué lleva, foto opcional) y la **hora**, que se toma sola.

**Maquinaria agrícola** tiene su propio botón: puede tener chapa o no, y pide decir qué máquina es. Bicicletas, peatones y motos sin chapa entran por «Entra sin chapa». Todos los que no tienen chapa salen eligiéndolos de la lista de los que están adentro. Si alguien sale y no tenía entrada, se registra como **salida sin entrada**.

## Fase de implementación

Mientras se empieza a usar el app es normal que salga un vehículo que entró antes de que hubiera registro. El administrador tiene una llave en **Más › Límite de paso, avisos y fase de implementación** (el servidor nace con ella encendida):

- **Encendida**: la salida de una chapa que no figura adentro se registra igual, en verde, sin alerta ni aviso de WhatsApp; el app solo informa que no tenía entrada. Lo mismo para quien entra figurando adentro (faltó registrar su salida).
- **Apagada**: esos casos son una señal roja. La salida sin entrada exige la foto y la explicación, pide verificar documentos y revisar el baúl, queda con la alerta `salida_sin_entrada` y se avisa a los directores.

## Marcas de las estancias

En los botones de destino y en las tarjetas de la base viva y del historial va la marca de la estancia en lugar del nombre (Ypoti e Itavera con su marca; Guayevi con una «G» hasta tener la suya). Están en `fuente/estilos.css` (`.m-ypoti`, `.m-itavera`, `.m-guayevi`).

## Periódicos

Un periódico es una chapa que pasa con solo escribirla: directores, funcionarios, proveedores habituales, vecinos o la categoría que se escriba. Solo el administrador los carga (Más › Periódicos y chapas en observación), con:

- **Categoría** y **de quién es**.
- **Estancia** (opcional): si la tiene, el periódico aparece también al filtrar la base viva por esa estancia.
- **Plazo**: sin plazo, o hasta una fecha. Pasado ese día deja de pasar solo y vuelve a registrarse como cualquier vehículo, con foto y datos; el portero ve el aviso de que el plazo venció y el administrador lo renueva editándolo.

Los pasos de los periódicos quedan en el historial y en la base viva (filtro *Periódicos*), no cuentan como visitas y no generan avisos de WhatsApp.

## La inteligencia

- **Base viva** (pestaña *Adentro*): visitas y personas adentro ahora, con filtros por estancia, de paso, patrón, motivo y búsqueda por chapa, nombre o cédula. También quién salió en las últimas 24 horas.
- **De paso con demora**: quien dijo que iba de paso y no sale en **40 minutos** (parámetro) dispara una alerta en todos los teléfonos (cartel rojo, sonido, contador) y un WhatsApp a todos.
- **Vehículo conocido**: al escribir una chapa que ya vino, el app trae todo lo de la última visita y pide solo la foto de hoy y la confirmación. Con señal lo sabe por el servidor (vale para los dos portones); sin señal, por lo que registró ese teléfono.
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

Los pasos de los periódicos no generan avisos. La cola está en la hoja `whatsapp`: no se manda dos veces el mismo aviso, los errores pasajeros se reintentan y el resto queda anotado. Si la Meta falla, el registro del portón no se ve afectado.

## Instalación

### 1. Servidor (Google Apps Script)

1. En [script.google.com](https://script.google.com), con la cuenta que va a ser dueña de la planilla: **Nuevo proyecto**, nombre `Servidor portería`. Borrar el contenido de `Código.gs`, pegar `servidor/porteria.gs` entero y guardar.
2. ⚙ **Configuración del proyecto**: zona horaria `(GMT-03:00) Asunción`. En **Propiedades del script**, agregar:

| Propiedad | Valor |
|---|---|
| `CHAPAS_INICIALES` | Chapas periódicas para la instalación, separadas por coma (entran como Director, sin plazo). No van en el código porque el repositorio es público. |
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
| `chapas` | Periódicos (categoría, titular, estancia, plazo) y chapas en observación |
| `usuarios` | Personas, papel, teléfono, estancias de las que reciben avisos y la firma de su código |
| `parametros` | Límite de paso, avisos encendidos, retención de fotos de cédulas |
| `whatsapp` | Cada aviso: destinatario, modelo, estado y error si lo hubo |
| `log` | Quién hizo qué y cuándo |

Las fotos quedan en Drive, en `fotos/AAAA-MM/DD`, y solo se ven desde el app con sesión iniciada. El parámetro `retencion_ci_dias` permite que las fotos de cédulas se borren solas pasado un plazo (0 = no se borran).

## Pruebas

```
node pruebas/servidor.test.js   # el servidor real sobre el emulador: 22 grupos
node pruebas/app.test.js        # el app en Chrome contra ese servidor, con cámara simulada: 14 recorridos (necesita playwright)
node pruebas/local.js           # levanta el app en http://localhost:8765 con datos de prueba
```

Lo que las pruebas no pueden cubrir, porque depende de servicios reales: la aprobación de los modelos por la Meta, la entrega efectiva de los mensajes, la precisión de la IA con fotos reales de chapas y cédulas, y los permisos y límites de la cuenta de Google donde se instale el servidor.

## Versión 1.3 (noviembre de 2026)

- **Inicio del portero**: solo la chapa y el botón «Registrar vehículo sin chapa». Con la chapa, el app decide al instante con lo que tiene guardado en el teléfono (índice de vehículos que manda el servidor): periódico → pasa; figura adentro → salida; si no → entrada o reingreso. En la pantalla siguiente hay un botón para corregir («En realidad está ENTRANDO / SALIENDO»); el registro sigue y queda la alerta (salvo en fase de implementación).
- **Sin chapa**: primero «¿Entra o sale?», después qué es (a pie, bicicleta, moto, máquina agrícola, otro).
- **Periódicos**: salen igual que entran, con solo la chapa.
- **Modo restricto** (parámetro del administrador): foto de la cédula de todos los ocupantes, a la entrada y a la salida.
- **Tiempo límite por motivo** (parámetro `limites_motivo`, en minutos): al superarlo hay alerta y aviso; a la salida el protocolo es obligatorio (cédula de todos, foto del baúl o de la carga y foto del frente).
- **Lectura por IA**: el modelo por defecto razona antes de responder y ese razonamiento cuenta en `max_tokens`; con el tope anterior (300) la respuesta llegaba vacía. Ahora el tope es amplio, se pide formato JSON fijo y el app muestra el motivo cuando la IA no puede leer. `probarIA` (desde el editor) muestra el resultado o el error completo.
- **App**: cabecera fija con el botón de volver, escala fija (sin zoom), confirmaciones dentro del app (ya no usa los diálogos del navegador).
