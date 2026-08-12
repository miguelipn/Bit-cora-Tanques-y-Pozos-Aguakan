# Bitácora de Anomalías — Guía de despliegue rápido

## 1. Backend (Google Apps Script + Sheets + Drive)
1. Crea un Google Sheet nuevo. Copia su ID (lo que va entre `/d/` y `/edit` en la URL).
2. Abre **Extensiones > Apps Script** y pega el contenido de `Code.gs`.
3. En `Code.gs`, reemplaza:
   - `SHEET_ID` con el ID de tu Sheet.
   - `CORREOS_NOTIFICACION` con la lista de TODOS los correos que deben recibir cada reporte (sin importar el área). Agrega o quita los que necesites.
   - `REMITENTE_ALIAS` con el correo desde el que quieres que se envíen los reportes. **Importante:** debe ser un alias verificado ("Enviar correo como") dentro de la cuenta de Gmail que ejecuta el script — configúralo en Gmail > Configuración > Cuentas > "Enviar correo como". Si prefieres enviar desde la cuenta que ejecuta el script, pon ahí esa misma cuenta y no necesitas configurar ningún alias adicional.
4. En el editor de Apps Script, ejecuta la función **`setupSheets`** una sola vez (te pedirá autorización). Esto crea las pestañas `Anomalias`, `Catalogo`, `Tanques`, `Areas` y **`Usuarios`** con datos de ejemplo.
5. Ve a la pestaña **Usuarios** y registra a cada supervisor y jefe: Nombre, PIN de 4 dígitos, Rol (`Supervisor` o `Jefe`), Activo (`TRUE`/`FALSE`). Recomendado: clic derecho en la pestaña "Usuarios" > Proteger hoja, para que solo tú puedas editar PINs.
6. Ve a la pestaña **Tanques** del Sheet y reemplaza los 2 ejemplos por tus 30+ tanques reales (o regístralos desde el Panel de Administración).
7. Revisa la pestaña **Catalogo** — ya trae un catálogo inicial de tipos de anomalía por categoría. Agrega o edita filas libremente; el frontend las lee automáticamente.
8. **Implementar > Nueva implementación > Tipo: Aplicación web**
   - Ejecutar como: **Yo**
   - Acceso: **Cualquier usuario** (para que los supervisores puedan usarla sin iniciar sesión de Google) o **Cualquier usuario con cuenta de Google** si prefieres restringirlo.
9. Copia la **URL de la Web App** que te entrega.

## 2. Frontend (GitHub Pages)
1. En `app.js` **y en `admin.js`**, reemplaza `CONFIG.API_URL` con la URL de la Web App del paso anterior (es la misma URL en ambos archivos).
2. Sube los archivos (`index.html`, `app.js`, `admin.html`, `admin.js`, `manifest.json`, `sw.js`) a tu repositorio de GitHub Pages, igual que tus otras apps.
3. (Opcional) Agrega tus propios íconos `icon-192.png` y `icon-512.png` para que se vea con tu logo al instalarla — si no los agregas, la app funciona igual, solo sin ícono personalizado al instalar.
4. Abre la URL de GitHub Pages desde el celular del supervisor y usa "Agregar a pantalla de inicio" para instalarla como PWA.

## 3. Panel de Administración de Tanques (`admin.html`)
Abre `admin.html` desde el navegador (o instálalo aparte como PWA) para:
- Ver todos los tanques registrados en tarjetas, con su foto y datos clave.
- Registrar un tanque nuevo o editar uno existente: clave, nombre, **foto única del tanque**, diámetro de línea de llegada y salida, cantidad de equipos de bombeo, horario de operación, capacidad en m³, material de construcción, año de construcción y notas.
- Todo se guarda en la pestaña **Tanques** del Sheet — la misma que usa la app principal para el dropdown de selección de tanque.
- La foto se sube automáticamente a la carpeta de Drive `Bitacora_Anomalias_Fotos_Tanques`.

## 4. Inspección completa de tanque o pozo (checklist de condición + Operación)
Esta es la tercera pestaña de la app, junto a "Reportar" y "Bitácora":
1. El supervisor (o el jefe) selecciona la instalación — **tanque o pozo**, registrados desde el Panel de Administración con su Tipo — y va calificando cada uno de los conceptos oficiales (Instalación, Mantenimiento Electromecánico, Instrumentación, Seguridad Industrial, Redes y Líneas) como **Buena / Regular / Mala**, con observación y foto opcional por concepto.
   - Si eliges un **pozo**, los conceptos exclusivos de tanque (ej. "Tanque de almacenamiento", "Nivel de diésel") no aparecen — el checklist se adapta automáticamente.
2. Al final hay una sección **"Operación"** con datos libres (no se califican, solo se registran): cantidad total de equipos, equipos operando en alta y su horario, equipos operando en baja y su horario, y — **solo para tanques** — nivel de diésel de la planta de emergencia (%).
3. Al enviar, firma como en el flujo de anomalías. Queda "Pendiente Vo.Bo." — todavía sin correo.
4. Cada concepto marcado Regular o Mala genera automáticamente una anomalía ligada (misma lógica de área responsable); los datos de Operación son solo informativos y no generan anomalías.
5. El jefe revisa en Bitácora > sub-pestaña "Inspecciones", firma el Vo.Bo., y **ahí se abren todas las anomalías ligadas de golpe y se manda un solo correo consolidado** con todos los hallazgos a `CORREOS_NOTIFICACION`.
6. El botón **"Generar PDF"** (no automático, tú decides cuándo) arma el reporte con el mismo diseño que ya viste, lo guarda en Drive y te da el link — se puede volver a abrir después sin regenerarlo ("Ver PDF").

En el **Panel de Administración** (`admin.html`), cada registro ahora tiene un **Tipo** (Tanque de agua potable / Pozo de zona de captación), con filtro arriba para ver solo tanques, solo pozos, o todos.

## 5. Cómo funciona el flujo (reporte rápido de una anomalía)
0. Al abrir la app, cada persona **inicia sesión con su nombre + PIN de 4 dígitos** (pantalla de login). Según su rol:
   - **Supervisor**: solo ve la pestaña "Reportar" (captura). No ve la Bitácora ni puede firmar Vo.Bo.
   - **Jefe**: ve "Reportar" y "Bitácora", y es el único que puede firmar el Vo.Bo. de los reportes pendientes.
   - El campo "Supervisor" del formulario se llena solo con el nombre de la sesión — ya no se escribe a mano.
1. El supervisor abre la app en el tanque, llena el formulario (tanque, categoría, tipo de anomalía, severidad, descripción, foto, GPS automático).
2. Al elegir el **tipo de anomalía**, el sistema sugiere automáticamente el **área responsable** según el catálogo — el supervisor puede confirmarla o cambiarla ahí mismo.
3. Al tocar "Registrar anomalía", la app pide la **firma del supervisor** (directo en pantalla, con el dedo). El reporte queda guardado con estatus **"Pendiente Vo.Bo."** — todavía NO se envía ningún correo.
4. En la pestaña **Bitácora**, con el filtro "Pend. Vo.Bo.", el jefe revisa el reporte y toca **"Firmar Vo.Bo. (Jefe)"**, firma en pantalla, y en ese momento el estatus pasa a **Abierto** y se envía automáticamente el correo a **todos los destinatarios de `CORREOS_NOTIFICACION`** (sin importar el área).
5. De ahí en adelante, cualquiera puede mover el reporte de **Abierto → En atención → Cerrado** desde la Bitácora.
6. Las firmas (supervisor y jefe) quedan guardadas como imagen en Drive y referenciadas en las columnas `Firma_Supervisor_URL` y `Firma_Jefe_URL` del Sheet.

## 6. Próximos pasos sugeridos (cuando quieras iterar)
- Cambiar la notificación de correo por WhatsApp/Telegram (ya dejé el gancho `notificarTodos()` listo en `Code.gs`, igual que en tu PWA de cloro).
- Agregar exportación a PDF por anomalía o por rango de fechas (como en tu app de inspección de tanques), incluyendo las firmas capturadas.
- Si en algún momento quieres volver a notificar solo al área responsable (además de a todos), es fácil agregar esa lógica adicional en `notificarTodos()`.
- Dashboard con gráficas (Chart.js) de anomalías por tanque/área/severidad — útil para tu reporte mensual.
