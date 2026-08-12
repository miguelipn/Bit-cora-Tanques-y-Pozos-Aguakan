/**
 * BITÁCORA DE ANOMALÍAS — Aguakan
 * Backend Google Apps Script
 *
 * INSTRUCCIONES DE DESPLIEGUE:
 * 1. Crea un Google Sheet nuevo (o usa uno existente) y copia su ID.
 * 2. Pega este código en Extensiones > Apps Script del Sheet.
 * 3. Ajusta las constantes de configuración abajo (SHEET_ID, carpeta de Drive, correos por área).
 * 4. Ejecuta la función setupSheets() una vez manualmente para crear las pestañas y encabezados.
 * 5. Implementar > Nueva implementación > Aplicación web
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier usuario (o "Cualquier usuario con cuenta de Google" si prefieres restringir)
 * 6. Copia la URL de la Web App y pégala en CONFIG.API_URL dentro de app.js del frontend.
 */

// ============ CONFIGURACIÓN ============
const SHEET_ID = 'PEGA_AQUI_EL_ID_DE_TU_GOOGLE_SHEET';
const DRIVE_FOLDER_NAME = 'Bitacora_Anomalias_Fotos'; // se crea automático si no existe
const SHEET_ANOMALIAS = 'Anomalias';
const SHEET_CATALOGO = 'Catalogo';
const SHEET_TANQUES = 'Tanques';
const SHEET_AREAS = 'Areas';
const SHEET_USUARIOS = 'Usuarios';
const SHEET_INSPECCIONES = 'Inspecciones';

// Checklist oficial de inspección (5 secciones de condición + 1 de datos operativos).
// Aplica a Tanques y a Pozos de zona de captación ("casi el mismo sentido"): los items marcados
// soloTanque:true solo aparecen cuando la instalación es de tipo "Tanque".
const CHECKLIST_OFICIAL = [
  { seccion: 'INSTALACIÓN', tipo: 'condicion', items: [
    { concepto: 'Estructura (paredes, techo)', area: 'Mantenimiento Civil' },
    { concepto: 'Puertas y ventanas', area: 'Mantenimiento Civil' },
    { concepto: 'Instalación eléctrica', area: 'Mantenimiento Eléctrico' },
    { concepto: 'Iluminación', area: 'Mantenimiento Eléctrico' },
    { concepto: 'Limpieza general', area: 'Supervisión Operativa' },
    { concepto: 'Cerca perimetral', area: 'Seguridad Patrimonial' },
    { concepto: 'Bitácora de operación', area: 'Supervisión Operativa', sinCalificar: true },
    { concepto: 'Tanque de almacenamiento', area: 'Mantenimiento Civil', soloTanque: true },
  ]},
  { seccion: 'MANTENIMIENTO ELECTROMECÁNICO', tipo: 'condicion', items: [
    { concepto: 'Equipos de bombeo', area: 'Mantenimiento Mecánico' },
    { concepto: 'Válvulas', area: 'Mantenimiento Mecánico' },
    { concepto: 'Manómetros', area: 'Instrumentación y Control' },
    { concepto: 'Variadores', area: 'Mantenimiento Eléctrico' },
    { concepto: 'Múltiple de descarga', area: 'Mantenimiento Mecánico' },
  ]},
  { seccion: 'INSTRUMENTACIÓN', tipo: 'condicion', items: [
    { concepto: 'Pantallas HMI', area: 'Instrumentación y Control' },
    { concepto: 'Control de equipos (remoto)', area: 'Instrumentación y Control' },
    { concepto: 'Caudalímetros', area: 'Instrumentación y Control' },
  ]},
  { seccion: 'SEGURIDAD INDUSTRIAL', tipo: 'condicion', items: [
    { concepto: 'Señalamientos', area: 'Seguridad Patrimonial' },
    { concepto: 'Extintor', area: 'Seguridad Patrimonial' },
    { concepto: 'Botiquín de primeros auxilios', area: 'Seguridad Patrimonial' },
  ]},
  { seccion: 'REDES Y LÍNEAS', tipo: 'condicion', items: [
    { concepto: 'Válvula de llegada', area: 'Mant. Instalaciones, Redes y Líneas' },
  ]},
  { seccion: 'OPERACIÓN', tipo: 'datos', items: [
    { concepto: 'Cantidad total de equipos', campo: 'numero' },
    { concepto: 'Equipos operando en alta', campo: 'numero' },
    { concepto: 'Horario de operación en alta', campo: 'texto' },
    { concepto: 'Equipos operando en baja', campo: 'numero' },
    { concepto: 'Horario de operación en baja', campo: 'texto' },
    { concepto: 'Nivel de diésel — planta de emergencia (%)', campo: 'numero', soloTanque: true },
  ]},
];

// Lista de correos que reciben TODOS los reportes, sin importar el área asignada.
// Agrega o quita los que necesites, separados por coma dentro del arreglo.
const CORREOS_NOTIFICACION = [
  'civil@tuempresa.com',
  'mecanico@tuempresa.com',
  'electrico@tuempresa.com',
  'instrumentacion@tuempresa.com',
  'seguridad@tuempresa.com',
  'jefe.operacion@tuempresa.com'
];

// Correo desde el que se envían las notificaciones. IMPORTANTE: debe ser un alias verificado
// ("enviar correo como") dentro de la cuenta de Gmail que ejecuta este script.
// Configúralo en Gmail > Configuración > Cuentas > "Enviar correo como" > Agregar otra dirección.
// Si lo dejas igual a la cuenta que ejecuta el script, no necesitas configurar ningún alias.
const REMITENTE_ALIAS = 'notificaciones@tuempresa.com';
const REMITENTE_NOMBRE = 'Bitácora de Tanques — Aguakan';

// Referencia de área sugerida por tipo de anomalía (se sigue usando para mostrar
// "área responsable" en el reporte, aunque el correo ahora se envíe a todos)
const CORREOS_POR_AREA = {
  'Mantenimiento Civil': 'civil@tuempresa.com',
  'Mantenimiento Mecánico': 'mecanico@tuempresa.com',
  'Mantenimiento Eléctrico': 'electrico@tuempresa.com',
  'Instrumentación y Control': 'instrumentacion@tuempresa.com',
  'Control de Calidad': 'calidad@tuempresa.com',
  'Seguridad Patrimonial': 'seguridad@tuempresa.com'
};

// ============ SETUP INICIAL (ejecutar UNA vez desde el editor) ============
function setupSheets() {
  const ss = SpreadsheetApp.openById(SHEET_ID);

  // Hoja de Anomalías
  let sh = ss.getSheetByName(SHEET_ANOMALIAS);
  if (!sh) sh = ss.insertSheet(SHEET_ANOMALIAS);
  sh.clear();
  sh.appendRow([
    'ID', 'Fecha_Hora', 'Supervisor', 'Tanque', 'Categoria', 'Tipo_Anomalia',
    'Area_Sugerida', 'Area_Confirmada', 'Severidad', 'Descripcion',
    'Foto_URLs', 'Latitud', 'Longitud', 'Estatus', 'Fecha_Cierre', 'Notas_Cierre',
    'Firma_Supervisor_URL', 'Firma_Jefe_URL', 'Fecha_Firma_Jefe', 'Inspeccion_ID'
  ]);
  sh.setFrozenRows(1);

  // Catálogo tipo de anomalía -> área sugerida
  let cat = ss.getSheetByName(SHEET_CATALOGO);
  if (!cat) cat = ss.insertSheet(SHEET_CATALOGO);
  cat.clear();
  cat.appendRow(['Categoria', 'Tipo_Anomalia', 'Area_Sugerida']);
  const catalogoDefault = [
    ['Civil / Estructural', 'Grietas o fisuras en muros/losa', 'Mantenimiento Civil'],
    ['Civil / Estructural', 'Filtración o humedad', 'Mantenimiento Civil'],
    ['Civil / Estructural', 'Corrosión en estructura metálica', 'Mantenimiento Civil'],
    ['Civil / Estructural', 'Escalera o barandal dañado', 'Mantenimiento Civil'],
    ['Civil / Estructural', 'Pintura/recubrimiento deteriorado', 'Mantenimiento Civil'],
    ['Mecánico', 'Fuga en tubería o válvula', 'Mantenimiento Mecánico'],
    ['Mecánico', 'Válvula que no cierra/abre correctamente', 'Mantenimiento Mecánico'],
    ['Mecánico', 'Bomba con falla o ruido anormal', 'Mantenimiento Mecánico'],
    ['Mecánico', 'Macromedidor dañado o ilegible', 'Mantenimiento Mecánico'],
    ['Eléctrico', 'Falla en tablero de control', 'Mantenimiento Eléctrico'],
    ['Eléctrico', 'Corto circuito o cableado expuesto', 'Mantenimiento Eléctrico'],
    ['Eléctrico', 'Iluminación de caseta/predio dañada', 'Mantenimiento Eléctrico'],
    ['Eléctrico', 'Arrancador o variador con falla', 'Mantenimiento Eléctrico'],
    ['Instrumentación', 'Sensor de nivel descalibrado o sin lectura', 'Instrumentación y Control'],
    ['Instrumentación', 'Equipo de cloración con falla', 'Instrumentación y Control'],
    ['Instrumentación', 'Telemetría/comunicación sin señal', 'Instrumentación y Control'],
    ['Calidad del Agua', 'Cloro residual fuera de norma', 'Control de Calidad'],
    ['Calidad del Agua', 'Turbidez o color anómalo', 'Control de Calidad'],
    ['Calidad del Agua', 'Olor anómalo en el agua', 'Control de Calidad'],
    ['Seguridad / Perimetral', 'Malla ciclónica o cerco dañado', 'Seguridad Patrimonial'],
    ['Seguridad / Perimetral', 'Candado o acceso dañado / vulnerado', 'Seguridad Patrimonial'],
    ['Seguridad / Perimetral', 'Señalización faltante o dañada', 'Seguridad Patrimonial'],
    ['Seguridad / Perimetral', 'Maleza o predio en mal estado', 'Mantenimiento Civil'],
    ['Otro', 'Otra anomalía (especificar en descripción)', 'Supervisión Operativa']
  ];
  catalogoDefault.forEach(r => cat.appendRow(r));
  cat.setFrozenRows(1);

  // Hoja de Tanques/Pozos (registro maestro — se administra desde el Panel de Administración)
  let tk = ss.getSheetByName(SHEET_TANQUES);
  if (!tk) tk = ss.insertSheet(SHEET_TANQUES);
  tk.clear();
  tk.appendRow([
    'Clave', 'Nombre_Tanque', 'Tipo', 'Foto_URL', 'Latitud', 'Longitud',
    'Diametro_Entrada_in', 'Diametro_Salida_in', 'Cantidad_Equipos_Bombeo',
    'Horario_Operacion', 'Capacidad_m3', 'Material_Construccion', 'Anio_Construccion', 'Notas'
  ]);
  tk.appendRow(['T-01', 'Tanque 1 (edita este registro)', 'Tanque', '', '', '', '', '', '', '', '', '', '', '']);
  tk.appendRow(['T-14', 'Tanque 14 (Puerto Maya)', 'Tanque', '', '', '', '', '', '', '', '', '', '', '']);
  tk.appendRow(['P-01', 'Pozo 1 (edita este registro)', 'Pozo', '', '', '', '', '', '', '', '', '', '', '']);
  tk.setFrozenRows(1);

  // Hoja de Áreas responsables (para notificación y dropdown)
  let ar = ss.getSheetByName(SHEET_AREAS);
  if (!ar) ar = ss.insertSheet(SHEET_AREAS);
  ar.clear();
  ar.appendRow(['Area']);
  Object.keys(CORREOS_POR_AREA).forEach(a => ar.appendRow([a]));
  ar.appendRow(['Supervisión Operativa']);
  ar.setFrozenRows(1);

  // Hoja de Usuarios (login simple con nombre + PIN, y rol: Supervisor o Jefe)
  let us = ss.getSheetByName(SHEET_USUARIOS);
  if (!us) us = ss.insertSheet(SHEET_USUARIOS);
  us.clear();
  us.appendRow(['Nombre', 'PIN', 'Rol', 'Activo']);
  us.appendRow(['Arturo De Jesús Oxte May', '1234', 'Supervisor', true]);
  us.appendRow(['Miguel Ángel', '5678', 'Jefe', true]);
  us.setFrozenRows(1);
  // Protege esta hoja para que solo tú (dueño del Sheet) puedas editar PINs:
  // clic derecho en la pestaña "Usuarios" > Proteger hoja.

  // Hoja de Inspecciones (checklist completo por visita — 5 secciones del formato oficial)
  let ins = ss.getSheetByName(SHEET_INSPECCIONES);
  if (!ins) ins = ss.insertSheet(SHEET_INSPECCIONES);
  ins.clear();
  ins.appendRow([
    'ID', 'Fecha_Hora', 'Tanque', 'Tipo', 'Supervisor', 'Estatus',
    'Firma_Supervisor_URL', 'Firma_Jefe_URL', 'Fecha_Firma_Jefe', 'Nombre_Jefe',
    'Datos_JSON', 'PDF_URL'
  ]);
  ins.setFrozenRows(1);

  SpreadsheetApp.flush();
  Logger.log('Setup completo. Revisa las pestañas: ' + SHEET_ANOMALIAS + ', ' + SHEET_CATALOGO + ', ' + SHEET_TANQUES + ', ' + SHEET_AREAS + ', ' + SHEET_USUARIOS + ', ' + SHEET_INSPECCIONES);
}

// ============ ENDPOINTS ============
function doGet(e) {
  const action = e.parameter.action || 'list';
  try {
    if (action === 'catalogos') return jsonOut(getCatalogos());
    if (action === 'list') return jsonOut(getAnomalias(e.parameter));
    if (action === 'tanquesAdmin') return jsonOut(getTanquesAdmin());
    if (action === 'usuarios') return jsonOut(getUsuariosParaLogin());
    if (action === 'checklistOficial') return jsonOut({ checklist: CHECKLIST_OFICIAL });
    if (action === 'inspecciones') return jsonOut(getInspecciones(e.parameter));
    return jsonOut({ error: 'accion no reconocida' });
  } catch (err) {
    return jsonOut({ error: err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    if (action === 'crear') return jsonOut(crearAnomalia(body));
    if (action === 'actualizarEstatus') return jsonOut(actualizarEstatus(body));
    if (action === 'guardarTanque') return jsonOut(guardarTanque(body));
    if (action === 'firmarJefe') return jsonOut(firmarJefe(body));
    if (action === 'login') return jsonOut(login(body));
    if (action === 'crearInspeccion') return jsonOut(crearInspeccion(body));
    if (action === 'firmarJefeInspeccion') return jsonOut(firmarJefeInspeccion(body));
    if (action === 'generarPdfInspeccion') return jsonOut(generarPdfInspeccion(body));
    return jsonOut({ error: 'accion no reconocida' });
  } catch (err) {
    return jsonOut({ error: err.message });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ============ LÓGICA ============
function getCatalogos() {
  const ss = SpreadsheetApp.openById(SHEET_ID);

  const catSh = ss.getSheetByName(SHEET_CATALOGO);
  const catRows = catSh.getDataRange().getValues();
  catRows.shift();
  const catalogo = catRows.filter(r => r[0]).map(r => ({ categoria: r[0], tipo: r[1], areaSugerida: r[2] }));

  const tkSh = ss.getSheetByName(SHEET_TANQUES);
  const tkRows = tkSh.getDataRange().getValues();
  tkRows.shift();
  const tanques = tkRows.filter(r => r[0]).map(r => ({ clave: r[0], nombre: r[1], tipo: r[2] || 'Tanque' }));

  const arSh = ss.getSheetByName(SHEET_AREAS);
  const arRows = arSh.getDataRange().getValues();
  arRows.shift();
  const areas = arRows.filter(r => r[0]).map(r => r[0]);

  return { catalogo, tanques, areas };
}

function crearAnomalia(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_ANOMALIAS);

  const id = 'AN-' + new Date().getTime();
  const fecha = new Date();
  const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);

  // Subir fotos (base64) a Drive
  let fotoUrls = [];
  if (body.fotos && body.fotos.length) {
    body.fotos.forEach((f, i) => {
      try {
        const bytes = Utilities.base64Decode(f.data.split(',').pop());
        const blob = Utilities.newBlob(bytes, f.tipo || 'image/jpeg', id + '_' + i + '.jpg');
        const file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        fotoUrls.push(file.getUrl());
      } catch (err) {
        Logger.log('Error subiendo foto: ' + err.message);
      }
    });
  }

  // Firma del supervisor — obligatoria para registrar la anomalía
  let firmaSupervisorUrl = '';
  if (body.firmaSupervisor) {
    firmaSupervisorUrl = subirFirma(folder, body.firmaSupervisor, id + '_firma_supervisor');
  }

  sh.appendRow([
    id, fecha, body.supervisor || '', body.tanque || '', body.categoria || '',
    body.tipoAnomalia || '', body.areaSugerida || '', body.areaConfirmada || body.areaSugerida || '',
    body.severidad || '', body.descripcion || '', fotoUrls.join(', '),
    body.latitud || '', body.longitud || '', 'Pendiente Vo.Bo.', '', '',
    firmaSupervisorUrl, '', '', ''
  ]);

  // NOTA: el correo NO se envía aquí. Se envía hasta que el jefe firma su Vo.Bo. (ver firmarJefe).

  return { ok: true, id: id, fotoUrls: fotoUrls };
}

// Se llama cuando el jefe revisa y firma en la app. A partir de aquí se envía el reporte por correo a todos.
function firmarJefe(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_ANOMALIAS);
  const data = sh.getDataRange().getValues();
  const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);

  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === body.id) {
      let firmaJefeUrl = '';
      if (body.firmaJefe) {
        firmaJefeUrl = subirFirma(folder, body.firmaJefe, body.id + '_firma_jefe');
      }
      sh.getRange(i + 1, 18).setValue(firmaJefeUrl); // Firma_Jefe_URL
      sh.getRange(i + 1, 19).setValue(new Date());   // Fecha_Firma_Jefe
      sh.getRange(i + 1, 14).setValue('Abierto');    // Estatus pasa de "Pendiente Vo.Bo." a "Abierto"

      const row = data[i];
      notificarTodos({
        id: row[0], tanque: row[3], tipoAnomalia: row[5], severidad: row[8],
        descripcion: row[9], supervisor: row[2], areaConfirmada: row[7],
        firmaJefe: body.jefeNombre || ''
      });
      return { ok: true };
    }
  }
  return { ok: false, error: 'ID no encontrado' };
}

function subirFirma(folder, firmaBase64, nombreArchivo) {
  try {
    const bytes = Utilities.base64Decode(firmaBase64.split(',').pop());
    const blob = Utilities.newBlob(bytes, 'image/png', nombreArchivo + '.png');
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return file.getUrl();
  } catch (err) {
    Logger.log('Error subiendo firma: ' + err.message);
    return '';
  }
}

function actualizarEstatus(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_ANOMALIAS);
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === body.id) {
      sh.getRange(i + 1, 14).setValue(body.estatus); // Estatus
      if (body.estatus === 'Cerrado') {
        sh.getRange(i + 1, 15).setValue(new Date()); // Fecha_Cierre
        sh.getRange(i + 1, 16).setValue(body.notasCierre || ''); // Notas_Cierre
      }
      return { ok: true };
    }
  }
  return { ok: false, error: 'ID no encontrado' };
}

function getAnomalias(params) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_ANOMALIAS);
  const data = sh.getDataRange().getValues();
  const headers = data.shift();
  let rows = data.map(r => {
    const o = {};
    headers.forEach((h, i) => o[h] = r[i]);
    return o;
  });
  if (params && params.estatus && params.estatus !== 'Todos') {
    rows = rows.filter(r => r.Estatus === params.estatus);
  }
  rows.sort((a, b) => new Date(b.Fecha_Hora) - new Date(a.Fecha_Hora));
  return { anomalias: rows };
}

function notificarTodos(datos) {
  if (!CORREOS_NOTIFICACION || !CORREOS_NOTIFICACION.length) return;

  const asunto = '✅ Reporte con Vo.Bo. — ' + datos.tanque + ' (' + datos.severidad + ')';
  const cuerpo =
    'Se firmó el Vo.Bo. de la siguiente anomalía y queda notificada a todas las áreas:\n\n' +
    'ID: ' + datos.id + '\n' +
    'Tanque: ' + datos.tanque + '\n' +
    'Tipo: ' + datos.tipoAnomalia + '\n' +
    'Severidad: ' + datos.severidad + '\n' +
    'Descripción: ' + datos.descripcion + '\n' +
    'Área responsable: ' + (datos.areaConfirmada || '') + '\n' +
    'Reportó: ' + datos.supervisor + '\n' +
    'Vo.Bo. de: ' + (datos.firmaJefe || 'Jefe de Operación Hidráulica') + '\n\n' +
    'Consulta el detalle completo, fotos y firmas en el dashboard de la Bitácora de Tanques.';

  const destinatarios = CORREOS_NOTIFICACION.join(',');

  try {
    // GmailApp permite elegir el remitente (debe ser un alias verificado en "Enviar correo como").
    GmailApp.sendEmail(destinatarios, asunto, cuerpo, {
      from: REMITENTE_ALIAS,
      name: REMITENTE_NOMBRE
    });
  } catch (err) {
    Logger.log('No se pudo enviar con GmailApp/alias, se intenta con MailApp: ' + err.message);
    try {
      MailApp.sendEmail(destinatarios, asunto, cuerpo, { name: REMITENTE_NOMBRE });
    } catch (err2) {
      Logger.log('Error enviando correo: ' + err2.message);
    }
  }

  // GANCHO PARA WHATSAPP/TELEGRAM (igual que en tus otros proyectos):
  // enviarWhatsApp(numeroDelGrupo, cuerpo);
  // enviarTelegram(chatIdDelGrupo, cuerpo);
}

function getOrCreateFolder(name) {
  const folders = DriveApp.getFoldersByName(name);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(name);
}

// ============ PANEL DE ADMINISTRACIÓN — REGISTRO DE TANQUES ============
function getTanquesAdmin() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_TANQUES);
  const data = sh.getDataRange().getValues();
  const headers = data.shift();
  const tanques = data.filter(r => r[0]).map(r => {
    const o = {};
    headers.forEach((h, i) => o[h] = r[i]);
    return o;
  });
  return { tanques };
}

function guardarTanque(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_TANQUES);
  const data = sh.getDataRange().getValues();

  // Subir foto única del tanque (si se envió una nueva)
  let fotoUrl = body.fotoUrlExistente || '';
  if (body.foto && body.foto.data) {
    try {
      const folder = getOrCreateFolder(DRIVE_FOLDER_NAME + '_Tanques');
      const bytes = Utilities.base64Decode(body.foto.data.split(',').pop());
      const blob = Utilities.newBlob(bytes, body.foto.tipo || 'image/jpeg', body.clave + '.jpg');
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      fotoUrl = file.getUrl();
    } catch (err) {
      Logger.log('Error subiendo foto de tanque: ' + err.message);
    }
  }

  const fila = [
    body.clave, body.nombre, body.tipo || 'Tanque', fotoUrl, body.latitud || '', body.longitud || '',
    body.diametroEntrada || '', body.diametroSalida || '', body.cantidadEquipos || '',
    body.horarioOperacion || '', body.capacidadM3 || '', body.material || '',
    body.anioConstruccion || '', body.notas || ''
  ];

  // ¿Ya existe la clave? -> actualizar. Si no -> agregar nueva fila.
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === body.claveOriginal || (body.claveOriginal === undefined && data[i][0] === body.clave)) {
      sh.getRange(i + 1, 1, 1, fila.length).setValues([fila]);
      return { ok: true, fotoUrl: fotoUrl, modo: 'actualizado' };
    }
  }
  sh.appendRow(fila);
  return { ok: true, fotoUrl: fotoUrl, modo: 'creado' };
}

// ============ AUTENTICACIÓN (nombre + PIN, con rol Supervisor / Jefe) ============
function getUsuariosParaLogin() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_USUARIOS);
  const data = sh.getDataRange().getValues();
  data.shift();
  // Solo se exponen nombre y rol — nunca el PIN — para poblar el selector de la pantalla de login.
  const usuarios = data.filter(r => r[0] && r[3] !== false).map(r => ({ nombre: r[0], rol: r[2] }));
  return { usuarios };
}

function login(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_USUARIOS);
  const data = sh.getDataRange().getValues();
  data.shift();
  const nombre = (body.nombre || '').trim();
  const pin = (body.pin || '').trim();

  for (const r of data) {
    if (r[0] === nombre && String(r[1]) === pin && r[3] !== false) {
      return { ok: true, nombre: r[0], rol: r[2] };
    }
  }
  return { ok: false, error: 'Nombre o PIN incorrecto' };
}

// ============ INSPECCIÓN COMPLETA DE TANQUE (checklist de 5 secciones) ============
function crearInspeccion(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const shIns = ss.getSheetByName(SHEET_INSPECCIONES);
  const shAn = ss.getSheetByName(SHEET_ANOMALIAS);
  const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);

  const id = 'INS-' + new Date().getTime();
  const fecha = new Date();

  // Firma del supervisor — obligatoria
  let firmaSupervisorUrl = '';
  if (body.firmaSupervisor) {
    firmaSupervisorUrl = subirFirma(folder, body.firmaSupervisor, id + '_firma_supervisor');
  }

  // Subir foto de cada item que tenga una (opcional) y armar el detalle a guardar
  const itemsGuardados = [];
  const anomaliasDerivadas = [];
  (body.items || []).forEach((item, idx) => {
    let fotoUrl = '';
    if (item.foto && item.foto.data) {
      try {
        const bytes = Utilities.base64Decode(item.foto.data.split(',').pop());
        const blob = Utilities.newBlob(bytes, item.foto.tipo || 'image/jpeg', id + '_item' + idx + '.jpg');
        const file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        fotoUrl = file.getUrl();
      } catch (err) {
        Logger.log('Error subiendo foto de item: ' + err.message);
      }
    }
    itemsGuardados.push({
      seccion: item.seccion, concepto: item.concepto, tipoItem: item.tipoItem || 'condicion',
      condicion: item.condicion || '', valor: item.valor || '',
      observacion: item.observacion || '', area: item.area || '', fotoUrl: fotoUrl
    });
    // Solo los items de tipo "condicion" generan anomalías; los de "datos" (sección Operación) son informativos.
    if (item.tipoItem !== 'datos' && (item.condicion === 'Regular' || item.condicion === 'Mala')) {
      anomaliasDerivadas.push(item);
    }
  });

  shIns.appendRow([
    id, fecha, body.tanque || '', body.tipoInstalacion || 'Tanque', body.supervisor || '', 'Pendiente Vo.Bo.',
    firmaSupervisorUrl, '', '', '', JSON.stringify(itemsGuardados), ''
  ]);

  // Crear una anomalía ligada por cada concepto Regular/Mala — quedan también "Pendiente Vo.Bo."
  // y se abren todas juntas cuando el jefe firma el Vo.Bo. de la inspección completa.
  anomaliasDerivadas.forEach((item) => {
    const anId = 'AN-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    const severidad = item.condicion === 'Mala' ? 'Alta' : 'Media';
    shAn.appendRow([
      anId, fecha, body.supervisor || '', body.tanque || '', item.seccion, item.concepto,
      item.area || '', item.area || '', severidad, item.observacion || '', '', '', '',
      'Pendiente Vo.Bo.', '', '', firmaSupervisorUrl, '', '', id
    ]);
  });

  return { ok: true, id: id, anomaliasCreadas: anomaliasDerivadas.length };
}

// El jefe revisa y firma el Vo.Bo. de la inspección completa. Aquí se abren todas las
// anomalías ligadas y se envía UN solo correo consolidado con todos los hallazgos.
function firmarJefeInspeccion(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const shIns = ss.getSheetByName(SHEET_INSPECCIONES);
  const shAn = ss.getSheetByName(SHEET_ANOMALIAS);
  const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);
  const dataIns = shIns.getDataRange().getValues();

  for (let i = 1; i < dataIns.length; i++) {
    if (dataIns[i][0] === body.id) {
      let firmaJefeUrl = '';
      if (body.firmaJefe) {
        firmaJefeUrl = subirFirma(folder, body.firmaJefe, body.id + '_firma_jefe');
      }
      shIns.getRange(i + 1, 8).setValue(firmaJefeUrl);            // Firma_Jefe_URL
      shIns.getRange(i + 1, 9).setValue(new Date());              // Fecha_Firma_Jefe
      shIns.getRange(i + 1, 10).setValue(body.jefeNombre || '');  // Nombre_Jefe
      shIns.getRange(i + 1, 6).setValue('Revisada');              // Estatus

      // Abrir todas las anomalías ligadas a esta inspección
      const dataAn = shAn.getDataRange().getValues();
      const hallazgos = [];
      for (let j = 1; j < dataAn.length; j++) {
        if (dataAn[j][19] === body.id) { // columna Inspeccion_ID
          shAn.getRange(j + 1, 14).setValue('Abierto');
          hallazgos.push({
            concepto: dataAn[j][5], severidad: dataAn[j][8], area: dataAn[j][7], obs: dataAn[j][9]
          });
        }
      }

      notificarInspeccion({
        id: body.id, tanque: dataIns[i][2], supervisor: dataIns[i][4],
        jefeNombre: body.jefeNombre || '', hallazgos: hallazgos
      });
      return { ok: true, hallazgos: hallazgos.length };
    }
  }
  return { ok: false, error: 'ID no encontrado' };
}

function getInspecciones(params) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(SHEET_INSPECCIONES);
  const data = sh.getDataRange().getValues();
  const headers = data.shift();
  let rows = data.map(r => {
    const o = {};
    headers.forEach((h, i) => o[h] = r[i]);
    try { o.Items = JSON.parse(o.Datos_JSON || '[]'); } catch (e) { o.Items = []; }
    return o;
  });
  if (params && params.estatus && params.estatus !== 'Todos') {
    rows = rows.filter(r => r.Estatus === params.estatus);
  }
  rows.sort((a, b) => new Date(b.Fecha_Hora) - new Date(a.Fecha_Hora));
  return { inspecciones: rows };
}

function notificarInspeccion(datos) {
  if (!CORREOS_NOTIFICACION || !CORREOS_NOTIFICACION.length) return;

  const asunto = '✅ Inspección con Vo.Bo. — ' + datos.tanque + ' (' + datos.hallazgos.length + ' hallazgo(s))';
  let cuerpo =
    'Se firmó el Vo.Bo. de la inspección completa del tanque y queda notificada a todas las áreas:\n\n' +
    'Tanque: ' + datos.tanque + '\n' +
    'Inspeccionó: ' + datos.supervisor + '\n' +
    'Vo.Bo. de: ' + (datos.jefeNombre || 'Jefe de Operación Hidráulica') + '\n\n';

  if (datos.hallazgos.length) {
    cuerpo += 'Hallazgos (' + datos.hallazgos.length + '):\n';
    datos.hallazgos.forEach(h => {
      cuerpo += '- [' + h.severidad + '] ' + h.concepto + ' → ' + h.area + (h.obs ? ' (' + h.obs + ')' : '') + '\n';
    });
  } else {
    cuerpo += 'Sin hallazgos — todos los conceptos calificaron Buena.\n';
  }
  cuerpo += '\nConsulta el detalle completo, fotos y firmas en el dashboard de la Bitácora de Tanques.';

  const destinatarios = CORREOS_NOTIFICACION.join(',');
  try {
    GmailApp.sendEmail(destinatarios, asunto, cuerpo, { from: REMITENTE_ALIAS, name: REMITENTE_NOMBRE });
  } catch (err) {
    Logger.log('No se pudo enviar con GmailApp/alias, se intenta con MailApp: ' + err.message);
    try {
      MailApp.sendEmail(destinatarios, asunto, cuerpo, { name: REMITENTE_NOMBRE });
    } catch (err2) {
      Logger.log('Error enviando correo: ' + err2.message);
    }
  }
}

// Genera el PDF de la inspección BAJO DEMANDA (botón "Generar PDF" en la Bitácora, no automático).
function generarPdfInspeccion(body) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const shIns = ss.getSheetByName(SHEET_INSPECCIONES);
  const data = shIns.getDataRange().getValues();
  const headers = data.shift();

  let registro = null, rowIndex = -1;
  for (let i = 0; i < data.length; i++) {
    if (data[i][0] === body.id) { registro = data[i]; rowIndex = i; break; }
  }
  if (!registro) return { ok: false, error: 'Inspección no encontrada' };

  const o = {};
  headers.forEach((h, i) => o[h] = registro[i]);
  let items = [];
  try { items = JSON.parse(o.Datos_JSON || '[]'); } catch (e) {}

  const html = construirHtmlReporteInspeccion(o, items);
  const blob = Utilities.newBlob(html, 'text/html', 'reporte.html').getAs('application/pdf');
  blob.setName('Inspeccion_' + (o.Tanque || '').replace(/[^a-zA-Z0-9]/g, '_') + '_' + o.ID + '.pdf');

  const folder = getOrCreateFolder(DRIVE_FOLDER_NAME + '_Reportes');
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const pdfUrl = file.getUrl();

  shIns.getRange(rowIndex + 2, 12).setValue(pdfUrl); // PDF_URL
  return { ok: true, pdfUrl: pdfUrl };
}

function construirHtmlReporteInspeccion(o, items) {
  const fecha = o.Fecha_Hora ? new Date(o.Fecha_Hora).toLocaleString('es-MX') : '';
  const colorCond = { 'Buena': '#2e8b57', 'Regular': '#e8912d', 'Mala': '#c0392b' };
  let filasHtml = '';
  let seccionActual = '';
  items.forEach(it => {
    if (it.seccion !== seccionActual) {
      seccionActual = it.seccion;
      filasHtml += `<tr><td colspan="4" style="background:#1a7a8c;color:#fff;font-weight:bold;padding:6px 8px;">${seccionActual}</td></tr>`;
    }
    if (it.tipoItem === 'datos') {
      filasHtml += `<tr>
        <td style="padding:6px 8px;border:1px solid #d8e2e4;">${it.concepto}</td>
        <td style="padding:6px 8px;border:1px solid #d8e2e4;text-align:center;font-weight:bold;">${it.valor || '—'}</td>
        <td style="padding:6px 8px;border:1px solid #d8e2e4;" colspan="2"></td>
      </tr>`;
      return;
    }
    const color = colorCond[it.condicion] || '#5c7176';
    filasHtml += `<tr>
      <td style="padding:6px 8px;border:1px solid #d8e2e4;">${it.concepto}</td>
      <td style="padding:6px 8px;border:1px solid #d8e2e4;text-align:center;background:${color};color:#fff;font-weight:bold;">${it.condicion || '—'}</td>
      <td style="padding:6px 8px;border:1px solid #d8e2e4;">${it.area || ''}</td>
      <td style="padding:6px 8px;border:1px solid #d8e2e4;">${it.observacion || ''}</td>
    </tr>`;
  });

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    body{font-family:Helvetica,Arial,sans-serif;color:#1c2b2e;font-size:11px;}
    .header{background:#0b3d4c;color:#fff;padding:16px;}
    .header h1{font-size:16px;margin:0;}
    .header p{font-size:11px;margin:4px 0 0;opacity:.85;}
    table{width:100%;border-collapse:collapse;margin-top:14px;}
    .datos{margin-top:10px;font-size:11px;}
    .datos td{padding:4px 8px;}
  </style></head><body>
    <div class="header">
      <h1>Inspección de ${o.Tipo === 'Pozo' ? 'Pozo (Zona de Captación)' : 'Tanque de Agua Potable'}</h1>
      <p>Operación Hidráulica · Acueducto Riviera Maya (Aguakan)</p>
    </div>
    <table class="datos">
      <tr><td><b>${o.Tipo === 'Pozo' ? 'Pozo' : 'Tanque'}:</b> ${o.Tanque || ''}</td><td><b>Fecha:</b> ${fecha}</td></tr>
      <tr><td><b>Inspecciona:</b> ${o.Supervisor || ''}</td><td><b>Vo.Bo.:</b> ${o.Nombre_Jefe || '(pendiente)'}</td></tr>
    </table>
    <table>
      <tr style="background:#0b3d4c;color:#fff;">
        <th style="padding:6px 8px;text-align:left;">Concepto</th>
        <th style="padding:6px 8px;">Condición</th>
        <th style="padding:6px 8px;text-align:left;">Área responsable</th>
        <th style="padding:6px 8px;text-align:left;">Observaciones</th>
      </tr>
      ${filasHtml}
    </table>
  </body></html>`;
}
