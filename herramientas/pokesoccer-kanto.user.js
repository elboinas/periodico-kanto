// ==UserScript==
// @name         PokéSoccer → El Periódico de Kanto
// @namespace    periodico-kanto
// @version      3.7.0
// @require      __PAGINAS__/herramientas/instantanea.js
// @downloadURL  __PAGINAS__/herramientas/pokesoccer-kanto.user.js
// @updateURL    __PAGINAS__/herramientas/pokesoccer-kanto.user.js
// @description  Lee tu partida de PokéSoccer (resultados, fichajes, sobres, afición…) y la publica sola en tu Periódico de Kanto (__REPO__).
// @match        https://pokesoccer.com/*
// @match        https://*.pokesoccer.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      *
// @run-at       document-idle
// ==/UserScript==

/*
 * CÓMO LEE TU PARTIDA
 * -------------------
 * PokéSoccer guarda la partida en el navegador (localStorage), en claves
 * "pokesoccer_v5" (ranura 1) y similares, y la sincroniza con su nube.
 * Este script NO toca nada: cada 2 segundos lee ese guardado y lo compara
 * con la versión anterior. De las diferencias saca los eventos:
 *
 *   league.table[yo].pj sube        → partido jugado (marcador = goles a favor/en contra que han subido)
 *   league.fx[jornada]              → quién era el rival
 *   posición en league.table        → liderato / campeón
 *   jugadores nuevos en xi/bench    → fichaje (o sobre, si a la vez baja "packs")
 *   jugador con mismo id y otra sp  → evolución
 *   mail[] crece                    → correo del club
 *   mkt.offers crece                → alerta de mercado
 *   league.season sube              → nueva temporada
 *
 * Además observa el aviso emergente #toast de la web (por si el juego avisa
 * de algo que no se refleja en el guardado).
 *
 * Configuración: menú de Tampermonkey → "Kanto: pegar token de GitHub" (y, si hiciera falta,
 * "Kanto: cambiar el repositorio del periódico").
 * Modo "automático" (por defecto): publica solo, sin preguntar. Se puede cambiar a "confirmar" en el menú.
 */
(function () {
  'use strict';

  var INTERVALO_MS = 2000;
  var CLAVE_GUARDADO = /^pokesoccer_v\d+$/;

  var cfg = {
    token: GM_getValue('token', ''),          // token de GitHub: publicación directa, sin Artifex
    // Al publicar la web, GitHub Actions escribe aquí el repositorio de cada copia de la plantilla
    repo: GM_getValue('repo', '') || (/^__/.test('__REPO__') ? '' : '__REPO__'),
    webhook: GM_getValue('webhook', ''),
    clave: GM_getValue('clave', ''),
    modo: GM_getValue('modo', 'automatico') // 'confirmar' | 'automatico'
  };

  GM_registerMenuCommand('Kanto: pegar token de GitHub', function () {
    var t = prompt('Token de GitHub (github_pat_…). Se guarda solo en Tampermonkey. Déjalo vacío para quitarlo:', '');
    if (t === null) return;
    cfg.token = t.trim();
    GM_setValue('token', cfg.token);
    pastilla(cfg.token ? 'Token guardado: publicaré directamente en GitHub' : 'Token borrado');
    if (cfg.token && cola().length) programar(1000);
  });
  GM_registerMenuCommand('Kanto: cambiar el repositorio del periódico', function () {
    var r = prompt('Repositorio de GitHub de tu periódico (usuario/repositorio). Vacío = el de esta instalación:', cfg.repo);
    if (r === null) return;
    r = r.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '');
    if (r && !/^[\w.-]+\/[\w.-]+$/.test(r)) return pastilla('Formato no válido: escribe usuario/repositorio');
    GM_setValue('repo', r);
    cfg.repo = r || (/^__/.test('__REPO__') ? '' : '__REPO__');
    pastilla(cfg.repo ? 'Publicaré en ' + cfg.repo : 'Sin repositorio configurado');
  });
  GM_registerMenuCommand('Kanto: configurar webhook', function () {
    var w = prompt('URL del webhook de Artifex:', cfg.webhook);
    if (w === null) return;
    var k = prompt('Clave compartida (opcional):', cfg.clave);
    cfg.webhook = w.trim(); cfg.clave = (k || '').trim();
    GM_setValue('webhook', cfg.webhook); GM_setValue('clave', cfg.clave);
    pastilla('Configuración guardada');
  });
  GM_registerMenuCommand('Kanto: alternar modo automático / confirmar', function () {
    cfg.modo = cfg.modo === 'automatico' ? 'confirmar' : 'automatico';
    GM_setValue('modo', cfg.modo);
    pastilla('Modo: ' + cfg.modo);
  });

  /* ------------------------------------------------------------------ */
  /*  Utilidades sobre el guardado                                       */
  /* ------------------------------------------------------------------ */

  function especie(sp) { return String(sp || '').split('_')[0]; }

  // Ditto (y Zorua) cambian de forma en cada partido: eso no es una evolución. Cambiar de aspecto tampoco.
  function esEvolucion(antes, ahora) {
    var a = especie(antes), b = especie(ahora);
    if (!a || !b || a === b || a === 'ditto' || b === 'ditto' || b === 'zorua') return false;
    return a !== 'zorua' || b === 'zoroark';
  }

  function nombre(sp) {
    // "aggron_frigoadri" = Aggron con un aspecto especial: el sufijo no es parte del nombre
    return especie(sp).split('-').map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join('-');
  }

  function rareza(j) {
    var r = [];
    if (j.tier === 'legend') r.push('legendario');
    else if (j.tier === 'epic') r.push('épico');
    else if (j.tier === 'rare') r.push('raro');
    if (j.shiny) r.push('variocolor');
    return r.join(' ');
  }

  function jugadores(d) {
    var m = {};
    [].concat(d.xi || [], d.bench || [], d.roster || [], d.squad || []).forEach(function (j) {
      if (j && typeof j === 'object' && j.id != null) m[j.id] = j;
    });
    return m;
  }

  function miIndice(d) {
    var t = (d.league && d.league.teams) || [];
    for (var i = 0; i < t.length; i++) if (t[i] && t[i].me) return i;
    return 0;
  }

  function nombreEquipo(d, i) {
    var t = d.league.teams[i] || {};
    return t.me ? (d.club || 'Mi club') : (t.name || 'el rival');
  }

  function posicion(d) {
    var tab = (d.league && d.league.table) || [];
    var yo = miIndice(d);
    var orden = tab.map(function (f, i) {
      return { i: i, pts: 3 * (f.g || 0) + (f.e || 0), dg: (f.gf || 0) - (f.gc || 0), gf: f.gf || 0 };
    }).sort(function (a, b) { return b.pts - a.pts || b.dg - a.dg || b.gf - a.gf; });
    for (var k = 0; k < orden.length; k++) if (orden[k].i === yo) return k + 1;
    return null;
  }

  function rivalDeJornada(d, jornadaIdx) {
    var fx = d.league && d.league.fx && d.league.fx[jornadaIdx];
    var yo = miIndice(d);
    if (!Array.isArray(fx)) return null;
    for (var i = 0; i < fx.length; i++) {
      var p = fx[i];
      if (p[0] === yo) return nombreEquipo(d, p[1]);
      if (p[1] === yo) return nombreEquipo(d, p[0]);
    }
    return null;
  }

  function textoDe(obj) {
    if (obj == null) return '';
    if (typeof obj === 'string') return obj;
    var campos = ['title', 'titulo', 'subject', 'asunto', 't', 'txt', 'text', 'texto', 'body', 'msg', 'mensaje'];
    var partes = campos.map(function (c) { return typeof obj[c] === 'string' ? obj[c] : ''; }).filter(Boolean);
    if (partes.length) return partes.join(': ');
    return Object.keys(obj).map(function (k) { return typeof obj[k] === 'string' ? obj[k] : ''; }).filter(Boolean).join(' · ');
  }

  /* ------------------------------------------------------------------ */
  /*  Comparación de dos guardados → lista de eventos                    */
  /* ------------------------------------------------------------------ */

  function detectar(a, b) {
    var ev = [];
    if (!a || !b || !b.league || !a.league) return ev;
    var yo = miIndice(b);
    var jornada = Math.max(1, b.league.round || 0); // league.round = jornadas ya disputadas (empieza en 0)

    // 1) Partido(s) jugado(s)
    var fa = (a.league.table || [])[yo] || {}, fb = (b.league.table || [])[yo] || {};
    var dpj = (fb.pj || 0) - (fa.pj || 0);
    if (dpj === 1) {
      var gf = (fb.gf || 0) - (fa.gf || 0), gc = (fb.gc || 0) - (fa.gc || 0);
      var rival = rivalDeJornada(b, a.league.round || 0);
      var res = gf > gc ? 'Victoria' : gf < gc ? 'Derrota' : 'Empate';
      ev.push({
        tipo: 'resultado',
        texto: res + ' ' + gf + '-' + gc + (rival ? ' contra ' + rival : '') + ' en la jornada ' + ((a.league.round || 0) + 1),
        jornada: (a.league.round || 0) + 1,
        datos: { marcador: gf + '-' + gc, rival: rival }
      });
      ev = ev.concat(rachas(res, b));
    } else if (dpj > 1) {
      ev.push({
        tipo: 'otro',
        texto: 'Se han disputado ' + dpj + ' jornadas: ' + ((fb.g || 0) - (fa.g || 0)) + ' victorias, ' +
          ((fb.e || 0) - (fa.e || 0)) + ' empates y ' + ((fb.p || 0) - (fa.p || 0)) + ' derrotas',
        jornada: jornada
      });
    }

    // 2) Liderato
    var pa = posicion(a), pb = posicion(b);
    if (dpj > 0 && pb === 1 && pa !== 1 && (fb.pj || 0) >= 3) {
      ev.push({ tipo: 'racha', texto: '¡Líderes de la liga tras la jornada ' + jornada + '!', jornada: jornada });
    }

    // 3) Nueva temporada (¿campeones?)
    if ((b.league.season || 0) > (a.league.season || 0)) {
      if (pa === 1) ev.push({ tipo: 'racha', texto: '¡Campeones de liga en la temporada ' + a.league.season + '!', jornada: jornada });
      ev.push({ tipo: 'otro', texto: 'Arranca la temporada ' + b.league.season + ' de la liga', jornada: 1 });
    }

    // 4) Jugadores: fichajes, sobres, evoluciones
    var ja = jugadores(a), jb = jugadores(b);
    var abrioSobre = (b.packs || 0) < (a.packs || 0);
    Object.keys(jb).forEach(function (id) {
      var n = jb[id], v = ja[id];
      if (!v) {
        var r = rareza(n);
        ev.push(abrioSobre
          ? { tipo: 'sobre', texto: 'Has abierto un sobre: ¡' + nombre(n.sp) + (r ? ' ' + r : '') + '!', datos: { pokemon: nombre(n.sp) }, jornada: jornada }
          : { tipo: 'fichaje', texto: '¡Has fichado a ' + nombre(n.sp) + (r ? ' (' + r + ')' : '') + '!', datos: { pokemon: nombre(n.sp) }, jornada: jornada });
      } else if (esEvolucion(v.sp, n.sp)) {
        ev.push({ tipo: 'evolucion', texto: nombre(v.sp) + ' ha evolucionado a ' + nombre(n.sp), datos: { pokemon: nombre(n.sp) }, jornada: jornada });
      } else {
        // Lesiones: cualquier campo nuevo tipo inj/lesion/baja con valor "verdadero"
        Object.keys(n).forEach(function (k) {
          if (/inj|lesi|baja|hurt/i.test(k) && n[k] && !v[k]) {
            ev.push({ tipo: 'lesion', texto: nombre(n.sp) + ' se ha lesionado' + (typeof n[k] === 'number' ? ': baja de ' + n[k] + ' jornadas' : ''), datos: { pokemon: nombre(n.sp) }, jornada: jornada });
          }
        });
      }
    });
    // (ganar un sobre sin abrirlo no es noticia: la noticia es lo que sale al abrirlo)

    // 5) Correo del club
    // Se identifica cada correo por su id o su texto: al leerlo cambia su estado y
    // antes parecía "nuevo". Los informes de partido y las notas cortas no son noticia
    // (el resultado ya sale de la clasificación).
    var claveMail = function (m) { return m && m.id != null ? 'id:' + m.id : 'tx:' + textoDe(m); };
    var ma = {};
    (a.mail || []).forEach(function (m) { ma[claveMail(m)] = true; });
    (b.mail || []).forEach(function (m) {
      if (ma[claveMail(m)]) return;
      if (m && m.type) return; // el juego guarda códigos internos (note, arc, inj…), no texto

      var t = textoDe(m).trim();
      if (t.length < 25 || /informe del partido|te escribe|^note\b|thanks|gracias/i.test(t)) return;
      ev.push({ tipo: null, texto: t.slice(0, 600), jornada: jornada });
    });

    // 6) Mercado: el juego lo renueva con 10 jugadores de golpe; no es noticia.
    //    Las compras y ventas reales ya llegan por el feed de noticias (punto 8) y la plantilla (punto 4).

    // 7) Mensajes de la afición (red social del juego: d.posts) → columna "La Grada"
    var pa7 = {};
    (a.posts || []).forEach(function (p) { pa7[p.id] = true; });
    var nuevosPosts = (b.posts || []).filter(function (p) { return p && !pa7[p.id]; });
    if (nuevosPosts.length) {
      ev.push({
        tipo: 'aficion',
        texto: nuevosPosts.length + ' mensaje(s) nuevo(s) de la afición: ' +
          nuevosPosts.slice(0, 3).map(function (p) { return '@' + (p.h || p.n) + ': «' + String(p.t || '').slice(0, 140) + '»'; }).join(' · '),
        jornada: jornada
      });
    }

    // 8) Feed de noticias del juego (d.news): fichajes del resto de la liga
    var na8 = {};
    (a.news || []).forEach(function (n) { na8[JSON.stringify(n)] = true; });
    var ajenos = (b.news || []).filter(function (n) { return n && n.kind !== 'me' && !na8[JSON.stringify(n)]; });
    if (ajenos.length) {
      // "sync": no es noticia propia; la Action redacta el "Mercado de la liga" a partir de la instantánea
      ev.push({ tipo: 'sync', texto: 'Movimientos en el resto de la liga: ' + ajenos.map(function (n) { return n.text; }).join(' · ').slice(0, 600), jornada: jornada });
    }

    return ev;
  }

  // Rachas: se llevan en la memoria del userscript
  function rachas(res, d) {
    var r = GM_getValue('racha', { tipo: null, n: 0 });
    if (r.tipo === res) r.n++; else r = { tipo: res, n: 1 };
    GM_setValue('racha', r);
    if (res === 'Victoria' && (r.n === 3 || r.n === 5 || r.n === 10)) {
      return [{ tipo: 'racha', texto: 'Racha de ' + r.n + ' victorias seguidas', jornada: d.league.round }];
    }
    if (res === 'Derrota' && r.n === 3) {
      return [{ tipo: 'otro', texto: 'Crisis en el club: 3 derrotas seguidas', jornada: d.league.round }];
    }
    return [];
  }

  /* ------------------------------------------------------------------ */
  /*  Vigilancia del guardado                                            */
  /* ------------------------------------------------------------------ */

  var crudo = {}, estado = {}, ultimo = null;

  function revisarGuardado() {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!CLAVE_GUARDADO.test(k)) continue;
      var s = localStorage.getItem(k);
      if (s === crudo[k]) continue;
      var d;
      try { d = JSON.parse(s); } catch (e) { continue; }
      var habia = crudo[k] !== undefined, previo = estado[k];
      crudo[k] = s; estado[k] = d; ultimo = d;
      if (habia) detectar(previo, d).forEach(function (e) { publicar(e); });
      // diferido: en la primera lectura el resto del script aún no ha arrancado
      if (!habia) setTimeout(ponerseAlDia.bind(null, d), 3000);
      setTimeout(previaSiToca.bind(null, d), 4000);
    }
  }

  // Al arrancar: si se jugaron partidos con el script apagado, los publica ahora.
  // Compara el guardado con lo último que tiene publicado el periódico.
  function ponerseAlDia(d) {
    if (!d || !d.league) return;
    if (!cfg.repo) return;
    var url = 'https://' + cfg.repo.split('/')[0].toLowerCase() + '.github.io/' + cfg.repo.split('/')[1] + '/partida.json?' + Date.now();
    fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (web) {
      var w = (web && web.clasificacion) || {};
      var yo = miIndice(d);
      var f = (d.league.table || [])[yo] || {};
      if ((web.temporada || 1) !== (d.league.season || 1)) return; // cambio de temporada: no adivinamos
      var falta = (f.pj || 0) - (w.pj || 0);
      if (falta === 1) {
        var gf = (f.gf || 0) - (w.gf || 0), gc = (f.gc || 0) - (w.gc || 0);
        var j = (w.pj || 0) + 1;
        var rival = rivalDeJornada(d, j - 1);
        var res = gf > gc ? 'Victoria' : gf < gc ? 'Derrota' : 'Empate';
        publicar({
          tipo: 'resultado',
          texto: res + ' ' + gf + '-' + gc + (rival ? ' contra ' + rival : '') + ' en la jornada ' + j,
          jornada: j,
          datos: { marcador: gf + '-' + gc, rival: rival }
        });
      } else if (falta > 1) {
        publicar({
          tipo: 'otro',
          texto: 'Se han disputado ' + falta + ' jornadas: ' + ((f.g || 0) - (w.g || 0)) + ' victorias, ' +
            ((f.e || 0) - (w.e || 0)) + ' empates y ' + ((f.p || 0) - (w.p || 0)) + ' derrotas',
          jornada: d.league.round || falta
        });
      }
    }).catch(function () { /* sin conexión: ya se publicará con el siguiente cambio */ });
  }

  // Previa automática: una por jornada (publicar() no repite el mismo texto + jornada)
  function previaSiToca(d) {
    if (!d || !d.league) return;
    var r = d.league.round || 0;
    var rival = rivalDeJornada(d, r);
    if (!rival) return;
    publicar({ tipo: 'previa', texto: 'Previa de la jornada ' + (r + 1) + ' (temporada ' + (d.league.season || 1) + '): ' + rival, jornada: r + 1 });
  }
  setInterval(revisarGuardado, INTERVALO_MS);
  revisarGuardado(); // primera lectura: solo memoriza, no publica

  /* Aviso emergente #toast de la web --------------------------------- */
  var toast = document.getElementById('toast');
  if (toast) {
    var ultimoToast = '';
    new MutationObserver(function () {
      var t = (toast.innerText || '').replace(/\s+/g, ' ').trim();
      if (!t || t === ultimoToast || toast.style.opacity === '0') return;
      ultimoToast = t;
      // Solo avisos con pinta de noticia (evita "Guardado", etc.)
      // Los partidos y fichajes ya se detectan en el guardado: del aviso solo interesa lo demás
      if (/sobre|supert|lesi|evolu|nivel|racha|campe|ascen|l[ií]der|vendido/i.test(t) && !/informe|guardad|copiad/i.test(t)) {
        publicar({ tipo: null, texto: t, jornada: null, origenAviso: 'toast' });
      }
    }).observe(toast, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
  }

  /* ------------------------------------------------------------------ */
  /*  Publicación                                                        */
  /* ------------------------------------------------------------------ */

  var enviados = GM_getValue('enviados', []); // evita duplicados entre recargas

  function publicar(e) {
    enviados = GM_getValue('enviados', enviados); // otra pestaña pudo publicar lo mismo
    var firma = e.texto + '|' + (e.jornada || '');
    if (enviados.indexOf(firma) !== -1) return;
    enviados.push(firma);
    enviados = enviados.slice(-200);
    GM_setValue('enviados', enviados);
    if (cfg.modo === 'automatico') enviar(e);
    else pastilla(e.texto, e);
  }

  // Los avisos no se mandan uno a uno: tras un partido saltan muchos a la vez y en GitHub
  // chocaban entre ellos. Se guardan en una cola y salen juntos en un solo envío.
  // La cola vive en Tampermonkey: si GitHub falla o cierras la pestaña, no se pierde nada.
  var ESPERA_MS = 6000, ESPERA_MAX_MS = 20000, REINTENTO_MS = 60000, MAX_LOTE = 12;
  var temporizador = null, desde = 0, enviando = false;

  function clave(ev) { return ev.capturado + '|' + ev.texto_crudo; }
  function cola() { return GM_getValue('cola', []); }
  function quitarDeCola(lote) {
    var fuera = lote.map(clave);
    GM_setValue('cola', cola().filter(function (ev) { return fuera.indexOf(clave(ev)) === -1; }));
  }

  function enviar(e) {
    var ev = {
      version: 1,
      origen: location.hostname,
      via: 'userscript',
      capturado: new Date().toISOString(),
      texto_crudo: String(e.texto).slice(0, 900),
      jornada: e.jornada || null,
      url: location.origin + location.pathname
    };
    if (e.tipo) ev.tipo = e.tipo;
    if (e.datos) ev.datos = e.datos;
    GM_setValue('cola', cola().concat([ev]).slice(-60));
    programar(ESPERA_MS);
  }

  function programar(ms) {
    var ahora = Date.now();
    if (!desde) desde = ahora;
    if (ms <= ESPERA_MS) ms = Math.max(0, Math.min(ms, desde + ESPERA_MAX_MS - ahora));
    clearTimeout(temporizador);
    temporizador = setTimeout(vaciarCola, ms);
  }

  function vaciarCola() {
    desde = 0;
    if (enviando) return programar(ESPERA_MS);
    var lote = cola().slice(0, cfg.webhook ? 1 : MAX_LOTE);
    if (!lote.length) return;
    if (!cfg.webhook && !cfg.token) return pastilla('Pega primero tu token de GitHub (menú de Tampermonkey → Kanto: pegar token).');
    if (!cfg.webhook && !cfg.repo) return pastilla('No sé cuál es tu periódico: menú de Tampermonkey → Kanto: cambiar el repositorio del periódico.');

    // El lote viaja con la instantánea de la partida (club, tabla, plantilla…) → partida.json
    var cuerpo = { evento: lote[0] };
    if (lote.length > 1) cuerpo.eventos = lote;
    try {
      if (ultimo && typeof KantoInstantanea !== 'undefined') cuerpo.partida = KantoInstantanea.instantanea(ultimo);
    } catch (err) { /* sin instantánea, solo los eventos */ }

    enviando = true;
    var reintentar = function (msg) { enviando = false; pastilla(msg + '. Lo reintento en un minuto.'); programar(REINTENTO_MS); };
    var hecho = function (msg) {
      enviando = false;
      quitarDeCola(lote);
      pastilla(msg);
      if (cola().length) programar(cfg.webhook ? 1000 : REINTENTO_MS / 2);
    };
    var peticion = cfg.webhook ? {
      url: cfg.webhook,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify(cfg.clave ? Object.assign({ clave: cfg.clave }, cuerpo) : cuerpo)
    } : {
      // Directo a GitHub: lanza la Action del periódico
      url: 'https://api.github.com/repos/' + cfg.repo + '/dispatches',
      headers: { 'Authorization': 'Bearer ' + cfg.token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      data: JSON.stringify({ event_type: 'aviso-pokesoccer', client_payload: cuerpo })
    };
    peticion.method = 'POST';
    peticion.timeout = 30000;
    peticion.onload = function (r) {
      if (r.status >= 200 && r.status < 300) return hecho('📰 Enviado al periódico: ' + lote.length + (lote.length > 1 ? ' novedades' : ' novedad') + ' (1–2 min)');
      if (r.status === 422) return hecho('GitHub rechazó el aviso (422)');
      if (r.status === 401 || r.status === 403 || r.status === 404) {
        // No se arregla reintentando: la cola espera guardada hasta que haya un token válido
        enviando = false;
        return pastilla('GitHub no acepta el token (' + r.status + '): ¿caducado o sin permiso? Las noticias quedan guardadas hasta que pegues uno nuevo.');
      }
      reintentar('El envío respondió ' + r.status);
    };
    peticion.onerror = peticion.ontimeout = function () { reintentar('No se pudo contactar con GitHub'); };
    GM_xmlhttpRequest(peticion);
  }
  if (cola().length) programar(ESPERA_MS); // lo que quedó pendiente la última vez

  // Tampermonkey tarda en actualizarse solo: si hay versión nueva, se avisa con un botón
  function version() { return typeof GM_info !== 'undefined' && GM_info.script ? String(GM_info.script.version) : ''; }
  function esMasNueva(a, b) {
    var x = a.split('.'), y = b.split('.');
    for (var i = 0; i < 3; i++) if ((+x[i] || 0) !== (+y[i] || 0)) return (+x[i] || 0) > (+y[i] || 0);
    return false;
  }
  function buscarVersion() {
    if (!cfg.repo || !version()) return;
    var partes = cfg.repo.split('/'), dueno = partes[0].toLowerCase();
    var url = 'https://' + dueno + '.github.io/' + (partes[1].toLowerCase() === dueno + '.github.io' ? '' : partes[1] + '/') + 'herramientas/pokesoccer-kanto.user.js';
    fetch(url + '?' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
      var m = /@version\s+([\d.]+)/.exec(t);
      if (m && esMasNueva(m[1], version())) avisoVersion(url, m[1]);
    }).catch(function () { /* sin conexión */ });
  }
  setTimeout(function () {
    if (version()) pastilla('Periódico de Kanto ' + version() + ' en marcha');
    buscarVersion();
  }, 2500);

  /* Pastillas flotantes ------------------------------------------------ */
  var caja = document.createElement('div');
  caja.id = 'kanto-pastillas';
  caja.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;display:flex;flex-direction:column;gap:6px;max-width:340px;font:14px/1.35 Georgia,serif';
  document.body.appendChild(caja);

  function pastilla(msg, evento) {
    var p = document.createElement('div');
    p.style.cssText = 'background:#f4ecd8;color:#1b1a17;border:2px solid #1b1a17;box-shadow:3px 3px 0 #c8102e;padding:8px 10px';
    var s = document.createElement('div');
    s.textContent = (evento ? '📰 ' : '') + msg;
    p.appendChild(s);
    if (evento) {
      var fila = document.createElement('div');
      fila.style.cssText = 'margin-top:6px;display:flex;gap:6px';
      var si = boton('Publicar', '#c8102e', '#fff');
      var no = boton('Ignorar', 'transparent', '#1b1a17');
      si.onclick = function () { enviar(evento); p.remove(); };
      no.onclick = function () { p.remove(); };
      fila.appendChild(si); fila.appendChild(no); p.appendChild(fila);
    }
    caja.appendChild(p);
    setTimeout(function () { p.remove(); }, evento ? 60000 : 4000);
  }

  function avisoVersion(url, v) {
    var p = document.createElement('div');
    p.style.cssText = 'background:#c8102e;color:#fff;border:2px solid #1b1a17;padding:8px 10px';
    p.textContent = 'Hay una versión nueva del script del periódico (' + v + '). ';
    var si = boton('Actualizar', '#f4ecd8', '#1b1a17');
    si.onclick = function () { window.open(url, '_blank'); p.remove(); };
    p.appendChild(si);
    caja.appendChild(p);
  }

  function boton(txt, bg, color) {
    var b = document.createElement('button');
    b.textContent = txt;
    b.style.cssText = 'border:1px solid #1b1a17;background:' + bg + ';color:' + color + ';padding:3px 10px;cursor:pointer;font:inherit';
    return b;
  }

  // Para pruebas desde la consola de Tampermonkey
  window.__kantoDetectar = detectar;
})();
