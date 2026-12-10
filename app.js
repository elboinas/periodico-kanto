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

  var P = window.KantoPartida;

  var estado = {
    partida: null,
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
    if (estado.partida && estado.partida.jornada) return estado.partida.jornada;
    return (lista || todas()).reduce(function (m, n) { return Math.max(m, +n.jornada || 0); }, 0) || 1;
  }

  /* ------------------------------------------------------------------ */
  /*  Carga                                                              */
  /* ------------------------------------------------------------------ */

  function cargar() {
    return Promise.all([cargarPartida(), cargarNoticias()]).then(function () {
      if (esCopiaNueva()) {
        // Copia recién creada desde la plantilla: no mostramos la partida de otra persona
        estado.partida = { ejemplo: true, club: { nombre: 'Tu club' }, temporada: 1, jornada: 0, clasificacion: {}, liga: { tabla: [], equipos: [] }, fichajes: [], aficion: { mensajes: [] } };
        estado.publicadas = [bienvenida()];
      }
    }).then(pintar);
  }

  // partida.json guarda en "repo" de quién es. Si esta web está en otro repositorio de GitHub,
  // es una copia de la plantilla que aún no ha recibido su primera partida.
  function esCopiaNueva() {
    var p = estado.partida;
    if (!p || !p.repo || !/\.github\.io$/.test(location.hostname)) return false;
    return String(p.repo).toLowerCase() !== repoDeLaWeb().toLowerCase();
  }

  function bienvenida() {
    var repo = repoDeLaWeb();
    return {
      id: 'nk-bienvenida', fecha: new Date().toISOString(), jornada: 1, seccion: 'portada', urgencia: 'alta',
      tipo_evento: 'otro', tipo_elemental: 'normal', formato: 'flash', antetitulo: 'Primera edición',
      titular: '¡Tu periódico ya está en marcha!',
      subtitulo: 'Falta un paso: conectar tu partida de PokéSoccer para que empiece a escribir sobre tu club.',
      cuerpo: [
        'Esta web es tu copia de El Periódico de Kanto. En cuanto juegues con el script instalado, esta portada se sustituirá por las noticias de tu temporada.',
        '1. Instala la extensión Tampermonkey en tu navegador y activa «Permitir scripts de usuario» en los detalles de la extensión.',
        '2. Abre ' + location.origin + location.pathname.replace(/[^/]*$/, '') + 'herramientas/pokesoccer-kanto.user.js y pulsa «Instalar».',
        '3. Crea un token de GitHub (fine-grained) solo para el repositorio ' + repo + ', con permiso «Contents: Read and write».',
        '4. En pokesoccer.com, abre el menú de Tampermonkey → «Kanto: pegar token de GitHub» y pégalo.',
        'La guía completa, con capturas, está en el README del repositorio.'
      ],
      etiquetas: ['Bienvenida'], firma: 'La Redacción',
      fuente: { origen: 'plantilla', via: 'plantilla', texto_crudo: '' }
    };
  }

  function cargarPartida() {
    return fetch('partida.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (p) { estado.partida = p; })
      .catch(function (err) { console.warn('[Kanto] Sin partida.json:', err.message); });
  }

  function cargarNoticias() {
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
      });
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
    var pt = estado.partida;
    $('#jornada-actual').textContent = 'Temporada ' + ((pt && pt.temporada) || 1) + ' · Jornada ' + jornadaActual(total);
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
    pintarPartida();
  }

  /* Datos vivos de la partida (partida.json) -------------------------- */
  var LETRA = { V: 'victoria', E: 'empate', D: 'derrota' };

  function pintarPartida() {
    var p = estado.partida;
    $('#mi-club').hidden = !p;
    $('#aviso-ejemplo').hidden = !(p && p.ejemplo);
    if (!p) return;

    var club = (p.club && p.club.nombre) || 'Mi club';
    var c = p.clasificacion || {};
    var r = p.racha || {};
    var u = p.ultimo_partido;

    $('#oreja-club').textContent = club;
    $('#oreja-manager').textContent = p.club && p.club.manager ? 'Míster: ' + p.club.manager : 'Pueblo Paleta';
    $('#oreja-posicion').textContent = c.posicion ? c.posicion + 'º · ' + c.puntos + ' pts' : 'Pretemporada';
    $('#oreja-racha').textContent = textoRacha(r) || 'Césped en perfecto estado';
    $('#mi-club-titulo').textContent = club;

    $('#franja-marcador').textContent = u ? 'Último: ' + u.marcador + (u.rival ? ' vs ' + u.rival : '') : 'Sin partidos todavía';
    $('#franja-marcador').previousElementSibling.hidden = false;

    $('#ultimo-partido').innerHTML = u
      ? '<p class="ultimo-partido__ante">Último partido · J' + esc(u.jornada) + '</p>' +
        '<p class="ultimo-partido__marcador ultimo-partido--' + esc(u.resultado) + '">' +
          '<span>' + esc(club) + '</span><strong>' + esc(u.marcador) + '</strong><span>' + esc(u.rival || 'Rival') + '</span></p>' +
        (u.supertecnica ? '<p class="ultimo-partido__tec">Supertécnica: «' + esc(u.supertecnica) + '»</p>' : '')
      : '<p class="ultimo-partido__ante">Aún no se ha jugado ningún partido.</p>';
    if (p.proximo_rival) $('#ultimo-partido').innerHTML += '<p class="ultimo-partido__prox">Próximo: <button data-buscar="' + esc(p.proximo_rival) + '">' + esc(p.proximo_rival) + '</button></p>';

    $('#racha').innerHTML = (r.ultimos || []).map(function (x) {
      return '<span class="racha__bola racha__bola--' + esc(x) + '" title="' + esc(LETRA[x] || '') + '">' + esc(x) + '</span>';
    }).join('') + (r.n >= 2 ? '<span class="racha__texto">' + esc(textoRacha(r)) + '</span>' : '');

    pintarMesa(p, club);
    pintarGrada(p);

    $('#enfermeria').innerHTML = (p.enfermeria || []).map(function (x) {
      return '<li><span class="cruz" aria-hidden="true">✚</span><button data-buscar="' + esc(x.nombre) + '">' + esc(x.nombre) + '</button>' +
        (x.jornadas ? ' · ' + x.jornadas + ' jornada' + (x.jornadas > 1 ? 's' : '') : '') + '</li>';
    }).join('') || '<li>Enfermería vacía. Todos disponibles.</li>';

    $('#plantilla').innerHTML = (p.plantilla || []).map(function (j) {
      return '<li class="' + (j.estado === 'lesionado' ? 'plantilla--baja' : '') + (j.titular ? '' : ' plantilla--suplente') + '">' +
        '<span class="plantilla__pos">' + esc(j.posicion || '—') + '</span>' +
        '<button data-buscar="' + esc(j.nombre) + '">' + esc(j.nombre) + (j.shiny ? ' ✦' : '') + '</button>' +
        '<span class="plantilla__media">' + esc(j.media || '') + '</span></li>';
    }).join('') || '<li>Plantilla sin sincronizar.</li>';

    $('#tramas').innerHTML = (p.tramas || []).filter(function (t) { return t.estado !== 'cerrada'; }).map(function (t) {
      return '<li>' + esc(t.texto) + '</li>';
    }).join('') || '<li>Sin tramas abiertas.</li>';

    // Sugerencias del buscador: plantilla + todos los equipos de la liga
    var nombres = (p.plantilla || []).map(function (j) { return j.nombre; })
      .concat(((p.liga && p.liga.tabla) || []).filter(function (f) { return !f.yo; }).map(function (f) { return f.equipo; }))
      .concat((p.rivales_directos || []).map(function (f) { return f.equipo; }))
      .concat(p.proximo_rival ? [p.proximo_rival] : []);
    $('#sugerencias').innerHTML = nombres.filter(function (n, i) { return n && nombres.indexOf(n) === i; })
      .map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
  }

  /* Mesa de datos: clasificación completa, resultados de la jornada y fichajes */
  var filtroFichajes = 'propios';

  function botonEquipo(nombre, yo) {
    return yo ? '<strong>' + esc(nombre) + '</strong>' : '<button data-buscar="' + esc(nombre) + '">' + esc(nombre) + '</button>';
  }

  function pintarMesa(p, club) {
    var liga = p.liga || {};
    var tabla = liga.tabla || [];
    var colores = {};
    (liga.equipos || []).forEach(function (e) { colores[e.nombre] = e.color; });
    var n = tabla.length;
    var jugadas = tabla.reduce(function (m, f) { return Math.max(m, f.pj || 0); }, 0);
    $('#tabla-jornada').textContent = jugadas ? 'tras la jornada ' + jugadas : 'pretemporada';

    $('#tabla-liga tbody').innerHTML = tabla.map(function (f) {
      var zona = f.pos <= 3 ? ' tabla-liga--alta' : f.pos > n - 3 ? ' tabla-liga--baja' : '';
      var color = colores[f.equipo] ? '<i class="escudo" style="background:' + esc(colores[f.equipo]) + '"></i>' : '';
      var dg = (f.dg > 0 ? '+' : '') + f.dg;
      return '<tr class="' + (f.yo ? 'tabla-liga--yo' : '') + zona + '">' +
        '<td>' + f.pos + '</td><td class="tabla-liga__equipo">' + color + botonEquipo(f.equipo, f.yo) + '</td>' +
        '<td>' + f.pj + '</td><td>' + f.pg + '</td><td>' + f.pe + '</td><td>' + f.pp + '</td>' +
        '<td>' + f.gf + '</td><td>' + f.gc + '</td><td>' + dg + '</td><td><strong>' + f.pts + '</strong></td>' +
        '<td class="tabla-liga__forma">' + (f.forma || []).map(function (x) {
          return '<span class="racha__bola racha__bola--' + esc(x) + '">' + esc(x) + '</span>';
        }).join('') + '</td></tr>';
    }).join('') || '<tr><td colspan="11">Sincroniza la partida para ver la clasificación.</td></tr>';

    // Resultados de la última jornada (todos los partidos: el nuestro y los demás)
    var res = liga.resultados;
    $('#resultados-titulo').textContent = res ? 'Resultados · Jornada ' + res.jornada : 'Resultados';
    $('#resultados').innerHTML = res ? res.partidos.map(function (m) {
      var nuestro = m.local === club || m.visitante === club;
      return '<li class="' + (nuestro ? 'resultados--nuestro' : '') + '">' + botonEquipo(m.local, m.local === club) +
        '<span class="resultados__marcador">' + m.goles_local + '–' + m.goles_visitante + '</span>' +
        botonEquipo(m.visitante, m.visitante === club) + '</li>';
    }).join('') : '<li class="resultados__vacio">Aún no se ha disputado ninguna jornada.</li>';

    var sig = liga.siguiente;
    $('#proxima-titulo').textContent = sig ? 'Próxima jornada · J' + sig.jornada : 'Próxima jornada';
    $('#proxima').innerHTML = sig && sig.partidos.length ? sig.partidos.map(function (m) {
      var nuestro = m[0] === club || m[1] === club;
      return '<li class="' + (nuestro ? 'resultados--nuestro' : '') + '">' + botonEquipo(m[0], m[0] === club) +
        '<span class="resultados__marcador">vs</span>' + botonEquipo(m[1], m[1] === club) + '</li>';
    }).join('') : '<li class="resultados__vacio">Calendario sin publicar.</li>';

    pintarFichajes(p);
  }

  function pintarFichajes(p) {
    var lista = (p.fichajes || []).filter(function (f) { return filtroFichajes === 'propios' ? f.propio : !f.propio; });
    $$('[data-fichajes]').forEach(function (b) { b.classList.toggle('activo', b.getAttribute('data-fichajes') === filtroFichajes); });
    $('#fichajes').innerHTML = lista.map(function (f) {
      return '<tr><td>' + esc(f.jornada || '—') + '</td>' +
        '<td><button data-buscar="' + esc(f.jugador) + '">' + esc(f.jugador) + (f.shiny ? ' ✦' : '') + '</button>' +
          (f.rareza && f.rareza !== 'común' ? ' <span class="rareza rareza--' + esc(f.rareza) + '">' + esc(f.rareza) + '</span>' : '') + '</td>' +
        '<td>' + esc(f.posicion || '—') + '</td><td>' + esc(f.media || '—') + '</td>' +
        '<td>' + esc(f.club || '—') + '</td><td>' + esc(f.precio || '—') + '</td></tr>';
    }).join('') || '<tr><td colspan="6">' + (filtroFichajes === 'propios' ? 'Todavía no hemos fichado a nadie.' : 'El resto de la liga aún no se ha movido en el mercado.') + '</td></tr>';
  }

  /* La Grada: termómetro de la afición y sus mensajes más compartidos */
  function pintarGrada(p) {
    var a = p.aficion || { mensajes: [] };
    var TERM = { indignada: '🔥 Afición indignada', 'escéptica': '🌧 Afición escéptica', expectante: '⛅ Afición expectante', entregada: '☀ Afición entregada' };
    $('#grada-termometro').textContent = a.mensajes.length ? (TERM[a.termometro] || '') + ' · ' + a.mensajes.length + ' mensajes' : '';
    var top = a.mensajes.slice(0, 15).sort(function (x, y) { return (y.likes || 0) - (x.likes || 0); }).slice(0, 3);
    $('#grada').innerHTML = top.map(function (m) {
      return '<li><blockquote>«' + esc(m.texto) + '»</blockquote><cite>@' + esc(m.usuario || m.autor) + ' · ♥ ' + esc(m.likes || 0) + '</cite></li>';
    }).join('') || '<li>La grada está en silencio… por ahora.</li>';
  }

  function textoRacha(r) {
    if (!r || !r.actual || r.n < 2) return '';
    return r.n + ' ' + { V: 'victorias', E: 'empates', D: 'derrotas' }[r.actual] + ' seguid' + (r.actual === 'D' || r.actual === 'V' ? 'as' : 'os');
  }

  function buscar(texto) {
    $('#buscador').value = texto;
    estado.busqueda = texto;
    pintar();
    $('#contenido').scrollIntoView({ behavior: 'smooth' });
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
    lesion: 'Parte médico', evolucion: 'Evolución', nivel: 'Nivel', gol_supertecnica: 'Golazo', otro: 'Rumor'
  };
  var COLOR_SECCION = {
    portada: '#c8102e', mercado: '#b8860b', cronicas: '#2a4b8d', supertecnicas: '#6b3fa0', vestuario: '#2e7d5b', rumores: '#5a5a5a'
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
        htmlAntetitulo(n) + '<h2 class="portada__titular">' + esc(n.titular) + '</h2>' +
        '<p class="portada__subtitulo">' + esc(n.subtitulo) + '</p>' +
        '<div class="portada__entradilla">' + p.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>' +
        '<p class="firma">' + esc(n.firma || 'Redacción') + ' · Sigue leyendo →</p>' +
      '</div>' +
      htmlFoto(n) +
    '</article>';
  }

  // Género de la pieza (Opinión, Las claves, Última hora…) encima del titular
  function htmlAntetitulo(n) {
    return n.antetitulo && n.formato !== 'cronica' ? '<p class="antetitulo antetitulo--' + esc(n.formato || '') + '">' + esc(n.antetitulo) + '</p>' : '';
  }

  function htmlTarjeta(n) {
    var extracto = cuerpoParrafos(n)[0] || '';
    if (extracto.length > 170) extracto = extracto.slice(0, 167).replace(/\s+\S*$/, '') + '…';
    return '<article class="tarjeta tarjeta--' + esc(n.seccion) + (n.urgencia === 'alta' ? ' tarjeta--alta' : '') +
      '" tabindex="0" data-id="' + esc(n.id) + '">' +
      htmlEtiquetas(n) +
      (n.marcador ? '<span class="tarjeta__marcador">' + esc(n.marcador) + '</span>' : '') +
      htmlAntetitulo(n) + '<h3 class="tarjeta__titular">' + esc(n.titular) + '</h3>' +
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
      htmlAntetitulo(n) + '<h2 class="lector__titular" id="lector-titular">' + esc(n.titular) + '</h2>' +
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

    var breves = lista.filter(function (n) { return n.seccion === 'vestuario' || n.seccion === 'rumores'; }).slice(0, 5);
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
    return ev;
  }

  // Lo que recibe el webhook de Artifex (mismo formato que el bookmarklet y el userscript)
  function cargaWebhook(ev) {
    var c = { evento: ev };
    if (cfg.clave) c.clave = cfg.clave;
    return c;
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
      ultimaNoticia = R.redactar(ev, { jornadaPorDefecto: jornadaActual(), partida: P && P.contexto(estado.partida) });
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
    $('#cfg-token').value = leerToken() ? '••••••••' : '';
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

  /* Publicación directa en GitHub (sin Artifex) ------------------------
   * El token vive SOLO en el localStorage de este navegador (origen del periódico).
   * Se usa para lanzar el repository_dispatch que ejecuta la Action. */
  var LS_TOKEN = 'kanto.token';
  function leerToken() { try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return ''; } }

  // usuario.github.io/repo → "usuario/repo" (cada copia de la plantilla publica en su propio repositorio)
  function repoDeLaWeb() {
    var dueno = location.hostname.split('.')[0];
    var repo = location.pathname.split('/').filter(Boolean)[0];
    if (!/\.github\.io$/.test(location.hostname)) return '';
    return repo && !/\.html?$/.test(repo) ? dueno + '/' + repo : dueno + '/' + location.hostname;
  }

  function repoPeriodico() {
    if (cfg.repo) return cfg.repo;
    return repoDeLaWeb() || (estado.partida && estado.partida.repo) || '';
  }

  function publicarGitHub(carga) {
    var token = leerToken();
    if (!token) return Promise.reject(new Error('Falta el token de GitHub (Redacción rápida → Configuración).'));
    if (!repoPeriodico()) return Promise.reject(new Error('No sé en qué repositorio publicar: abre el periódico desde su dirección de GitHub Pages.'));
    var c = { evento: carga.evento };
    if (carga.partida) c.partida = carga.partida;
    return fetch('https://api.github.com/repos/' + repoPeriodico() + '/dispatches', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: JSON.stringify({ event_type: 'aviso-pokesoccer', client_payload: c })
    }).then(function (r) {
      if (r.status === 204) return;
      if (r.status === 401) throw new Error('GitHub no acepta el token (¿caducado o mal copiado?).');
      if (r.status === 403 || r.status === 404) throw new Error('El token no tiene permiso: necesita «Contents: Read and write» en ' + repoPeriodico() + '.');
      if (r.status === 422) throw new Error('GitHub rechazó el aviso (demasiado grande o mal formado).');
      throw new Error('GitHub respondió ' + r.status + '.');
    });
  }

  // Al publicar, recarga la edición cuando la Action haya tenido tiempo de terminar
  function recargarTrasPublicar() {
    [70, 130, 200].forEach(function (s) { setTimeout(cargar, s * 1000); });
  }

  // Banda de estado para lo que llega del bookmarklet (#publicar=…)
  function bandaPublicacion(msg, tipo) {
    var b = $('#aviso-publicacion');
    b.hidden = !msg;
    b.textContent = msg || '';
    b.className = 'aviso-publicacion' + (tipo ? ' aviso-publicacion--' + tipo : '');
  }

  function publicarDesdeHash(codificado) {
    var carga;
    try { carga = JSON.parse(decodeURIComponent(codificado)); } catch (e) { return bandaPublicacion('El aviso llegó dañado. Vuelve a pulsar el botón en PokéSoccer.', 'error'); }
    // Quita el hash YA: si recargas la página no se vuelve a enviar
    history.replaceState(null, '', location.pathname + location.search);
    if (!carga || !carga.evento) return;
    if (!leerToken()) {
      // Sin token: como antes, abre la Redacción rápida con el texto
      return abrirRedaccion(carga.evento.texto_crudo);
    }
    var que = carga.evento.tipo === 'sync' ? 'Sincronizando tu partida' : 'Publicando: «' + carga.evento.texto_crudo.slice(0, 80) + '»';
    bandaPublicacion('📰 ' + que + '…');
    publicarGitHub(carga)
      .then(function () {
        bandaPublicacion('✔ Enviado a la redacción. En 1–2 minutos verás la edición actualizada en esta página (se recarga sola). Ya puedes cerrar esta pestaña y volver al juego.', 'ok');
        recargarTrasPublicar();
      })
      .catch(function (err) { bandaPublicacion('✘ No se pudo publicar: ' + err.message, 'error'); });
  }

  function enviarArtifex() {
    previsualizar();
    if (!ultimoEvento) return avisar('Escribe primero un aviso.', 'error');
    if (!cfg.webhook && leerToken()) {
      var bt = $('#btn-enviar');
      bt.disabled = true;
      avisar('Publicando en GitHub…');
      return publicarGitHub({ evento: ultimoEvento })
        .then(function () { avisar('¡Enviado! En 1–2 minutos aparecerá en el periódico.', 'ok'); recargarTrasPublicar(); })
        .catch(function (err) { avisar('No se pudo publicar: ' + err.message, 'error'); })
        .then(function () { bt.disabled = false; });
    }
    if (!cfg.webhook) {
      $('.config').open = true;
      return avisar('Pega antes tu token de GitHub en la configuración (o la URL de un webhook).', 'error');
    }
    var boton = $('#btn-enviar');
    boton.disabled = true;
    avisar('Enviando a Artifex…');
    var cuerpo = JSON.stringify(cargaWebhook(ultimoEvento));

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
    var txt = JSON.stringify(cargaWebhook(ultimoEvento), null, 2);
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(function () { avisar('JSON del evento copiado al portapapeles.', 'ok'); })
      .catch(function () { window.prompt('Copia el JSON del evento:', txt); });
  }

  function guardarConfig() {
    var tk = $('#cfg-token').value.trim();
    if (tk && tk !== '••••••••') {
      if (!/^(github_pat_|ghp_)[A-Za-z0-9_]+$/.test(tk)) return avisar('Eso no parece un token de GitHub (empieza por github_pat_…).', 'error');
      try { localStorage.setItem(LS_TOKEN, tk); } catch (e) { /* almacenamiento bloqueado */ }
    } else if (!tk) {
      try { localStorage.removeItem(LS_TOKEN); } catch (e) { /* nada */ }
    }
    $('#cfg-token').value = leerToken() ? '••••••••' : '';
    cfg.webhook = $('#cfg-webhook').value.trim();
    cfg.clave = $('#cfg-clave').value.trim();
    cfg.periodico = $('#cfg-periodico').value.trim() || cfg.periodico;
    guardarJSON(LS_CONFIG, cfg);
    actualizarBookmarklet();
    previsualizar();
    avisar('Configuración guardada en este navegador.', 'ok');
  }

  /* Bookmarklet: instantanea.js + captura.js + tu configuración ------- */
  var fuentesBookmarklet = null;

  function cargarFuentesBookmarklet() {
    if (fuentesBookmarklet) return Promise.resolve(fuentesBookmarklet);
    return Promise.all(['herramientas/instantanea.js', 'herramientas/captura.js'].map(function (u) {
      return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(u); return r.text(); });
    })).then(function (t) { fuentesBookmarklet = t; return t; });
  }

  function minimizar(js) {
    return js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s+/gm, '').replace(/\n+/g, '\n');
  }

  function codigoBookmarklet(c, fuentes) {
    var pc = estado.partida && estado.partida.club;
    var conf = { webhook: c.webhook || '', clave: c.clave || '', periodico: c.periodico || '',
      club: (pc && pc.nombre_fijo) || '' };
    var cuerpo = '(function(){var CFG=' + JSON.stringify(conf) + ';var self=window;' +
      minimizar(fuentes[0]).replace(/typeof self !== 'undefined' \? self : this/, 'window') + '\n' +
      'var KantoInstantanea=window.KantoInstantanea;' + minimizar(fuentes[1]) + '})();';
    return 'javascript:' + encodeURIComponent(cuerpo);
  }

  function actualizarBookmarklet() {
    var a = $('#bookmarklet');
    cargarFuentesBookmarklet()
      .then(function (f) {
        a.href = codigoBookmarklet(cfg, f);
        $('#bookmarklet-estado').textContent = cfg.webhook
          ? 'Listo: envía al webhook configurado (' + Math.round(a.href.length / 1024) + ' KB).'
          : leerToken()
            ? '✔ Listo: al pulsarlo en PokéSoccer se abre una pestaña del periódico que publica tu partida en GitHub.'
            : 'Falta el token: sin él, el botón solo abre la Redacción rápida con el texto. Pega el token arriba y pulsa Guardar.';
      })
      .catch(function () { $('#bookmarklet-estado').textContent = 'No pude cargar herramientas/captura.js.'; });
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

      var bus = e.target.closest('[data-buscar]');
      if (bus) { buscar(bus.getAttribute('data-buscar')); return; }

      var fch = e.target.closest('[data-fichajes]');
      if (fch) { filtroFichajes = fch.getAttribute('data-fichajes'); if (estado.partida) pintarFichajes(estado.partida); return; }

      var ir = e.target.closest('[data-ir-seccion]');
      if (ir) {
        var btn = $('.seccion-btn[data-filtro="' + ir.getAttribute('data-ir-seccion') + '"]');
        if (btn) { btn.click(); $('#contenido').scrollIntoView({ behavior: 'smooth' }); }
        return;
      }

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
      // Atajo discreto: R abre la Redacción rápida
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey &&
          !/input|textarea|select/i.test(e.target.tagName) && !document.querySelector('dialog[open]')) {
        e.preventDefault(); abrirRedaccion(); return;
      }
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
    else if (h.indexOf('publicar=') === 0) publicarDesdeHash(h.slice('publicar='.length));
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
