/*!
 * app.js — El Periódico de Kanto
 * Carga noticias.json, pinta el diario, filtra, abre la vista de lectura
 * y gestiona la mesa de redacción (simulador de avisos).
 * Requiere redactor.js cargado antes.
 */
(function () {
  'use strict';

  var R = window.Redactor;
  var LS_BORRADORES = 'kanto.borradores';
  var LS_CONFIG = 'kanto.config';
  var REFRESCO_MS = 2 * 60 * 1000;

  // Respaldo si se abre con file:// (sin servidor) o si noticias.json falla.
  var AVISOS_RESPALDO = [
    { texto_crudo: '¡Victoria 4-0 contra Team Rocket FC con «Tormenta de Fuego»!', capturado: '2026-12-08T20:15:00Z', jornada: 7, via: 'respaldo' },
    { texto_crudo: '¡Has fichado a Charizard!', capturado: '2026-12-08T18:02:00Z', jornada: 7, via: 'respaldo' },
    { texto_crudo: 'Pikachu marca con Rayo Trueno en el minuto 89', capturado: '2026-12-07T21:40:00Z', jornada: 6, via: 'respaldo' },
    { texto_crudo: 'Snorlax se ha lesionado: estará de baja 2 jornadas', capturado: '2026-12-07T19:10:00Z', jornada: 6, via: 'respaldo' },
    { texto_crudo: 'Has abierto un sobre legendario: ¡Mewtwo!', capturado: '2026-12-06T17:30:00Z', jornada: 6, via: 'respaldo' },
    { texto_crudo: 'Empate 1-1 ante Gimnasio Celeste', capturado: '2026-12-05T20:00:00Z', jornada: 5, via: 'respaldo' }
  ];

  var EJEMPLOS = [
    '¡Has fichado a Charizard!',
    'Victoria 3-1 con Tormenta de Fuego',
    'Derrota 0-2 contra Liga Añil',
    'Squirtle ha evolucionado a Wartortle',
    'Gengar se ha lesionado: baja de 3 semanas',
    'Racha de 5 victorias seguidas: ¡líderes de la liga!',
    'Has abierto un sobre: Pikachu variocolor',
    'Alerta de mercado: Garchomp en oferta por 12.000 Pokédólares',
    'Lucario sube al nivel 25'
  ];

  var estado = {
    publicadas: [],
    borradores: leerJSON(LS_BORRADORES, []),
    filtro: 'todas',
    busqueda: '',
    actualizado: null,
    origen: 'servidor'
  };

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  /* ------------------------------------------------------------------ */
  /*  Utilidades                                                         */
  /* ------------------------------------------------------------------ */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function leerJSON(clave, defecto) {
    try { var v = JSON.parse(localStorage.getItem(clave)); return v == null ? defecto : v; }
    catch (e) { return defecto; }
  }
  function guardarJSON(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* modo privado */ }
  }

  var fmtLarga = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  var fmtCorta = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function fechaCorta(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : fmtCorta.format(d);
  }

  function cuerpoParrafos(n) {
    if (Array.isArray(n.cuerpo)) return n.cuerpo;
    return String(n.cuerpo || '').split(/\n{2,}/).filter(Boolean);
  }

  function tipoInfo(clave) {
    return R.TIPOS[clave] || R.TIPOS.normal;
  }
  function seccionInfo(clave) {
    return R.SECCIONES[clave] || R.SECCIONES.cronicas;
  }

  function todas() {
    var mapa = {};
    estado.publicadas.concat(estado.borradores).forEach(function (n) {
      if (n && n.id && !mapa[n.id]) mapa[n.id] = n;
    });
    return Object.keys(mapa).map(function (k) { return mapa[k]; })
      .sort(function (a, b) { return new Date(b.fecha) - new Date(a.fecha); });
  }

  function esBorrador(n) {
    return estado.borradores.some(function (b) { return b.id === n.id; }) &&
      !estado.publicadas.some(function (p) { return p.id === n.id; });
  }

  function jornadaActual(lista) {
    return (lista || todas()).reduce(function (m, n) { return Math.max(m, +n.jornada || 0); }, 0) || 1;
  }

  /* ------------------------------------------------------------------ */
  /*  Carga                                                              */
  /* ------------------------------------------------------------------ */

  function cargar() {
    var url = 'noticias.json?t=' + Date.now();
    return fetch(url, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (datos) {
        var lista = Array.isArray(datos) ? datos : (datos.noticias || []);
        estado.publicadas = lista.filter(valida);
        estado.actualizado = datos.actualizado || null;
        estado.origen = 'servidor';
      })
      .catch(function (err) {
        console.warn('[Kanto] No se pudo leer noticias.json, uso el respaldo local:', err.message);
        if (!estado.publicadas.length) {
          estado.publicadas = AVISOS_RESPALDO.map(function (a) { return R.redactar(a); });
          estado.origen = 'respaldo';
        }
      })
      .then(pintar);
  }

  function valida(n) {
    return n && typeof n === 'object' && n.id && n.titular && n.fecha;
  }

  /* ------------------------------------------------------------------ */
  /*  Pintado                                                            */
  /* ------------------------------------------------------------------ */

  function filtradas() {
    var q = R.normalizar(estado.busqueda.trim());
    return todas().filter(function (n) {
      if (estado.filtro !== 'todas') {
        if (estado.filtro === 'portada') {
          if (n.seccion !== 'portada' && n.urgencia !== 'alta') return false;
        } else if (n.seccion !== estado.filtro) return false;
      }
      if (!q) return true;
      var pajar = R.normalizar([
        n.titular, n.subtitulo, cuerpoParrafos(n).join(' '), n.pokemon_protagonista,
        tipoInfo(n.tipo_elemental).nombre, n.supertecnica, n.rival, seccionInfo(n.seccion).nombre,
        (n.etiquetas || []).join(' ')
      ].join(' '));
      return q.split(/\s+/).every(function (t) { return pajar.indexOf(t) !== -1; });
    });
  }

  function pintar() {
    var lista = filtradas();
    var total = todas();

    $('#estado-carga').hidden = true;

    // Cabecera
    $('#fecha-edicion').textContent = capital(fmtLarga.format(new Date()));
    $('#numero-edicion').textContent = 'Edición nº ' + (total.length ? total.length : 1);
    $('#jornada-actual').textContent = 'Jornada ' + jornadaActual(total);
    $('#actualizado').textContent = estado.origen === 'respaldo'
      ? 'Edición de respaldo (sin conexión con noticias.json)'
      : 'Última actualización: ' + (estado.actualizado ? fechaCorta(estado.actualizado) : '—');

    // Portada: la más reciente de urgencia alta o sección portada; si no, la más reciente.
    var destacada = lista.filter(function (n) { return n.urgencia === 'alta' || n.seccion === 'portada'; })[0] || lista[0];
    var resto = lista.filter(function (n) { return n !== destacada; });

    $('#portada').innerHTML = destacada ? htmlPortada(destacada) : '';
    $('#columnas').innerHTML = resto.map(htmlTarjeta).join('');
    $('#sin-resultados').hidden = lista.length > 0;

    pintarTeletipo(total);
    pintarLateral(total);
  }

  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function htmlEtiquetas(n) {
    var t = tipoInfo(n.tipo_elemental);
    return '<div class="meta">' +
      '<span class="etiqueta etiqueta--' + esc(n.seccion) + '">' + esc(seccionInfo(n.seccion).nombre) + '</span>' +
      '<span class="tipo" style="--tipo:' + t.color + '">' + esc(t.nombre) + '</span>' +
      (n.urgencia === 'alta' ? '<span class="urgente">● Urgente</span>' : '') +
      (esBorrador(n) ? '<span class="borrador">Borrador local</span>' : '') +
      '<span class="meta__fecha">J' + esc(n.jornada) + ' · ' + esc(fechaCorta(n.fecha)) + '</span>' +
      '</div>';
  }

  var ROTULO_EVENTO = {
    racha: 'Racha', resultado: 'Crónica', fichaje: 'Fichaje', sobre: 'Sobres', mercado: 'Mercado',
    lesion: 'Parte médico', evolucion: 'Evolución', nivel: 'Nivel', gol_supertecnica: 'Golazo', otro: 'Última hora'
  };
  var COLOR_SECCION = {
    portada: '#c8102e', mercado: '#b8860b', cronicas: '#2a4b8d', supertecnicas: '#6b3fa0', vestuario: '#2e7d5b'
  };

  function htmlFoto(n) {
    var t = tipoInfo(n.tipo_elemental);
    // Con tipo Normal (gris) la "foto" toma el color de la sección, que luce más.
    var color = n.tipo_elemental === 'normal' ? (COLOR_SECCION[n.seccion] || t.color) : t.color;
    var nombre = n.pokemon_protagonista || n.supertecnica || ROTULO_EVENTO[n.tipo_evento] || seccionInfo(n.seccion).corto;
    return '<figure class="foto" style="--tipo:' + color + '" aria-hidden="true">' +
      (n.marcador ? '<span class="foto__dato">' + esc(n.marcador) + '</span>' : '') +
      '<span class="foto__nombre">' + esc(nombre) + '</span>' +
      '<figcaption class="foto__pie">' + esc(pieDeFoto(n)) + '</figcaption>' +
      '</figure>';
  }

  function pieDeFoto(n) {
    var quien = n.pokemon_protagonista || 'El equipo';
    switch (n.tipo_evento) {
      case 'resultado': return quien + ', durante el encuentro' + (n.rival ? ' ante ' + n.rival : '') + '. Foto: Archivo PK';
      case 'fichaje': return quien + ' posa con la camiseta del club en su presentación. Foto: Archivo PK';
      case 'lesion': return quien + ', a su llegada a la enfermería. Foto: Archivo PK';
      case 'evolucion': return 'Primera imagen de ' + quien + ' tras su evolución. Foto: Archivo PK';
      case 'gol_supertecnica': return 'Secuencia de «' + (n.supertecnica || 'la supertécnica') + '». Foto: Archivo PK';
      default: return quien + ' en la ciudad deportiva. Foto: Archivo PK';
    }
  }

  function htmlPortada(n) {
    var p = cuerpoParrafos(n).slice(0, 2);
    return '<article class="portada__noticia" tabindex="0" data-id="' + esc(n.id) + '">' +
      '<div>' +
        htmlEtiquetas(n) +
        '<h2 class="portada__titular">' + esc(n.titular) + '</h2>' +
        '<p class="portada__subtitulo">' + esc(n.subtitulo) + '</p>' +
        '<div class="portada__entradilla">' + p.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>' +
        '<p class="firma">' + esc(n.firma || 'Redacción') + ' · Sigue leyendo →</p>' +
      '</div>' +
      htmlFoto(n) +
    '</article>';
  }

  function htmlTarjeta(n) {
    var extracto = cuerpoParrafos(n)[0] || '';
    if (extracto.length > 170) extracto = extracto.slice(0, 167).replace(/\s+\S*$/, '') + '…';
    return '<article class="tarjeta tarjeta--' + esc(n.seccion) + (n.urgencia === 'alta' ? ' tarjeta--alta' : '') +
      '" tabindex="0" data-id="' + esc(n.id) + '">' +
      htmlEtiquetas(n) +
      (n.marcador ? '<span class="tarjeta__marcador">' + esc(n.marcador) + '</span>' : '') +
      '<h3 class="tarjeta__titular">' + esc(n.titular) + '</h3>' +
      '<p class="tarjeta__subtitulo">' + esc(n.subtitulo) + '</p>' +
      '<p class="tarjeta__extracto">' + esc(extracto) + '</p>' +
      '<div class="tarjeta__pie"><span class="firma">' + esc(n.firma || 'Redacción') + '</span></div>' +
    '</article>';
  }

  function htmlArticulo(n, conAcciones) {
    var t = tipoInfo(n.tipo_elemental);
    var crudo = n.fuente && n.fuente.texto_crudo;
    var filas = [
      ['Sección', seccionInfo(n.seccion).nombre],
      ['Jornada', n.jornada],
      ['Protagonista', n.pokemon_protagonista],
      ['Tipo', t.nombre],
      ['Marcador', n.marcador],
      ['Rival', n.rival],
      ['Supertécnica', n.supertecnica],
      ['Urgencia', n.urgencia],
      ['Vía', n.fuente && n.fuente.via]
    ].filter(function (f) { return f[1] != null && f[1] !== ''; });

    return htmlEtiquetas(n) +
      '<h2 class="lector__titular" id="lector-titular">' + esc(n.titular) + '</h2>' +
      '<p class="lector__subtitulo">' + esc(n.subtitulo) + '</p>' +
      htmlFoto(n) +
      '<div class="lector__cuerpo">' + cuerpoParrafos(n).map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>' +
      '<p class="firma">' + esc(n.firma || 'Redacción') + ' · ' + esc(fechaCorta(n.fecha)) + '</p>' +
      '<aside class="ficha"><h3>Ficha técnica del aviso</h3><dl>' +
        filas.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('') +
      '</dl>' + (crudo ? '<blockquote>Aviso original: «' + esc(crudo) + '»</blockquote>' : '') + '</aside>' +
      (conAcciones && esBorrador(n)
        ? '<div class="lector__acciones"><button class="boton boton--claro" data-borrar="' + esc(n.id) + '">Retirar borrador</button></div>'
        : '');
  }

  function pintarTeletipo(lista) {
    var ult = lista.slice(0, 8);
    var html = ult.map(function (n) {
      return '<button data-id="' + esc(n.id) + '">' + esc(n.titular) + '</button>';
    }).join('');
    $('#teletipo').innerHTML = html || '<span>Sin novedades en el frente</span>';
  }

  function pintarLateral(lista) {
    // Tipos en forma: recuento por tipo elemental
    var cuenta = {};
    lista.forEach(function (n) { cuenta[n.tipo_elemental] = (cuenta[n.tipo_elemental] || 0) + 1; });
    var orden = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; }).slice(0, 6);
    var max = orden.length ? cuenta[orden[0]] : 1;
    $('#tipos-forma').innerHTML = orden.map(function (k) {
      var t = tipoInfo(k);
      return '<li><span class="tipo" style="--tipo:' + t.color + '">' + esc(t.nombre) + '</span>' +
        '<span class="barra"><span style="width:' + Math.round(cuenta[k] / max * 100) + '%;--tipo:' + t.color + '"></span></span>' +
        '<span>' + cuenta[k] + '</span></li>';
    }).join('') || '<li>Sin datos todavía</li>';

    var breves = lista.filter(function (n) { return n.seccion === 'vestuario' || n.seccion === 'mercado'; }).slice(0, 5);
    $('#breves').innerHTML = breves.map(function (n) {
      return '<li><button data-id="' + esc(n.id) + '">' + esc(n.titular) + '</button>' +
        '<time datetime="' + esc(n.fecha) + '">' + esc(fechaCorta(n.fecha)) + '</time></li>';
    }).join('') || '<li>Vestuario tranquilo.</li>';
  }

  /* ------------------------------------------------------------------ */
  /*  Lector                                                             */
  /* ------------------------------------------------------------------ */

  var lector = $('#lector');

  function abrirNoticia(id, sinHash) {
    var n = todas().filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    $('#lector-articulo').innerHTML = htmlArticulo(n, true);
    if (!lector.open) lector.showModal();
    lector.scrollTop = 0;
    if (!sinHash) history.replaceState(null, '', '#n/' + encodeURIComponent(id));
  }

  function limpiarHash() {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  /* ------------------------------------------------------------------ */
  /*  Redacción                                                          */
  /* ------------------------------------------------------------------ */

  var redaccion = $('#redaccion');
  var cfg = leerJSON(LS_CONFIG, {});
  if (!cfg.periodico) cfg.periodico = location.origin + location.pathname.replace(/index\.html$/, '');

  function construirEvento() {
    var texto = $('#aviso').value.trim();
    if (!texto) return null;
    var ev = {
      version: 1,
      origen: 'pokesoccer.com',
      via: $('#aviso-via').value,
      capturado: new Date().toISOString(),
      texto_crudo: texto,
      jornada: parseInt($('#aviso-jornada').value, 10) || null
    };
    if (cfg.clave) ev.clave = cfg.clave;
    return ev;
  }

  var ultimoEvento = null, ultimaNoticia = null;

  function previsualizar() {
    var ev = construirEvento();
    var caja = $('#vista-previa');
    if (!ev) {
      ultimoEvento = ultimaNoticia = null;
      caja.innerHTML = '<p class="vista-previa__vacia">Escribe un aviso para ver la noticia maquetada.</p>';
      return;
    }
    try {
      ultimoEvento = ev;
      ultimaNoticia = R.redactar(ev, { jornadaPorDefecto: jornadaActual() });
      caja.innerHTML = htmlArticulo(ultimaNoticia, false);
    } catch (e) {
      caja.innerHTML = '<p class="estado estado--error">' + esc(e.message) + '</p>';
    }
  }

  function avisar(msg, tipo) {
    var el = $('#estado-redaccion');
    el.textContent = msg;
    el.className = 'estado' + (tipo ? ' estado--' + tipo : '');
  }

  function abrirRedaccion(textoInicial) {
    $('#aviso-jornada').value = jornadaActual();
    if (textoInicial) $('#aviso').value = textoInicial;
    $('#cfg-webhook').value = cfg.webhook || '';
    $('#cfg-clave').value = cfg.clave || '';
    $('#cfg-periodico').value = cfg.periodico || '';
    actualizarBookmarklet();
    previsualizar();
    avisar('');
    if (!redaccion.open) redaccion.showModal();
    $('#aviso').focus();
  }

  function guardarLocal() {
    previsualizar();
    if (!ultimaNoticia) return avisar('Escribe primero un aviso.', 'error');
    estado.borradores = [ultimaNoticia].concat(estado.borradores.filter(function (b) { return b.id !== ultimaNoticia.id; })).slice(0, 50);
    guardarJSON(LS_BORRADORES, estado.borradores);
    pintar();
    avisar('Publicada en este navegador como borrador local. Solo la ves tú.', 'ok');
  }

  function enviarArtifex() {
    previsualizar();
    if (!ultimoEvento) return avisar('Escribe primero un aviso.', 'error');
    if (!cfg.webhook) {
      $('.config').open = true;
      return avisar('Configura antes la URL del webhook de Artifex.', 'error');
    }
    var boton = $('#btn-enviar');
    boton.disabled = true;
    avisar('Enviando a Artifex…');
    var cuerpo = JSON.stringify(ultimoEvento);

    fetch(cfg.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo })
      .then(function (r) {
        if (!r.ok) throw new Error('El webhook respondió ' + r.status);
        avisar('¡Enviado! En 1–2 minutos aparecerá publicada en el periódico.', 'ok');
      })
      .catch(function (err) {
        // Si el webhook no admite CORS, reintenta sin leer la respuesta.
        if (err instanceof TypeError) {
          return fetch(cfg.webhook, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: cuerpo })
            .then(function () { avisar('Enviado (sin confirmación: el webhook no admite CORS). Revisa Artifex si no aparece.', 'ok'); });
        }
        throw err;
      })
      .catch(function (err) { avisar('No se pudo enviar: ' + err.message, 'error'); })
      .then(function () { boton.disabled = false; });
  }

  function copiarEvento() {
    previsualizar();
    if (!ultimoEvento) return avisar('Escribe primero un aviso.', 'error');
    var txt = JSON.stringify(ultimoEvento, null, 2);
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(function () { avisar('JSON del evento copiado al portapapeles.', 'ok'); })
      .catch(function () { window.prompt('Copia el JSON del evento:', txt); });
  }

  function guardarConfig() {
    cfg.webhook = $('#cfg-webhook').value.trim();
    cfg.clave = $('#cfg-clave').value.trim();
    cfg.periodico = $('#cfg-periodico').value.trim() || cfg.periodico;
    guardarJSON(LS_CONFIG, cfg);
    actualizarBookmarklet();
    previsualizar();
    avisar('Configuración guardada en este navegador.', 'ok');
  }

  /* Bookmarklet generado con tu configuración ------------------------ */
  function codigoBookmarklet(c) {
    var fuente = '(function(){' +
      'var W=' + JSON.stringify(c.webhook || '') + ',P=' + JSON.stringify(c.periodico || '') + ',K=' + JSON.stringify(c.clave || '') + ';' +
      'function vis(e){var r=e.getBoundingClientRect();return r.width>0&&r.height>0}' +
      'var t=String(window.getSelection()||"").trim();' +
      'if(!t){var s=document.querySelectorAll("[role=alert],[role=status],[aria-live],.toast,.Toastify__toast,.notification,.snackbar,.swal2-popup,[class*=toast],[class*=notif],[class*=Notif],[class*=alert],[class*=modal]");' +
      'for(var i=s.length-1;i>=0;i--){var x=(s[i].innerText||"").trim();if(x&&x.length<400&&vis(s[i])){t=x;break}}}' +
      't=prompt("Aviso para El Periódico de Kanto (puedes editarlo):",t.replace(/\\s+/g," "));' +
      'if(!t)return;' +
      'function abrir(){window.open(P+"#redaccion="+encodeURIComponent(t),"_blank")}' +
      'if(!W){abrir();return}' +
      'var ev={version:1,origen:location.hostname,via:"bookmarklet",capturado:new Date().toISOString(),texto_crudo:t,jornada:null,url:location.origin+location.pathname};' +
      'if(K)ev.clave=K;' +
      'fetch(W,{method:"POST",mode:"no-cors",headers:{"Content-Type":"text/plain"},body:JSON.stringify(ev)})' +
      '.then(function(){alert("📰 Aviso enviado a la redacción de Kanto")})' +
      '.catch(function(){abrir()})' +
      '})();';
    return 'javascript:' + encodeURIComponent(fuente);
  }

  function actualizarBookmarklet() {
    var a = $('#bookmarklet');
    a.href = codigoBookmarklet(cfg);
  }

  /* ------------------------------------------------------------------ */
  /*  Eventos                                                            */
  /* ------------------------------------------------------------------ */

  function iniciarEventos() {
    // Filtros
    $$('.seccion-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        estado.filtro = b.getAttribute('data-filtro');
        $$('.seccion-btn').forEach(function (x) {
          var on = x === b;
          x.classList.toggle('activo', on);
          x.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        pintar();
      });
    });

    var t;
    $('#buscador').addEventListener('input', function (e) {
      clearTimeout(t);
      t = setTimeout(function () { estado.busqueda = e.target.value; pintar(); }, 120);
    });

    // Abrir noticias (delegación)
    document.addEventListener('click', function (e) {
      var abrir = e.target.closest('[data-abrir-redaccion]');
      if (abrir) { abrirRedaccion(); return; }

      var borrar = e.target.closest('[data-borrar]');
      if (borrar) {
        var id = borrar.getAttribute('data-borrar');
        estado.borradores = estado.borradores.filter(function (b) { return b.id !== id; });
        guardarJSON(LS_BORRADORES, estado.borradores);
        lector.close();
        pintar();
        return;
      }

      if (e.target.closest('dialog')) return;
      var item = e.target.closest('[data-id]');
      if (item) abrirNoticia(item.getAttribute('data-id'));
    });

    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('article[data-id]')) {
        e.preventDefault();
        abrirNoticia(e.target.getAttribute('data-id'));
      }
    });

    // Cerrar diálogos (botón ×, clic fuera)
    [lector, redaccion].forEach(function (d) {
      d.addEventListener('click', function (e) {
        if (e.target === d || e.target.closest('[data-cerrar]')) d.close();
      });
      d.addEventListener('close', limpiarHash);
    });

    // Redacción
    var tp;
    $('#aviso').addEventListener('input', function () { clearTimeout(tp); tp = setTimeout(previsualizar, 150); });
    $('#aviso-jornada').addEventListener('input', previsualizar);
    $('#aviso-via').addEventListener('change', previsualizar);
    $('#btn-guardar-local').addEventListener('click', guardarLocal);
    $('#btn-enviar').addEventListener('click', enviarArtifex);
    $('#btn-copiar').addEventListener('click', copiarEvento);
    $('#btn-guardar-cfg').addEventListener('click', guardarConfig);
    $('#bookmarklet').addEventListener('click', function (e) {
      e.preventDefault();
      avisar('No lo pulses aquí: arrástralo a la barra de marcadores y úsalo en pokesoccer.com.', 'error');
    });

    $('#ejemplos').innerHTML = EJEMPLOS.map(function (x) {
      return '<button type="button">' + esc(x) + '</button>';
    }).join('');
    $('#ejemplos').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      $('#aviso').value = b.textContent;
      previsualizar();
    });

    window.addEventListener('hashchange', leerHash);
  }

  // #n/<id>  → abre noticia ; #redaccion=<texto> → abre la redacción con el aviso
  function leerHash() {
    var h = location.hash.slice(1);
    if (!h) return;
    if (h.indexOf('n/') === 0) abrirNoticia(decodeURIComponent(h.slice(2)), true);
    else if (h.indexOf('redaccion') === 0) {
      var texto = h.indexOf('=') !== -1 ? decodeURIComponent(h.slice(h.indexOf('=') + 1)) : '';
      abrirRedaccion(texto);
    }
  }

  /* ------------------------------------------------------------------ */

  iniciarEventos();
  cargar().then(leerHash);
  setInterval(function () {
    if (!document.hidden && estado.origen === 'servidor') cargar();
  }, REFRESCO_MS);
})();
