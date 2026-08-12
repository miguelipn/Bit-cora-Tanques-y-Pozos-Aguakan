// Reutiliza la misma URL de backend que la app principal
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbzS82OH7Zh8wsyAS1k-EQziw-MMAG5FcjE7XR4Cglk8UJAGL-nvENnjJ4e57mVx9D_U-w/exec'
};

let tanques = [];
let fotoNueva = null; // {data, tipo}
let claveOriginalEditando = null;
let filtroTipoActual = 'Todos';

document.addEventListener('DOMContentLoaded', () => {
  cargarTanques();

  document.getElementById('btn-nuevo-tanque').addEventListener('click', () => abrirForm(null));
  document.getElementById('btn-cerrar-form').addEventListener('click', cerrarForm);
  document.getElementById('foto-upload').addEventListener('click', () => document.getElementById('f-foto').click());
  document.getElementById('f-foto').addEventListener('change', onFotoSeleccionada);
  document.getElementById('btn-guardar-tanque').addEventListener('click', guardarTanque);
  document.querySelectorAll('#filtro-tipo .filtro-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#filtro-tipo .filtro-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      filtroTipoActual = chip.dataset.tipo;
      renderListaTanques();
    });
  });
});

// ============ LISTAR ============
async function cargarTanques() {
  const cont = document.getElementById('lista-tanques');
  if (!CONFIG.API_URL || CONFIG.API_URL.includes('PEGA_AQUI')) {
    cont.innerHTML = '<div class="empty-state">⚠️ Falta configurar CONFIG.API_URL en admin.js con la URL de tu Web App de Apps Script.</div>';
    return;
  }
  try {
    const res = await fetch(CONFIG.API_URL + '?action=tanquesAdmin');
    const data = await res.json();
    tanques = data.tanques || [];
    renderListaTanques();
  } catch (err) {
    cont.innerHTML = '<div class="empty-state">No se pudo conectar con el servidor. Revisa la URL de la API en admin.js.</div>';
  }
}

function renderListaTanques() {
  const cont = document.getElementById('lista-tanques');
  const filtrados = filtroTipoActual === 'Todos' ? tanques : tanques.filter(t => (t.Tipo || 'Tanque') === filtroTipoActual);
  if (!filtrados.length) {
    cont.innerHTML = '<div class="empty-state">Aún no hay registros en este filtro. Toca "Registrar tanque o pozo" para empezar.</div>';
    return;
  }
  cont.innerHTML = '';
  filtrados.forEach(t => cont.appendChild(renderTanqueCard(t)));
}

function renderTanqueCard(t) {
  const div = document.createElement('div');
  div.className = 'tanque-card';
  const fotoHtml = t.Foto_URL
    ? `<img class="tanque-foto" src="${t.Foto_URL}" alt="${t.Nombre_Tanque}">`
    : `<div class="tanque-foto-placeholder">💧</div>`;
  const chips = [];
  if (t.Cantidad_Equipos_Bombeo) chips.push(`${t.Cantidad_Equipos_Bombeo} equipo(s) de bombeo`);
  if (t.Capacidad_m3) chips.push(`${t.Capacidad_m3} m³`);
  if (t.Diametro_Entrada_in) chips.push(`Entrada ${t.Diametro_Entrada_in}`);
  if (t.Diametro_Salida_in) chips.push(`Salida ${t.Diametro_Salida_in}`);
  if (t.Horario_Operacion) chips.push(t.Horario_Operacion);

  div.innerHTML = `
    ${fotoHtml}
    <div class="tanque-info">
      <span class="tipo-badge ${t.Tipo === 'Pozo' ? 'Pozo' : 'Tanque'}">${t.Tipo === 'Pozo' ? 'POZO' : 'TANQUE'}</span>
      <h3>${t.Nombre_Tanque || '(sin nombre)'}</h3>
      <div class="clave">Clave: ${t.Clave}</div>
      <div class="tanque-specs">${chips.map(c => `<span class="spec-chip">${c}</span>`).join('')}</div>
    </div>
  `;
  div.addEventListener('click', () => abrirForm(t));
  return div;
}

// ============ FORMULARIO ============
function abrirForm(tanque) {
  fotoNueva = null;
  const overlay = document.getElementById('form-overlay');
  overlay.classList.add('show');

  if (tanque) {
    document.getElementById('form-titulo').textContent = 'Editar registro';
    claveOriginalEditando = tanque.Clave;
    document.getElementById('f-tipo-instalacion').value = tanque.Tipo || 'Tanque';
    document.getElementById('f-clave').value = tanque.Clave || '';
    document.getElementById('f-nombre').value = tanque.Nombre_Tanque || '';
    document.getElementById('f-diam-entrada').value = tanque.Diametro_Entrada_in || '';
    document.getElementById('f-diam-salida').value = tanque.Diametro_Salida_in || '';
    document.getElementById('f-cant-equipos').value = tanque.Cantidad_Equipos_Bombeo || '';
    document.getElementById('f-horario').value = tanque.Horario_Operacion || '';
    document.getElementById('f-capacidad').value = tanque.Capacidad_m3 || '';
    document.getElementById('f-material').value = tanque.Material_Construccion || '';
    document.getElementById('f-anio').value = tanque.Anio_Construccion || '';
    document.getElementById('f-notas').value = tanque.Notas || '';
    const fotoDiv = document.getElementById('foto-upload');
    if (tanque.Foto_URL) {
      fotoDiv.innerHTML = `<img src="${tanque.Foto_URL}"><span>Toca para cambiar la foto</span>`;
    } else {
      fotoDiv.innerHTML = `<span id="foto-upload-texto">📷 Toca para tomar o subir foto</span>`;
    }
    fotoDiv.dataset.fotoExistente = tanque.Foto_URL || '';
  } else {
    document.getElementById('form-titulo').textContent = 'Nuevo registro';
    claveOriginalEditando = null;
    document.getElementById('f-tipo-instalacion').value = 'Tanque';
    ['f-clave','f-nombre','f-diam-entrada','f-diam-salida','f-cant-equipos','f-horario',
     'f-capacidad','f-material','f-anio','f-notas'].forEach(id => document.getElementById(id).value = '');
    const fotoDiv = document.getElementById('foto-upload');
    fotoDiv.innerHTML = `<span id="foto-upload-texto">📷 Toca para tomar o subir foto</span>`;
    fotoDiv.dataset.fotoExistente = '';
  }
}

function cerrarForm() {
  document.getElementById('form-overlay').classList.remove('show');
}

function onFotoSeleccionada(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    fotoNueva = { data: reader.result, tipo: file.type };
    document.getElementById('foto-upload').innerHTML = `<img src="${reader.result}"><span>Toca para cambiar la foto</span>`;
  };
  reader.readAsDataURL(file);
}

// ============ GUARDAR ============
async function guardarTanque() {
  const clave = document.getElementById('f-clave').value.trim();
  const nombre = document.getElementById('f-nombre').value.trim();
  if (!clave || !nombre) {
    mostrarToast('La clave y el nombre del tanque son obligatorios.');
    return;
  }

  const btn = document.getElementById('btn-guardar-tanque');
  btn.disabled = true;
  btn.textContent = 'Guardando…';

  const payload = {
    action: 'guardarTanque',
    claveOriginal: claveOriginalEditando,
    clave, nombre,
    tipo: document.getElementById('f-tipo-instalacion').value,
    diametroEntrada: document.getElementById('f-diam-entrada').value.trim(),
    diametroSalida: document.getElementById('f-diam-salida').value.trim(),
    cantidadEquipos: document.getElementById('f-cant-equipos').value.trim(),
    horarioOperacion: document.getElementById('f-horario').value.trim(),
    capacidadM3: document.getElementById('f-capacidad').value.trim(),
    material: document.getElementById('f-material').value.trim(),
    anioConstruccion: document.getElementById('f-anio').value.trim(),
    notas: document.getElementById('f-notas').value.trim(),
    fotoUrlExistente: document.getElementById('foto-upload').dataset.fotoExistente || ''
  };
  if (fotoNueva) payload.foto = fotoNueva;

  try {
    const res = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify(payload) });
    const data = await res.json();
    if (data.ok) {
      mostrarToast('✅ Tanque guardado correctamente');
      cerrarForm();
      cargarTanques();
    } else {
      mostrarToast('Error: ' + (data.error || 'no se pudo guardar'));
    }
  } catch (err) {
    mostrarToast('Sin conexión. Verifica tu internet e intenta de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar tanque';
  }
}

// ============ TOAST ============
function mostrarToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3200);
}
