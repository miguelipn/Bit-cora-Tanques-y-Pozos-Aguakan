// ============ CONFIGURACIÓN ============
const CONFIG = {
  // Pega aquí la URL de tu Web App de Apps Script (Implementar > Nueva implementación)
  API_URL: 'https://script.google.com/macros/s/AKfycbzS82OH7Zh8wsyAS1k-EQziw-MMAG5FcjE7XR4Cglk8UJAGL-nvENnjJ4e57mVx9D_U-w/exec'
};

let CATALOGOS = { catalogo: [], tanques: [], areas: [] };
let CHECKLIST = [];
let tanqueTipoPorNombre = {}; // { "Tanque 14": "Tanque", "Pozo 1": "Pozo" }
let tipoInstalacionSeleccionada = null;
let inspeccionRespuestas = {}; // { "seccion|concepto": {condicion/valor, observacion, foto} }
let fotosCapturadas = []; // [{data: base64, tipo: mime}]
let severidadSeleccionada = null;
let gpsActual = { lat: null, lng: null };
let sesion = null; // {nombre, rol}

// ===== Firma (canvas) =====
let firmaCtx = null;
let firmaDibujando = false;
let firmaTieneTrazo = false;
let firmaResolver = null; // callback cuando se confirma la firma

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initSeveridad();
  initFotos();
  initGPS();
  initFirma();
  initLogin();
  document.getElementById('f-categoria').addEventListener('change', onCategoriaChange);
  document.getElementById('f-tipo').addEventListener('change', onTipoChange);
  document.getElementById('btn-enviar').addEventListener('click', enviarAnomalia);
  document.getElementById('btn-enviar-inspeccion').addEventListener('click', enviarInspeccion);
  document.getElementById('insp-tanque').addEventListener('change', (e) => {
    tipoInstalacionSeleccionada = tanqueTipoPorNombre[e.target.value] || null;
    renderChecklistInspeccion();
  });
  initDashSubtabs();
  document.querySelectorAll('.filtro-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filtro-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      cargarAnomalias(chip.dataset.estatus);
    });
  });

  document.getElementById('btn-logout').addEventListener('click', () => {
    localStorage.removeItem('bit_sesion');
    location.reload();
  });
});

// ============ LOGIN (nombre + PIN, con rol Supervisor / Jefe) ============
function initLogin() {
  const guardada = localStorage.getItem('bit_sesion');
  if (guardada) {
    try {
      sesion = JSON.parse(guardada);
      iniciarSesion(sesion);
      return;
    } catch (e) { /* sesión corrupta, sigue a login normal */ }
  }

  document.getElementById('login-overlay').style.display = 'flex';
  cargarUsuariosLogin();
  document.getElementById('btn-login').addEventListener('click', hacerLogin);
  document.getElementById('login-pin').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') hacerLogin();
  });
}

async function cargarUsuariosLogin() {
  const sel = document.getElementById('login-nombre');
  if (!CONFIG.API_URL || CONFIG.API_URL.includes('PEGA_AQUI')) {
    sel.innerHTML = '<option value="">⚠️ Falta configurar la URL del backend</option>';
    document.getElementById('login-error').textContent =
      'Todavía no se configuró CONFIG.API_URL en app.js con la URL de tu Web App de Apps Script.';
    return;
  }
  try {
    const res = await fetch(CONFIG.API_URL + '?action=usuarios');
    const data = await res.json();
    sel.innerHTML = '<option value="">Selecciona tu nombre…</option>';
    (data.usuarios || []).forEach(u => {
      const op = document.createElement('option');
      op.value = u.nombre; op.textContent = u.nombre;
      sel.appendChild(op);
    });
  } catch (err) {
    sel.innerHTML = '<option value="">No se pudo conectar</option>';
    document.getElementById('login-error').textContent =
      'No se pudo conectar con el backend. Revisa que la Web App esté desplegada y la URL sea correcta.';
  }
}

async function hacerLogin() {
  const nombre = document.getElementById('login-nombre').value;
  const pin = document.getElementById('login-pin').value.trim();
  const errDiv = document.getElementById('login-error');
  errDiv.textContent = '';

  if (!nombre || !pin) {
    errDiv.textContent = 'Selecciona tu nombre e ingresa tu PIN.';
    return;
  }

  const btn = document.getElementById('btn-login');
  btn.disabled = true;
  btn.textContent = 'Entrando…';

  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'login', nombre, pin })
    });
    const data = await res.json();
    if (data.ok) {
      sesion = { nombre: data.nombre, rol: data.rol };
      localStorage.setItem('bit_sesion', JSON.stringify(sesion));
      iniciarSesion(sesion);
    } else {
      errDiv.textContent = data.error || 'Nombre o PIN incorrecto';
    }
  } catch (err) {
    errDiv.textContent = 'Sin conexión. Intenta de nuevo.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Entrar';
  }
}

function iniciarSesion(s) {
  document.getElementById('login-overlay').style.display = 'none';
  document.getElementById('sesion-nombre').textContent = s.nombre;
  document.getElementById('sesion-rol').textContent = s.rol;
  document.getElementById('f-supervisor').value = s.nombre;

  // El rol "Supervisor" solo captura: se oculta la pestaña de Bitácora.
  const tabBitacora = document.querySelector('.tab[data-view="dashboard"]');
  if (s.rol === 'Supervisor') {
    tabBitacora.style.display = 'none';
  } else {
    tabBitacora.style.display = '';
  }
  document.getElementById('link-admin').style.display = (s.rol === 'Jefe') ? 'inline' : 'none';

  cargarCatalogos();
}

// ============ TABS ============
function initTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('view-' + tab.dataset.view).classList.add('active');
      if (tab.dataset.view === 'dashboard') cargarAnomalias('Todos');
    });
  });
}

// ============ CATÁLOGOS ============
async function cargarCatalogos() {
  try {
    const res = await fetch(CONFIG.API_URL + '?action=catalogos');
    CATALOGOS = await res.json();
    poblarSelect('f-tanque', CATALOGOS.tanques.map(t => ({ value: t.nombre, label: t.nombre })), 'Selecciona el tanque…');
    poblarSelect('insp-tanque', CATALOGOS.tanques.map(t => ({ value: t.nombre, label: `${t.nombre} (${t.tipo === 'Pozo' ? 'Pozo' : 'Tanque'})` })), 'Selecciona el tanque o pozo…');
    tanqueTipoPorNombre = {};
    CATALOGOS.tanques.forEach(t => { tanqueTipoPorNombre[t.nombre] = t.tipo || 'Tanque'; });
    const categorias = [...new Set(CATALOGOS.catalogo.map(c => c.categoria))];
    poblarSelect('f-categoria', categorias.map(c => ({ value: c, label: c })), 'Selecciona…');
    poblarSelect('f-area', CATALOGOS.areas.map(a => ({ value: a, label: a })), '');
  } catch (err) {
    mostrarToast('No se pudo conectar con el servidor. Revisa la URL de la API.');
  }
  try {
    const res2 = await fetch(CONFIG.API_URL + '?action=checklistOficial');
    const data2 = await res2.json();
    CHECKLIST = data2.checklist || [];
    renderChecklistInspeccion();
  } catch (err) {
    document.getElementById('insp-checklist').innerHTML = '<div class="empty-state">No se pudo cargar el checklist.</div>';
  }
}

function poblarSelect(id, opciones, placeholder) {
  const sel = document.getElementById(id);
  sel.innerHTML = '';
  if (placeholder) {
    const op = document.createElement('option');
    op.value = ''; op.textContent = placeholder;
    sel.appendChild(op);
  }
  opciones.forEach(o => {
    const op = document.createElement('option');
    op.value = o.value; op.textContent = o.label;
    sel.appendChild(op);
  });
}

function onCategoriaChange() {
  const categoria = document.getElementById('f-categoria').value;
  const tipos = CATALOGOS.catalogo.filter(c => c.categoria === categoria);
  poblarSelect('f-tipo', tipos.map(t => ({ value: t.tipo, label: t.tipo })), 'Selecciona el tipo…');
  document.getElementById('area-box').style.display = 'none';
}

function onTipoChange() {
  const tipo = document.getElementById('f-tipo').value;
  const match = CATALOGOS.catalogo.find(c => c.tipo === tipo);
  if (match) {
    document.getElementById('f-area').value = match.areaSugerida;
    document.getElementById('area-box').style.display = 'block';
  }
}

// ============ SEVERIDAD ============
function initSeveridad() {
  document.querySelectorAll('.sev-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sev-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      severidadSeleccionada = btn.dataset.sev;
    });
  });
}

// ============ FOTOS ============
function initFotos() {
  document.getElementById('btn-add-foto').addEventListener('click', () => {
    document.getElementById('f-foto-input').click();
  });
  document.getElementById('f-foto-input').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      const data = await fileToBase64(file);
      fotosCapturadas.push({ data, tipo: file.type });
      agregarThumb(data);
    }
    e.target.value = '';
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function agregarThumb(data) {
  const img = document.createElement('img');
  img.src = data;
  img.className = 'foto-thumb';
  document.getElementById('foto-row').insertBefore(img, document.getElementById('btn-add-foto'));
}

// ============ GPS ============
function initGPS() {
  if (!navigator.geolocation) {
    document.getElementById('gps-info').textContent = 'GPS no disponible en este dispositivo';
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      gpsActual.lat = pos.coords.latitude;
      gpsActual.lng = pos.coords.longitude;
      document.getElementById('gps-info').textContent =
        `📍 ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`;
    },
    () => { document.getElementById('gps-info').textContent = 'No se pudo obtener ubicación. Verifica permisos.'; },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// ============ INSPECCIÓN COMPLETA (checklist de condición + sección de Operación) ============
function renderChecklistInspeccion() {
  const cont = document.getElementById('insp-checklist');
  cont.innerHTML = '';
  inspeccionRespuestas = {};

  if (!tipoInstalacionSeleccionada) {
    cont.innerHTML = '<div class="empty-state">Selecciona el tanque o pozo para comenzar el checklist.</div>';
    return;
  }

  CHECKLIST.forEach(seccion => {
    // Si la sección completa no tuviera ítems visibles para este tipo, ni siquiera se muestra el título
    const itemsVisibles = seccion.items.filter(it => !it.soloTanque || tipoInstalacionSeleccionada === 'Tanque');
    if (!itemsVisibles.length) return;

    const tituloDiv = document.createElement('div');
    tituloDiv.className = 'insp-seccion-titulo';
    tituloDiv.textContent = seccion.seccion;
    cont.appendChild(tituloDiv);

    itemsVisibles.forEach(item => {
      const key = seccion.seccion + '|' + item.concepto;
      const itemDiv = document.createElement('div');
      itemDiv.className = 'insp-item';

      if (seccion.tipo === 'datos') {
        // Sección OPERACIÓN: campos de dato libre (número o texto), no se califican Buena/Regular/Mala
        inspeccionRespuestas[key] = { seccion: seccion.seccion, concepto: item.concepto, tipoItem: 'datos', valor: '', observacion: '', foto: null };
        const inputType = item.campo === 'numero' ? 'number' : 'text';
        itemDiv.innerHTML = `
          <div class="insp-item-concepto">${item.concepto}</div>
          <input type="${inputType}" class="insp-item-obs visible" placeholder="${item.campo === 'numero' ? 'Cantidad…' : 'Ej. 06:00 - 10:00 hrs'}" style="min-height:auto;">
        `;
        itemDiv.querySelector('input').addEventListener('input', (e) => {
          inspeccionRespuestas[key].valor = e.target.value;
        });
      } else if (item.sinCalificar) {
        inspeccionRespuestas[key] = { seccion: seccion.seccion, concepto: item.concepto, area: item.area, tipoItem: 'condicion', condicion: null, observacion: '', foto: null, sinCalificar: true };
        itemDiv.innerHTML = `
          <div class="insp-item-concepto">${item.concepto}</div>
          <textarea class="insp-item-obs visible" placeholder="Observación (opcional)"></textarea>
        `;
        itemDiv.querySelector('textarea').addEventListener('input', (e) => {
          inspeccionRespuestas[key].observacion = e.target.value;
        });
      } else {
        inspeccionRespuestas[key] = { seccion: seccion.seccion, concepto: item.concepto, area: item.area, tipoItem: 'condicion', condicion: null, observacion: '', foto: null };
        itemDiv.innerHTML = `
          <div class="insp-item-concepto">${item.concepto}</div>
          <div class="insp-cond-grid">
            <div class="insp-cond-btn" data-cond="Buena">Buena</div>
            <div class="insp-cond-btn" data-cond="Regular">Regular</div>
            <div class="insp-cond-btn" data-cond="Mala">Mala</div>
          </div>
          <textarea class="insp-item-obs" placeholder="Observación…"></textarea>
          <button type="button" class="insp-item-foto-btn">📷 Agregar foto</button>
          <input type="file" accept="image/*" capture="environment" style="display:none;">
        `;
        const botones = itemDiv.querySelectorAll('.insp-cond-btn');
        const textarea = itemDiv.querySelector('.insp-item-obs');
        botones.forEach(b => {
          b.addEventListener('click', () => {
            botones.forEach(x => x.classList.remove('active'));
            b.classList.add('active');
            inspeccionRespuestas[key].condicion = b.dataset.cond;
            if (b.dataset.cond !== 'Buena') {
              textarea.classList.add('visible');
            }
          });
        });
        textarea.addEventListener('input', (e) => { inspeccionRespuestas[key].observacion = e.target.value; });

        const fotoBtn = itemDiv.querySelector('.insp-item-foto-btn');
        const fotoInput = itemDiv.querySelector('input[type=file]');
        fotoBtn.addEventListener('click', () => fotoInput.click());
        fotoInput.addEventListener('change', async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          const data = await fileToBase64(file);
          inspeccionRespuestas[key].foto = { data, tipo: file.type };
          fotoBtn.textContent = '✅ Foto agregada';
        });
      }
      cont.appendChild(itemDiv);
    });
  });
}

async function enviarInspeccion() {
  const tanque = document.getElementById('insp-tanque').value;
  if (!tanque) { mostrarToast('Selecciona el tanque o pozo a inspeccionar.'); return; }

  const items = Object.values(inspeccionRespuestas);
  const faltantes = items.filter(it => it.tipoItem === 'condicion' && !it.sinCalificar && !it.condicion);
  if (faltantes.length) {
    mostrarToast(`Falta calificar ${faltantes.length} concepto(s).`);
    return;
  }

  const firmaSupervisor = await pedirFirma('Firma del supervisor', 'Firma para confirmar y enviar la inspección a revisión del jefe.');

  const btn = document.getElementById('btn-enviar-inspeccion');
  btn.disabled = true;
  btn.textContent = 'Enviando…';

  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({
        action: 'crearInspeccion',
        tanque, tipoInstalacion: tipoInstalacionSeleccionada, supervisor: sesion.nombre, firmaSupervisor,
        items: items.map(it => ({
          seccion: it.seccion, concepto: it.concepto, tipoItem: it.tipoItem,
          condicion: it.condicion || '', valor: it.valor || '',
          observacion: it.observacion, area: it.area, foto: it.foto
        }))
      })
    });
    const data = await res.json();
    if (data.ok) {
      mostrarToast(`✅ Inspección registrada (${data.anomaliasCreadas} hallazgo(s)). Pendiente del Vo.Bo. del jefe.`);
      document.getElementById('insp-tanque').value = '';
      tipoInstalacionSeleccionada = null;
      renderChecklistInspeccion();
    } else {
      mostrarToast('Error: ' + (data.error || 'no se pudo registrar'));
    }
  } catch (err) {
    mostrarToast('Sin conexión. Verifica tu internet e intenta de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enviar inspección';
  }
}

// ============ DASHBOARD: sub-tabs Anomalías / Inspecciones ============
function initDashSubtabs() {
  document.querySelectorAll('#dash-subtabs .filtro-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#dash-subtabs .filtro-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const sub = chip.dataset.sub;
      document.getElementById('dash-anomalias').style.display = sub === 'anomalias' ? '' : 'none';
      document.getElementById('dash-inspecciones').style.display = sub === 'inspecciones' ? '' : 'none';
      if (sub === 'inspecciones') cargarInspecciones('Todos');
    });
  });
  document.querySelectorAll('#dash-inspecciones .filtro-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#dash-inspecciones .filtro-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      cargarInspecciones(chip.dataset.estatusInsp);
    });
  });
}

async function cargarInspecciones(estatus) {
  const cont = document.getElementById('lista-inspecciones');
  cont.innerHTML = '<div class="empty-state">Cargando…</div>';
  try {
    const res = await fetch(CONFIG.API_URL + '?action=inspecciones&estatus=' + encodeURIComponent(estatus));
    const data = await res.json();
    if (!data.inspecciones || !data.inspecciones.length) {
      cont.innerHTML = '<div class="empty-state">Sin inspecciones en este filtro.</div>';
      return;
    }
    cont.innerHTML = '';
    data.inspecciones.forEach(insp => cont.appendChild(renderInspeccionCard(insp)));
  } catch (err) {
    cont.innerHTML = '<div class="empty-state">No se pudo cargar la lista de inspecciones.</div>';
  }
}

function renderInspeccionCard(insp) {
  const div = document.createElement('div');
  div.className = 'card anom-card';
  const fecha = insp.Fecha_Hora ? new Date(insp.Fecha_Hora).toLocaleString('es-MX') : '';
  const hallazgos = (insp.Items || []).filter(it => it.condicion === 'Regular' || it.condicion === 'Mala').length;
  div.innerHTML = `
    <div class="anom-top">
      <div>
        <h3>${insp.Tanque}</h3>
        <div class="fecha">${fecha} · ${insp.Supervisor}</div>
      </div>
      <span class="badge ${insp.Estatus.replace(' ', '.')}">${insp.Estatus}</span>
    </div>
    <div class="anom-desc">${hallazgos} hallazgo(s) de ${(insp.Items || []).length} conceptos evaluados</div>
    <div class="anom-actions"></div>
  `;
  const actions = div.querySelector('.anom-actions');

  if (insp.Estatus === 'Pendiente Vo.Bo.' && sesion.rol === 'Jefe') {
    const btnFirmar = document.createElement('button');
    btnFirmar.textContent = '✍️ Firmar Vo.Bo. (Jefe)';
    btnFirmar.style.flex = '1 1 100%';
    btnFirmar.onclick = () => firmarVoBoInspeccion(insp.ID);
    actions.appendChild(btnFirmar);
  }
  const btnPdf = document.createElement('button');
  btnPdf.textContent = insp.PDF_URL ? '📄 Ver PDF' : '📄 Generar PDF';
  btnPdf.onclick = () => generarOAbrirPdf(insp.ID, insp.PDF_URL);
  actions.appendChild(btnPdf);

  return div;
}

async function firmarVoBoInspeccion(id) {
  const firmaJefe = await pedirFirma('Vo.Bo. del Jefe', 'Al firmar, se abrirán todos los hallazgos y se notificará por correo a todas las áreas.');
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'firmarJefeInspeccion', id, firmaJefe, jefeNombre: sesion.nombre })
    });
    const data = await res.json();
    if (data.ok) {
      mostrarToast('✅ Vo.Bo. firmado. Se notificó a todas las áreas.');
      cargarInspecciones('Todos');
    } else {
      mostrarToast('Error: ' + (data.error || 'no se pudo firmar'));
    }
  } catch (err) {
    mostrarToast('Sin conexión. Intenta de nuevo.');
  }
}

async function generarOAbrirPdf(id, pdfUrlExistente) {
  if (pdfUrlExistente) { window.open(pdfUrlExistente, '_blank'); return; }
  mostrarToast('Generando PDF…');
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'generarPdfInspeccion', id })
    });
    const data = await res.json();
    if (data.ok) {
      window.open(data.pdfUrl, '_blank');
      const chipActivo = document.querySelector('#dash-inspecciones .filtro-chip.active').dataset.estatusInsp;
      cargarInspecciones(chipActivo);
    } else {
      mostrarToast('Error: ' + (data.error || 'no se pudo generar el PDF'));
    }
  } catch (err) {
    mostrarToast('Sin conexión. Intenta de nuevo.');
  }
}

// ============ FIRMA (canvas táctil, reutilizable para supervisor y jefe) ============
function initFirma() {
  const canvas = document.getElementById('firma-canvas');
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * 2;
    canvas.height = rect.height * 2;
    firmaCtx = canvas.getContext('2d');
    firmaCtx.scale(2, 2);
    firmaCtx.strokeStyle = '#0b3d4c';
    firmaCtx.lineWidth = 2.2;
    firmaCtx.lineCap = 'round';
  };
  resize();
  window.addEventListener('resize', resize);

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  };
  const start = (e) => { firmaDibujando = true; firmaTieneTrazo = true; const p = getPos(e); firmaCtx.beginPath(); firmaCtx.moveTo(p.x, p.y); e.preventDefault(); };
  const move = (e) => { if (!firmaDibujando) return; const p = getPos(e); firmaCtx.lineTo(p.x, p.y); firmaCtx.stroke(); e.preventDefault(); };
  const end = () => { firmaDibujando = false; };

  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  canvas.addEventListener('touchstart', start, { passive: false });
  canvas.addEventListener('touchmove', move, { passive: false });
  canvas.addEventListener('touchend', end);

  document.getElementById('btn-firma-limpiar').addEventListener('click', () => {
    firmaCtx.clearRect(0, 0, canvas.width, canvas.height);
    firmaTieneTrazo = false;
  });
  document.getElementById('btn-firma-cancelar').addEventListener('click', cerrarFirma);
  document.getElementById('btn-firma-confirmar').addEventListener('click', () => {
    if (!firmaTieneTrazo) { mostrarToast('Falta la firma'); return; }
    const dataUrl = canvas.toDataURL('image/png');
    cerrarFirma();
    if (firmaResolver) firmaResolver(dataUrl);
  });
}

function pedirFirma(titulo, subtitulo) {
  return new Promise((resolve) => {
    document.getElementById('firma-titulo').textContent = titulo;
    document.getElementById('firma-subtitulo').textContent = subtitulo;
    const canvas = document.getElementById('firma-canvas');
    firmaCtx.clearRect(0, 0, canvas.width, canvas.height);
    firmaTieneTrazo = false;
    firmaResolver = resolve;
    document.getElementById('firma-overlay').classList.add('show');
  });
}

function cerrarFirma() {
  document.getElementById('firma-overlay').classList.remove('show');
}

// ============ ENVIAR (pide firma del supervisor antes de registrar) ============
async function enviarAnomalia() {
  const supervisor = document.getElementById('f-supervisor').value.trim();
  const tanque = document.getElementById('f-tanque').value;
  const categoria = document.getElementById('f-categoria').value;
  const tipoAnomalia = document.getElementById('f-tipo').value;
  const areaConfirmada = document.getElementById('f-area').value;
  const descripcion = document.getElementById('f-descripcion').value.trim();

  if (!supervisor || !tanque || !categoria || !tipoAnomalia || !severidadSeleccionada) {
    mostrarToast('Completa supervisor, tanque, categoría, tipo y severidad.');
    return;
  }

  const firmaSupervisor = await pedirFirma('Firma del supervisor', 'Firma en el recuadro para confirmar y enviar el reporte a revisión del jefe.');

  const btn = document.getElementById('btn-enviar');
  btn.disabled = true;
  btn.textContent = 'Enviando…';

  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({
        action: 'crear',
        supervisor, tanque, categoria, tipoAnomalia,
        areaSugerida: areaConfirmada, areaConfirmada,
        severidad: severidadSeleccionada, descripcion,
        fotos: fotosCapturadas,
        latitud: gpsActual.lat, longitud: gpsActual.lng,
        firmaSupervisor
      })
    });
    const data = await res.json();
    if (data.ok) {
      mostrarToast('✅ Registrado. Queda pendiente del Vo.Bo. del jefe para notificar a todas las áreas.');
      limpiarFormulario();
    } else {
      mostrarToast('Error: ' + (data.error || 'no se pudo registrar'));
    }
  } catch (err) {
    mostrarToast('Sin conexión. Verifica tu internet e intenta de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Registrar anomalía';
  }
}

function limpiarFormulario() {
  document.getElementById('f-tanque').value = '';
  document.getElementById('f-categoria').value = '';
  poblarSelect('f-tipo', [], 'Selecciona primero la categoría');
  document.getElementById('area-box').style.display = 'none';
  document.getElementById('f-descripcion').value = '';
  document.querySelectorAll('.sev-btn').forEach(b => b.classList.remove('active'));
  severidadSeleccionada = null;
  fotosCapturadas = [];
  document.querySelectorAll('.foto-thumb').forEach(t => t.remove());
}

// ============ DASHBOARD ============
async function cargarAnomalias(estatus) {
  const cont = document.getElementById('lista-anomalias');
  cont.innerHTML = '<div class="empty-state">Cargando…</div>';
  try {
    const res = await fetch(CONFIG.API_URL + '?action=list&estatus=' + encodeURIComponent(estatus));
    const data = await res.json();
    if (!data.anomalias || !data.anomalias.length) {
      cont.innerHTML = '<div class="empty-state">Sin anomalías registradas en este filtro.</div>';
      return;
    }
    cont.innerHTML = '';
    data.anomalias.forEach(a => cont.appendChild(renderAnomalia(a)));
  } catch (err) {
    cont.innerHTML = '<div class="empty-state">No se pudo cargar la bitácora.</div>';
  }
}

function renderAnomalia(a) {
  const div = document.createElement('div');
  div.className = 'card anom-card sev-' + a.Severidad;
  const fecha = a.Fecha_Hora ? new Date(a.Fecha_Hora).toLocaleString('es-MX') : '';
  div.innerHTML = `
    <div class="anom-top">
      <div>
        <h3>${a.Tanque}</h3>
        <div class="fecha">${fecha} · ${a.Supervisor}</div>
      </div>
      <span class="badge ${a.Estatus.replace(' ', '.')}">${a.Estatus}</span>
    </div>
    <div class="anom-desc"><strong>${a.Tipo_Anomalia}</strong><br>${a.Descripcion || ''}</div>
    <div class="anom-area">→ ${a.Area_Confirmada || a.Area_Sugerida}</div>
    <div class="anom-meta">Severidad: ${a.Severidad} · ID: ${a.ID}</div>
    <div class="anom-actions"></div>
  `;
  const actions = div.querySelector('.anom-actions');
  if (a.Estatus === 'Pendiente Vo.Bo.') {
    const btnFirmar = document.createElement('button');
    btnFirmar.textContent = '✍️ Firmar Vo.Bo. (Jefe)';
    btnFirmar.style.flex = '1 1 100%';
    btnFirmar.onclick = () => firmarVoBoJefe(a.ID);
    actions.appendChild(btnFirmar);
  } else if (a.Estatus !== 'Cerrado') {
    const btnAtencion = document.createElement('button');
    btnAtencion.textContent = 'En atención';
    btnAtencion.onclick = () => cambiarEstatus(a.ID, 'En atención');
    const btnCerrar = document.createElement('button');
    btnCerrar.textContent = 'Cerrar';
    btnCerrar.onclick = () => cambiarEstatus(a.ID, 'Cerrado');
    actions.appendChild(btnAtencion);
    actions.appendChild(btnCerrar);
  }
  return div;
}

async function firmarVoBoJefe(id) {
  const firmaJefe = await pedirFirma('Vo.Bo. del Jefe', 'Al firmar, el reporte se notificará por correo a todas las áreas.');
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'firmarJefe', id, firmaJefe, jefeNombre: sesion.nombre })
    });
    const data = await res.json();
    if (data.ok) {
      mostrarToast('✅ Vo.Bo. firmado. Reporte notificado a todas las áreas.');
      const chipActivo = document.querySelector('.filtro-chip.active').dataset.estatus;
      cargarAnomalias(chipActivo);
    } else {
      mostrarToast('Error: ' + (data.error || 'no se pudo firmar'));
    }
  } catch (err) {
    mostrarToast('Sin conexión. Intenta de nuevo.');
  }
}

async function cambiarEstatus(id, estatus) {
  let notasCierre = '';
  if (estatus === 'Cerrado') {
    notasCierre = prompt('Notas de cierre (opcional):') || '';
  }
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'actualizarEstatus', id, estatus, notasCierre })
    });
    const data = await res.json();
    if (data.ok) {
      mostrarToast('Estatus actualizado');
      const chipActivo = document.querySelector('.filtro-chip.active').dataset.estatus;
      cargarAnomalias(chipActivo);
    }
  } catch (err) {
    mostrarToast('No se pudo actualizar el estatus');
  }
}

// ============ TOAST ============
function mostrarToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3200);
}

// ============ PWA: service worker ============
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
