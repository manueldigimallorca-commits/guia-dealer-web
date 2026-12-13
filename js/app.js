/* Guía Dealer — app sin dependencias.
   El contenido vive en datos/preguntas.js (generado desde el Excel). */
(function () {
  'use strict';

  const DB = window.PREGUNTAS || { preguntas: [] };
  const TODAS = Array.isArray(DB.preguntas) ? DB.preguntas : [];
  const ACTIVAS = TODAS.filter(p => p && p.activo !== false && p.corta && p.detalle);
  const BLOQUES = ['Comercial', 'Contractual', 'Gestiones', 'Producto', 'Roaming'];
  const CHIPS = ['baja', 'facturación', 'wifi 7', 'roaming', 'penalización', 'duplicado', 'precio', 'router', '5G', 'APN'];
  const CLAVE_PROGRESO = 'guia_dealer_progreso';
  const CLAVE_RACHA = 'guia_dealer_racha';
  const CLAVE_RETO = 'guia_dealer_reto';
  const CLAVE_KIOSCO = 'guia_dealer_kiosco';

  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

  /* ---------- utilidades ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function edit1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else { i++; j++; }
    }
    if (i < a.length || j < b.length) d++;
    return d <= 1;
  }

  function mezclar(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function fechaLocal(d) {
    d = d || new Date();
    const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return x.toISOString().slice(0, 10);
  }

  function ayerLocal() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return fechaLocal(d);
  }

  const LS = {
    leer(clave, defecto) {
      try {
        const v = localStorage.getItem(clave);
        return v == null ? defecto : JSON.parse(v);
      } catch (e) { return defecto; }
    },
    guardar(clave, valor) {
      try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* modo privado */ }
    }
  };

  /* ---------- estado ---------- */
  let progreso = LS.leer(CLAVE_PROGRESO, {});
  let racha = LS.leer(CLAVE_RACHA, { ultima: '', dias: 0 });
  let filtroBloque = null;
  let aplazarBusqueda = null;
  let promptInstalar = null;

  const nivel = (id) => (progreso[id] && progreso[id].nivel) || 0;

  function marcar(id, ok) {
    if (!id) return;
    const p = progreso[id] || { nivel: 0, ok: 0, ko: 0 };
    p.nivel = ok ? Math.min(3, (p.nivel || 0) + 1) : Math.max(0, (p.nivel || 0) - 1);
    p.ok = (p.ok || 0) + (ok ? 1 : 0);
    p.ko = (p.ko || 0) + (ok ? 0 : 1);
    p.visto = Date.now();
    progreso[id] = p;
    LS.guardar(CLAVE_PROGRESO, progreso);
  }

  function rachaViva() {
    const f = fechaLocal();
    if (racha.ultima === f || racha.ultima === ayerLocal()) return racha.dias || 0;
    return 0;
  }

  function actualizarRacha() {
    const f = fechaLocal();
    if (racha.ultima === f) return;
    racha.dias = racha.ultima === ayerLocal() ? (racha.dias || 0) + 1 : 1;
    racha.ultima = f;
    LS.guardar(CLAVE_RACHA, racha);
  }

  /* ---------- índice de búsqueda ---------- */
  ACTIVAS.forEach(p => {
    p._n = norm(p.pregunta);
    p._c = norm(p.corta);
    p._d = norm(p.detalle);
    p._s = norm((p.sinonimos || []).join(' '));
    p._b = norm(p.bloque + ' ' + (p.subbloque || ''));
    p._todo = [p._n, p._c, p._d, p._s, p._b].join(' ');
    p._palabras = p._todo.split(' ');
  });

  function puntuar(p, t) {
    if (p._n.includes(t)) return 10;
    if (p._s.includes(t)) return 8;
    if (p._c.includes(t)) return 6;
    if (p._b.includes(t)) return 4;
    if (p._d.includes(t)) return 2;
    if (t.length >= 4 && p._palabras.some(w => w.length >= 3 && edit1(w, t))) return 1;
    return 0;
  }

  function buscar(texto) {
    const terminos = norm(texto).split(' ').filter(Boolean);
    if (!terminos.length) return [];
    const salida = [];
    for (const p of ACTIVAS) {
      let total = 0, vale = true;
      for (const t of terminos) {
        const s = puntuar(p, t);
        if (s === 0) { vale = false; break; }
        total += s;
      }
      if (vale) salida.push({ p, score: total });
    }
    return salida
      .sort((a, b) => b.score - a.score || a.p.pregunta.localeCompare(b.p.pregunta, 'es'))
      .map(x => x.p);
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }

  /* ---------- navegación ---------- */
  function ir(vista) {
    $$('.vista').forEach(v => v.classList.remove('activa'));
    const destino = $('#vista-' + vista);
    if (destino) destino.classList.add('activa');
    $$('.tab').forEach(t => t.classList.toggle('activa', t.dataset.vista === vista));
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (vista === 'yo') pintarYo();
    if (vista === 'aprender') pintarBloquesAprender();
  }

  /* ---------- home ---------- */
  function pintarHome() {
    const hecho = LS.leer(CLAVE_RETO, {}).fecha === fechaLocal();
    const sub = $('#retoSub');
    if (sub) {
      sub.textContent = hecho
        ? `Hecho hoy ✓ · racha ${rachaViva()} día(s)`
        : '5 preguntas · 2 minutos';
    }

    const cont = $('#bloques');
    cont.innerHTML = BLOQUES.map(b => {
      const n = ACTIVAS.filter(p => p.bloque === b).length;
      if (!n) return '';
      return `<button class="bloque" data-bloque="${esc(b)}">
        <span class="bloque-punto"></span>
        <span class="bloque-nombre">${esc(b)}</span>
        <span class="bloque-cuenta">${n}</span>
        <svg class="ico flecha"><use href="#i-chevron"/></svg>
      </button>`;
    }).join('');
  }

  function pintarBloquesAprender() {
    const cont = $('#bloquesAprender');
    if (!cont) return;
    cont.innerHTML = BLOQUES.map(b => {
      const n = ACTIVAS.filter(p => p.bloque === b).length;
      if (!n) return '';
      return `<button class="bloque" data-aprender="${esc(b)}">
        <span class="bloque-punto"></span>
        <span class="bloque-nombre">${esc(b)}</span>
        <span class="bloque-cuenta">${n} fichas</span>
        <svg class="ico flecha"><use href="#i-chevron"/></svg>
      </button>`;
    }).join('');
  }

  /* ---------- resultados ---------- */
  function pintarResultados(lista, info, conQuitar) {
    const cont = $('#resultados');
    cont.hidden = false;
    $('#home').hidden = true;

    if (!lista.length) {
      cont.innerHTML = `<div class="vacio">
        <strong>No encuentro nada con eso</strong>
        Prueba con otra palabra: “baja”, “router”, “roaming”…
      </div>`;
      return;
    }

    cont.innerHTML = (conQuitar
      ? `<div class="resultados-info">${esc(info)} <button class="chip" data-quitar>Ver todo</button></div>`
      : `<div class="resultados-info">${esc(info)}</div>`) +
      lista.map(p => `
        <button class="resultado" data-id="${esc(p.id)}">
          <div class="resultado-top">
            <span class="etiqueta">${esc(p.bloque)}</span>
            ${p.subbloque && p.subbloque !== 'General' ? `<span class="etiqueta">${esc(p.subbloque)}</span>` : ''}
            <span class="etiqueta ${esc(p.criticidad || 'media')}">${esc(p.criticidad || 'media')}</span>
          </div>
          <div class="resultado-pregunta">${esc(p.pregunta)}</div>
          <div class="resultado-corta">${esc(p.corta)}</div>
        </button>`).join('');
  }

  function limpiarBusqueda() {
    const input = $('#q');
    input.value = '';
    filtroBloque = null;
    $('#btnLimpiar').hidden = true;
    $('#resultados').hidden = true;
    $('#resultados').innerHTML = '';
    $('#home').hidden = false;
    $$('#chips .chip').forEach(c => c.classList.remove('activo'));
  }

  function alBuscar() {
    const texto = $('#q').value.trim();
    $('#btnLimpiar').hidden = !texto;
    filtroBloque = null;
    if (!texto) {
      $('#resultados').hidden = true;
      $('#resultados').innerHTML = '';
      $('#home').hidden = false;
      return;
    }
    const res = buscar(texto);
    pintarResultados(res, `${res.length} resultado(s) para “${texto}”`, false);
  }

  function verBloque(b) {
    filtroBloque = b;
    $('#q').value = '';
    $('#btnLimpiar').hidden = true;
    const lista = ACTIVAS.filter(p => p.bloque === b);
    pintarResultados(lista, `${b} · ${lista.length} preguntas`, true);
    $$('#chips .chip').forEach(c => c.classList.remove('activo'));
  }

  /* ---------- ficha ---------- */
  function fuenteHtml(f) {
    if (!f) return '—';
    return esc(f).replace(/(https?:\/\/[^\s<]+)/g, (u) => {
      const visible = u.replace(/^https?:\/\//, '').replace(/\/$/, '');
      return `<a href="${u}" target="_blank" rel="noopener">${visible}</a>`;
    });
  }

  function abrirFicha(p) {
    if (!p) return;
    const cont = $('#modalContenido');
    cont.innerHTML = `
      <div class="cat">
        <span class="etiqueta">${esc(p.bloque)}${p.subbloque && p.subbloque !== 'General' ? ' · ' + esc(p.subbloque) : ''}</span>
        <span class="etiqueta ${esc(p.criticidad || 'media')}">${esc(p.criticidad || 'media')}</span>
      </div>
      <h2 id="modalTitulo">${esc(p.pregunta)}</h2>
      <div class="mini">Respuesta</div>
      <p class="corta">${esc(p.corta)}</p>
      ${p.detalle ? `<button class="ver-mas" data-accion="detalle">Ver detalle
        <svg class="ico" style="width:16px;height:16px"><use href="#i-chevron"/></svg></button>
        <p class="detalle" data-detalle hidden>${esc(p.detalle)}</p>` : ''}
      <p class="fuente">Fuente: ${fuenteHtml(p.fuente)}</p>
      <p class="meta">Revisado: ${esc(p.fecha || '—')} · ${esc(p.id)}</p>
      <div class="acciones-ficha">
        <button class="btn btn-mal" data-accion="no" data-id="${esc(p.id)}">No la sabía</button>
        <button class="btn btn-ok" data-accion="si" data-id="${esc(p.id)}">La sabía</button>
      </div>`;
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#modal .modal-caja').scrollTop = 0;
  }

  function cerrarModal() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ---------- runner (aprender / examen / reto) ---------- */
  function fichaRunnerHTML(p, revelada) {
    return `
      <div class="ficha-cat">
        <span class="etiqueta">${esc(p.bloque)}</span>
        ${p.subbloque && p.subbloque !== 'General' ? `<span class="etiqueta">${esc(p.subbloque)}</span>` : ''}
        <span class="etiqueta ${esc(p.criticidad || 'media')}">${esc(p.criticidad || 'media')}</span>
      </div>
      <p class="ficha-pregunta">${esc(p.pregunta)}</p>
      ${revelada ? `<div class="ficha-respuesta">
        <div class="mini">Respuesta</div>
        <p class="ficha-corta">${esc(p.corta)}</p>
        ${p.detalle ? `<p class="ficha-detalle">${esc(p.detalle)}</p>` : ''}
        <div class="ficha-fuente">${fuenteHtml(p.fuente)}</div>
      </div>` : ''}`;
  }

  function crearRunner(root, lista, modo, alTerminar) {
    // Clonamos el pie para que no se acumulen escuchadores al repetir un mazo.
    const pieViejo = $('[data-pie]', root);
    const pie = pieViejo.cloneNode(false);
    pieViejo.replaceWith(pie);
    const ui = {
      barra: $('[data-barra]', root),
      contador: $('[data-contador]', root),
      ficha: $('[data-ficha]', root),
      pie: pie
    };
    const m = { lista, idx: 0, ok: 0, ko: 0, fallos: [], revelada: false, modo };
    let terminado = false;

    const actual = () => m.lista[m.idx];

    function pintar() {
      if (m.idx >= m.lista.length) {
        if (!terminado) { terminado = true; alTerminar(m); }
        return;
      }
      const p = actual();
      ui.barra.style.width = (m.idx / m.lista.length * 100) + '%';
      ui.contador.textContent = (m.idx + 1) + '/' + m.lista.length;
      ui.ficha.innerHTML = fichaRunnerHTML(p, m.revelada);
      ui.pie.className = 'mazo-pie' + (m.revelada ? ' dos' : '');
      ui.pie.innerHTML = m.revelada
        ? `<button class="btn btn-mal" data-accion="no">No la sabía</button>
           <button class="btn btn-ok" data-accion="si">La sabía</button>`
        : `<button class="revelar" data-accion="revelar">Ver respuesta</button>`;
    }

    ui.pie.addEventListener('click', (e) => {
      const b = e.target.closest('[data-accion]');
      if (!b) return;
      const a = b.dataset.accion;
      if (a === 'revelar') {
        m.revelada = true;
        pintar();
      } else if (a === 'si' || a === 'no') {
        const p = actual();
        const ok = a === 'si';
        marcar(p.id, ok);
        if (ok) m.ok++; else { m.ko++; m.fallos.push(p); }
        m.idx++;
        m.revelada = false;
        pintar();
      }
    });

    pintar();
    return m;
  }

  /* ---------- aprender ---------- */
  function empezarAprender(lista) {
    if (!lista || !lista.length) { toast('No hay preguntas en ese bloque'); return; }
    $('#aprenderInicio').hidden = true;
    $('#aprenderFin').hidden = true;
    const root = $('#aprenderMazo');
    root.hidden = false;
    crearRunner(root, lista, 'aprender', finAprender);
  }

  function finAprender(m) {
    $('#aprenderMazo').hidden = true;
    $('#aprenderFin').hidden = false;
    const pct = m.lista.length ? m.ok / m.lista.length : 0;
    $('#aprenderFinTitulo').textContent = pct >= 0.8 ? '¡Muy bien!' : pct >= 0.5 ? 'Buen repaso' : 'Sigue practicando';
    $('#aprenderFinTexto').textContent = `Has acertado ${m.ok} de ${m.lista.length}.`;
    const btn = $('#aprenderRepetirFallos');
    btn.hidden = m.fallos.length === 0;
    btn.onclick = () => empezarAprender(m.fallos);
  }

  /* ---------- examen ---------- */
  function empezarExamen(n) {
    let lista = mezclar(ACTIVAS);
    if (n > 0) lista = lista.slice(0, n);
    if (!lista.length) return;
    $('#examenInicio').hidden = true;
    $('#examenFin').hidden = true;
    const root = $('#examenMazo');
    root.hidden = false;
    crearRunner(root, lista, 'examen', finExamen);
  }

  function finExamen(m) {
    $('#examenMazo').hidden = true;
    $('#examenFin').hidden = false;
    const pct = m.lista.length ? m.ok / m.lista.length : 0;
    $('#examenNota').textContent = `${m.ok}/${m.lista.length}`;
    $('#examenFinTitulo').textContent = pct >= 0.9 ? 'Impecable' : pct >= 0.7 ? 'Buen trabajo' : pct >= 0.5 ? 'Vas bien' : 'Toca repasar';
    $('#examenFinTexto').textContent = pct >= 0.7
      ? 'Estás preparado para la auditoría. Repasa solo lo fallado.'
      : 'Repite las falladas antes de que venga el auditor.';

    const cont = $('#examenFallos');
    if (!m.fallos.length) {
      cont.innerHTML = '';
    } else {
      cont.innerHTML = m.fallos.slice(0, 12).map(p => `
        <div class="fallo">
          <strong>${esc(p.pregunta)}</strong>
          <span>${esc(p.corta)}</span>
        </div>`).join('');
    }

    const btn = $('#examenRepetir');
    btn.hidden = m.fallos.length === 0;
    btn.onclick = () => empezarExamenConLista(m.fallos);
  }

  function empezarExamenConLista(lista) {
    if (!lista.length) return;
    $('#examenInicio').hidden = true;
    $('#examenFin').hidden = true;
    const root = $('#examenMazo');
    root.hidden = false;
    crearRunner(root, mezclar(lista), 'examen', finExamen);
  }

  /* ---------- reto diario ---------- */
  function retoDelDia() {
    const f = fechaLocal();
    return ACTIVAS.slice()
      .sort((a, b) => {
        const na = nivel(a.id), nb = nivel(b.id);
        if (na !== nb) return na - nb;
        return (hash(a.id + f) % 997) - (hash(b.id + f) % 997);
      })
      .slice(0, 5);
  }

  function abrirReto() {
    const lista = retoDelDia();
    if (!lista.length) return toast('No hay preguntas disponibles');
    const cont = $('#modalContenido');
    cont.innerHTML = `
      <h2 id="modalTitulo">Reto de hoy</h2>
      <p class="vista-sub" style="margin-top:4px">5 preguntas para mantener el nivel.</p>
      <div class="runner">
        <div class="mazo-cab">
          <div class="barra"><i data-barra></i></div>
          <span class="contador" data-contador></span>
        </div>
        <div class="ficha" data-ficha></div>
        <div class="mazo-pie" data-pie></div>
      </div>`;
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
    crearRunner($('.runner', cont), lista, 'reto', finReto);
  }

  function finReto(m) {
    LS.guardar(CLAVE_RETO, { fecha: fechaLocal(), ok: m.ok, total: m.lista.length });
    actualizarRacha();
    const cont = $('#modalContenido');
    cont.innerHTML = `
      <h2 id="modalTitulo">Reto completado</h2>
      <div class="nota">${m.ok}/${m.lista.length}</div>
      <p class="vista-sub">Racha: ${rachaViva()} día(s). ${m.fallos.length ? 'Te queda(n) ' + m.fallos.length + ' por repasar.' : '¡Sin fallos!'}</p>
      ${m.fallos.length ? '<button class="btn btn-suave btn-ancho" data-accion="reintentar">Repetir las falladas</button>' : ''}
      <button class="btn btn-primario btn-ancho" data-accion="cerrar">Cerrar</button>`;
    pintarHome();
    pintarYo();
    cont._reintentar = () => empezarRunnerEnModal(mezclar(m.fallos));
  }

  function empezarRunnerEnModal(lista) {
    const cont = $('#modalContenido');
    cont.innerHTML = `
      <h2 id="modalTitulo">Repaso</h2>
      <div class="runner">
        <div class="mazo-cab">
          <div class="barra"><i data-barra></i></div>
          <span class="contador" data-contador></span>
        </div>
        <div class="ficha" data-ficha></div>
        <div class="mazo-pie" data-pie></div>
      </div>`;
    crearRunner($('.runner', cont), lista, 'reto', finReto);
  }

  /* ---------- progreso ---------- */
  function pintarYo() {
    const total = ACTIVAS.length;
    const dominadas = ACTIVAS.filter(p => nivel(p.id) >= 3).length;
    const enCurso = ACTIVAS.filter(p => { const n = nivel(p.id); return n > 0 && n < 3; }).length;

    $('#yoDominadas').textContent = dominadas;
    $('#yoTotal').textContent = total;
    $('#yoRacha').textContent = rachaViva();
    $('#yoBarra').style.width = total ? (dominadas / total * 100) + '%' : '0';

    const nota = $('#yoNota');
    if (dominadas === total && total) {
      nota.textContent = `Tienes las ${total} preguntas dominadas. Estás listo para la auditoría.`;
    } else if (dominadas === 0 && enCurso === 0) {
      nota.textContent = 'Empieza por el reto de hoy: 5 preguntas y 2 minutos.';
    } else {
      nota.textContent = `Te faltan ${total - dominadas} por dominar. ${enCurso} en aprendizaje.`;
    }

    const cont = $('#yoBloques');
    cont.innerHTML = BLOQUES.map(b => {
      const arr = ACTIVAS.filter(p => p.bloque === b);
      if (!arr.length) return '';
      const d = arr.filter(p => nivel(p.id) >= 3).length;
      return `<div class="pb">
        <div class="pb-top"><span class="pb-nombre">${esc(b)}</span><span class="pb-cuenta">${d}/${arr.length}</span></div>
        <div class="barra"><i style="width:${arr.length ? (d / arr.length * 100) : 0}%"></i></div>
      </div>`;
    }).join('');

    $('#yoVersion').textContent = 'v' + (DB.version || '1.0');
    $('#yoFecha').textContent = DB.actualizado || '';
  }

  /* ---------- voz ---------- */
  function initVoz() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = $('#btnMicro');
    if (!SR) return;
    btn.hidden = false;

    let rec;
    try { rec = new SR(); } catch (e) { return; }
    rec.lang = 'es-ES';
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let escuchando = false;
    rec.onstart = () => { escuchando = true; btn.classList.add('escuchando'); };
    rec.onend = () => { escuchando = false; btn.classList.remove('escuchando'); };
    rec.onerror = (e) => {
      escuchando = false;
      btn.classList.remove('escuchando');
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Permite el micrófono para buscar por voz');
      else if (e.error === 'no-speech') toast('No te he oído. Prueba otra vez');
      else toast('No se pudo usar el micrófono');
    };
    rec.onresult = (e) => {
      const texto = e.results[0][0].transcript;
      $('#q').value = texto;
      alBuscar();
      toast('Buscando: “' + texto + '”', 1600);
    };

    btn.addEventListener('click', () => {
      try {
        if (escuchando) rec.stop();
        else rec.start();
      } catch (e) {
        toast('El micrófono no está disponible');
      }
    });
  }

  /* ---------- modal: acciones ---------- */
  function initModal() {
    $('#modalContenido').addEventListener('click', (e) => {
      const b = e.target.closest('[data-accion]');
      if (!b) return;
      const a = b.dataset.accion;
      const cont = $('#modalContenido');

      if (a === 'detalle') {
        const d = $('[data-detalle]', cont);
        if (d) {
          d.hidden = !d.hidden;
          b.innerHTML = (d.hidden ? 'Ver detalle' : 'Ocultar detalle') +
            ' <svg class="ico" style="width:16px;height:16px"><use href="#i-chevron"/></svg>';
        }
      } else if ((a === 'si' || a === 'no') && b.closest('.acciones-ficha')) {
        const p = ACTIVAS.find(x => x.id === b.dataset.id);
        if (p) marcar(p.id, a === 'si');
        toast(a === 'si' ? '¡Bien! Suma una' : 'Anotado. La repasaremos');
        setTimeout(() => { cerrarModal(); pintarYo(); pintarHome(); }, 420);
      } else if (a === 'cerrar') {
        cerrarModal();
      } else if (a === 'reintentar' && typeof cont._reintentar === 'function') {
        const fn = cont._reintentar;
        fn();
      }
    });

    $$('[data-cerrar]').forEach(el => el.addEventListener('click', cerrarModal));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#modal').hidden) cerrarModal();
    });
  }

  /* ---------- info ---------- */
  function abrirInfo() {
    const cambios = (DB.changelog || []).map(c => `
      <div class="item">
        <strong>v${esc(c.version)} · ${esc(c.fecha)}</strong>
        ${esc(c.cambios)}
      </div>`).join('');

    $('#modalContenido').innerHTML = `
      <h2 id="modalTitulo">${esc(DB.titulo || 'Guía Dealer')}</h2>
      <p class="vista-sub">${esc(DB.subtitulo || '')}</p>
      <div class="panel" style="text-align:center">
        <div class="dato"><strong>${ACTIVAS.length}</strong><span>preguntas activas</span></div>
      </div>
      <h2 class="seccion-titulo">Versión</h2>
      <p class="vista-sub" style="margin:0">v${esc(DB.version || '1.0')} · actualizado el ${esc(DB.actualizado || '—')}</p>
      <h2 class="seccion-titulo">Novedades</h2>
      <div class="changelog">${cambios || '<div class="item">Sin cambios registrados.</div>'}</div>
      <h2 class="seccion-titulo">Fuentes</h2>
      <p class="vista-sub" style="margin:0">Contenido revisado contra la web oficial de DIGI y el Detalle de tarifas. Las respuestas de proceso interno están marcadas como tal.</p>
      <button class="btn btn-primario btn-ancho" data-accion="cerrar">Cerrar</button>`;
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  /* ---------- eventos ---------- */
  function initEventos() {
    $$('.tab').forEach(t => t.addEventListener('click', () => ir(t.dataset.vista)));

    $$('[data-ir]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.ir === 'reto') abrirReto();
      else ir(b.dataset.ir);
    }));

    const input = $('#q');
    input.addEventListener('input', () => {
      clearTimeout(aplazarBusqueda);
      aplazarBusqueda = setTimeout(alBuscar, 120);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { limpiarBusqueda(); input.blur(); }
    });

    $('#btnLimpiar').addEventListener('click', () => { limpiarBusqueda(); input.focus(); });

    $('#resultados').addEventListener('click', (e) => {
      if (e.target.closest('[data-quitar]')) { limpiarBusqueda(); return; }
      const card = e.target.closest('.resultado');
      if (!card) return;
      const p = ACTIVAS.find(x => x.id === card.dataset.id);
      if (p) abrirFicha(p);
    });

    $('#bloques').addEventListener('click', (e) => {
      const b = e.target.closest('[data-bloque]');
      if (b) verBloque(b.dataset.bloque);
    });

    $('#bloquesAprender').addEventListener('click', (e) => {
      const b = e.target.closest('[data-aprender]');
      if (b) {
        const lista = mezclar(ACTIVAS.filter(p => p.bloque === b.dataset.aprender));
        empezarAprender(lista);
      }
    });

    $('#aprenderTodo').addEventListener('click', () => empezarAprender(mezclar(ACTIVAS)));

    $('#aprenderMazo [data-salir]').addEventListener('click', () => {
      $('#aprenderMazo').hidden = true;
      $('#aprenderInicio').hidden = false;
    });
    $('#aprenderVolver').addEventListener('click', () => {
      $('#aprenderFin').hidden = true;
      $('#aprenderInicio').hidden = false;
    });

    $$('#examenInicio .opcion').forEach(b => b.addEventListener('click', () => {
      empezarExamen(Number(b.dataset.n) || 0);
    }));
    $('#examenMazo [data-salir]').addEventListener('click', () => {
      $('#examenMazo').hidden = true;
      $('#examenInicio').hidden = false;
    });
    $('#examenVolver').addEventListener('click', () => {
      $('#examenFin').hidden = true;
      $('#examenInicio').hidden = false;
    });

    $('#btnInfo').addEventListener('click', abrirInfo);

    $('#btnReset').addEventListener('click', () => {
      if (!confirm('¿Borrar todo tu progreso y tu racha? No se puede deshacer.')) return;
      progreso = {};
      racha = { ultima: '', dias: 0 };
      LS.guardar(CLAVE_PROGRESO, progreso);
      LS.guardar(CLAVE_RACHA, racha);
      LS.guardar(CLAVE_RETO, {});
      pintarYo();
      pintarHome();
      toast('Progreso borrado');
    });

    $('#btnKiosco').addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          toast('Modo kiosco activado');
        } else {
          await document.exitFullscreen();
        }
      } catch (e) {
        toast('Este navegador no permite pantalla completa');
      }
    });

    $('#btnInstalar').addEventListener('click', async () => {
      if (!promptInstalar) return;
      promptInstalar.prompt();
      await promptInstalar.userChoice;
      promptInstalar = null;
      $('#btnInstalar').hidden = true;
    });

    $('#btnActualizar').addEventListener('click', () => location.reload());
    $('#btnCerrarAviso').addEventListener('click', ocultarAvisoActualizacion);
    $('#btnBuscarActualizacion').addEventListener('click', () => comprobarActualizacion(true));

    $('#btnSugerencia').addEventListener('click', (e) => {
      e.preventDefault();
      const cuerpo = encodeURIComponent(
        `Versión: v${DB.version || '1.0'} (${DB.actualizado || ''})\n\n` +
        `Qué quiero cambiar:\n\n\n` +
        `Pregunta afectada (si aplica):\n`
      );
      window.location.href = `mailto:?subject=${encodeURIComponent('Guía Dealer · sugerencia')}&body=${cuerpo}`;
    });
  }

  /* ---------- actualizaciones ---------- */
  let regSW = null;
  let teniaControlador = false;
  let ultimaComprobacion = 0;
  let avisoActualizacionVisible = false;

  function mostrarAvisoActualizacion() {
    if (avisoActualizacionVisible) return;
    avisoActualizacionVisible = true;
    const el = $('#avisoActualizacion');
    if (el) el.hidden = false;
  }

  function ocultarAvisoActualizacion() {
    avisoActualizacionVisible = false;
    const el = $('#avisoActualizacion');
    if (el) el.hidden = true;
  }

  async function comprobarActualizacion(manual) {
    if (!regSW) {
      if (manual) toast('La app no está instalada como aplicación');
      return;
    }
    const ahora = Date.now();
    if (!manual && ahora - ultimaComprobacion < 5 * 60 * 1000) return;
    ultimaComprobacion = ahora;
    try { await regSW.update(); } catch (e) { /* sin conexión */ }
    if (manual) {
      if (regSW.installing || regSW.waiting) mostrarAvisoActualizacion();
      else toast('Ya tienes la última versión');
    }
  }

  /* ---------- PWA ---------- */
  function initPWA() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      teniaControlador = !!navigator.serviceWorker.controller;

      navigator.serviceWorker.register('sw.js').then((reg) => {
        regSW = reg;

        reg.addEventListener('updatefound', () => {
          const nuevo = reg.installing;
          if (!nuevo) return;
          nuevo.addEventListener('statechange', () => {
            if (nuevo.state === 'installed' && navigator.serviceWorker.controller) {
              mostrarAvisoActualizacion();
            }
          });
        });

        // Si al abrir la app ya hay una versión esperando, avisar.
        if (reg.waiting && navigator.serviceWorker.controller) {
          mostrarAvisoActualizacion();
        }
      }).catch(() => {});

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (teniaControlador) mostrarAvisoActualizacion();
      });

      // Al volver a la app (móvil en segundo plano), comprobar si hay versión nueva.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') comprobarActualizacion(false);
      });
      window.addEventListener('focus', () => comprobarActualizacion(false));
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      promptInstalar = e;
      $('#btnInstalar').hidden = false;
    });
  }

  /* ---------- arranque ---------- */
  function init() {
    $('#titulo').textContent = DB.titulo || 'Guía Dealer';
    $('#version').textContent = 'v' + (DB.version || '1.0');
    $('#fecha').textContent = DB.actualizado || '';

    const chips = $('#chips');
    chips.innerHTML = CHIPS.map(c => `<button class="chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('');
    chips.addEventListener('click', (e) => {
      const c = e.target.closest('[data-chip]');
      if (!c) return;
      const activo = c.classList.contains('activo');
      $$('#chips .chip').forEach(x => x.classList.remove('activo'));
      if (activo) {
        limpiarBusqueda();
        return;
      }
      c.classList.add('activo');
      $('#q').value = c.dataset.chip;
      alBuscar();
    });

    if (!ACTIVAS.length) {
      $('#resultados').hidden = false;
      $('#resultados').innerHTML = '<div class="vacio"><strong>No hay contenido cargado</strong>Revisa datos/preguntas.js</div>';
    }

    pintarHome();
    pintarBloquesAprender();
    pintarYo();
    initVoz();
    initModal();
    initEventos();
    initPWA();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
