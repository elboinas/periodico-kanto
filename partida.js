/*!
 * partida.js — El Periódico de Kanto
 * Mantiene partida.json: el estado vivo de MI partida de PokéSoccer.
 *
 *   actualizar(partida, { partida: instantanea, evento, noticia, tramas })
 *     1. fusiona la instantánea que llega del navegador (club, jornada, tabla, plantilla…)
 *     2. aplica el evento (último partido, racha, enfermería, evolución…)
 *     3. recalcula las tramas automáticas y añade las que proponga la IA
 *
 * Lo usa scripts/publicar.js (GitHub Actions). Sin dependencias.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KantoPartida = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function vacia() {
    return {
      version: 1,
      actualizado: null,
      ejemplo: false,
      club: { nombre: 'Mi club', manager: null, color: null, formacion: null },
      temporada: 1,
      jornada: 0,
      proximo_rival: null,
      ultimo_partido: null,
      racha: { actual: null, n: 0, ultimos: [] },
      clasificacion: { posicion: null, puntos: 0, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, equipos: 16, top: [] },
      rivales_directos: [],
      plantilla: [],
      enfermeria: [],
      economia: { dinero: null, sobres: 0 },
      liga: { tabla: [], equipos: [], resultados: null, forma: {}, siguiente: null },
      fichajes: [],
      aficion: { termometro: 'expectante', mensajes: [] },
      tramas: [],
      historial: []
    };
  }

  // Cambia el nombre que trae el juego por el del periódico en toda la instantánea
  function renombrar(obj, de, a) {
    var nd = norm(de);
    return JSON.parse(JSON.stringify(obj), function (k, v) {
      if (typeof v !== 'string') return v;
      if (norm(v) === nd) return a;
      if (k === 'texto' && norm(v).indexOf(nd) === 0) return a + v.slice(de.length);
      return v;
    });
  }

  /* ---------- Liga: tabla completa + resultados de la última jornada ---------- */
  function fusionarLiga(p, l) {
    var antes = (p.liga && p.liga.tabla) || [];
    var previa = {};
    antes.forEach(function (f) { previa[f.equipo] = f; });
    var ahora = {};
    (l.tabla || []).forEach(function (f) { ahora[f.equipo] = f; });

    var resultados = (p.liga && p.liga.resultados) || null;
    // Si se ha jugado una jornada nueva, el marcador de cada partido sale de la diferencia de goles en la tabla
    if (l.jugada && (!resultados || resultados.jornada !== l.jugada.jornada)) {
      var partidos = [];
      l.jugada.partidos.forEach(function (par) {
        var a0 = previa[par[0]] || { pj: 0, gf: 0, gc: 0 }, b0 = previa[par[1]] || { pj: 0, gf: 0, gc: 0 };
        var a1 = ahora[par[0]], b1 = ahora[par[1]];
        if (!a1 || !b1 || a1.pj !== a0.pj + 1 || b1.pj !== b0.pj + 1) return;
        partidos.push({ local: par[0], visitante: par[1], goles_local: a1.gf - a0.gf, goles_visitante: b1.gf - b0.gf });
      });
      if (partidos.length) resultados = { jornada: l.jugada.jornada, partidos: partidos };
    }

    // Racha de cada equipo (últimos 5) a partir de los resultados que vamos viendo
    var forma = (p.liga && p.liga.forma) || {};
    if (resultados && (!p.liga || !p.liga.resultados || p.liga.resultados.jornada !== resultados.jornada)) {
      resultados.partidos.forEach(function (m) {
        var rl = m.goles_local > m.goles_visitante ? 'V' : m.goles_local < m.goles_visitante ? 'D' : 'E';
        var rv = rl === 'V' ? 'D' : rl === 'D' ? 'V' : 'E';
        forma[m.local] = [rl].concat(forma[m.local] || []).slice(0, 5);
        forma[m.visitante] = [rv].concat(forma[m.visitante] || []).slice(0, 5);
      });
    }

    p.liga = {
      tabla: (l.tabla || []).map(function (f) { return Object.assign({}, f, { forma: forma[f.equipo] || [] }); }),
      equipos: l.equipos || (p.liga && p.liga.equipos) || [],
      resultados: resultados,
      forma: forma,
      siguiente: l.siguiente || null
    };
  }

  /* ---------- Fichajes (propios y del resto de la liga) ---------- */
  // Id estable que no depende de cómo escriba el juego el nombre de nuestro club
  function idDe(f) {
    var limpio = function (s) { return norm(s).replace(/[^a-z0-9]+/g, ''); };
    return 'f-' + (f.temporada || 0) + '-' + (f.propio ? 'nos' : limpio(f.club)) + '-' + limpio(f.jugador || f.especie) + '-' + limpio(f.precio);
  }

  function limpiarFichaje(f) {
    if (!f || !f.jugador) return f;
    return Object.assign({}, f, {
      jugador: String(f.jugador).replace(/\s*\(.*$/, ''),
      precio: f.precio ? String(f.precio).replace(/\.\s.*$/, '').replace(/\.$/, '') : f.precio
    });
  }

  function fusionarFichajes(p, lista) {
    var nuestros = [p.club && p.club.nombre, p.club && p.club.nombre_fijo, p.club && p.club.nombre_juego].filter(Boolean).map(norm);
    var esNuestro = function (club) { return !!club && nuestros.indexOf(norm(club)) !== -1; };
    var previos = (p.fichajes || [])
      // limpia restos del formato antiguo del feed ("Weepinbell (Planta…)", "€5,5M. Dragonite sale…", club null)
      .filter(function (f) { return f.club && f.jugador; })
      .map(limpiarFichaje)
      .map(function (f) { return Object.assign({}, f, { id: idDe(f) }); })
      .filter(function (f, i, a) { return a.findIndex(function (g) { return g.id === f.id; }) === i; });
    var ids = {};
    previos.forEach(function (f) { ids[f.id] = true; });
    var nuevos = [];
    lista.forEach(function (f) {
      if (!f || !f.jugador || !f.club) return;
      f = Object.assign({}, f, { propio: !!f.propio || esNuestro(f.club) });
      var id = idDe(f);
      if (ids[id]) return;
      ids[id] = true;
      var j = f.propio ? buscarJugador(p, f.especie || f.jugador) : null;
      nuevos.push({
        id: id, tipo: f.tipo === 'baja' ? 'baja' : 'alta', propio: f.propio, club: f.propio ? p.club.nombre : f.club,
        jugador: f.jugador, especie: f.especie, precio: f.precio, shiny: !!f.shiny,
        posicion: j ? j.posicion : null, media: j ? j.media : (f.media_juego || null), rareza: j ? j.rareza : null,
        tipos: f.tipos || null, sale: f.sale || null, puja: !!f.puja,
        temporada: f.temporada, jornada: f.jornada, texto: f.texto
      });
    });
    p.fichajes = nuevos.reverse().concat(previos).slice(0, 120);
  }

  /* ---------- Mensajes de la afición ---------- */
  function fusionarAficion(p, lista) {
    var previos = (p.aficion && p.aficion.mensajes) || [];
    var ids = {};
    previos.forEach(function (m) { ids[m.id] = true; });
    var nuevos = lista.filter(function (m) { return m && m.id && !ids[m.id]; });
    var todos = nuevos.concat(previos).sort(function (a, b) { return Number(b.id) - Number(a.id); }).slice(0, 60);
    var recientes = todos.slice(0, 15);
    var media = recientes.length ? recientes.reduce(function (s, m) { return s + (m.animo || 0); }, 0) / recientes.length : 0;
    p.aficion = {
      termometro: media <= -0.5 ? 'indignada' : media < 0 ? 'escéptica' : media < 0.5 ? 'expectante' : 'entregada',
      mensajes: todos
    };
  }

  // Qué hay de nuevo entre dos estados de partida.json (para las noticias automáticas extra)
  function novedades(antes, despues) {
    antes = antes || {};
    var ra = antes.liga && antes.liga.resultados, rd = despues.liga && despues.liga.resultados;
    var idsF = {}; (antes.fichajes || []).forEach(function (f) { idsF[idDe(f)] = true; idsF[idDe(limpiarFichaje(f))] = true; });
    var idsM = {}; ((antes.aficion && antes.aficion.mensajes) || []).forEach(function (m) { idsM[m.id] = true; });
    return {
      resultados: rd && (!ra || ra.jornada !== rd.jornada) ? rd : null,
      fichajes: (despues.fichajes || []).filter(function (f) { return !idsF[idDe(f)]; }),
      mensajes: ((despues.aficion && despues.aficion.mensajes) || []).filter(function (m) { return !idsM[m.id]; })
    };
  }

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function buscarJugador(p, nombre) {
    var n = norm(nombre);
    return (p.plantilla || []).filter(function (j) { return norm(j.nombre) === n || norm(j.especie) === n; })[0] || null;
  }

  function actualizar(partida, entrada) {
    var p = partida && typeof partida === 'object' ? partida : vacia();
    var base = vacia();
    Object.keys(base).forEach(function (k) { if (p[k] === undefined) p[k] = base[k]; });
    entrada = entrada || {};

    // 1) Instantánea del guardado: manda sobre lo que hubiera (incluidos los datos de ejemplo)
    var s = entrada.partida;
    if (s && typeof s === 'object') {
      if (p.ejemplo) { p.ultimo_partido = null; p.racha = base.racha; p.historial = []; p.tramas = []; }
      // club.nombre_fijo (editable a mano en partida.json) manda sobre el nombre que traiga el juego
      var nombreFijo = p.club && p.club.nombre_fijo;
      // El juego guarda el nombre en minúsculas ("los rayos fc"): la primera vez se le dan mayúsculas
      if (!nombreFijo && s.club && s.club.nombre && s.club.nombre === s.club.nombre.toLowerCase()) {
        nombreFijo = s.club.nombre.replace(/\S+/g, function (w, i) {
          if (/^(fc|cf|cd|sd|ud|ac|sc)$/.test(w)) return w.toUpperCase();
          if (i > 0 && /^(de|del|la|el|los|las|y)$/.test(w)) return w;
          return w.charAt(0).toUpperCase() + w.slice(1);
        });
        if (p.club) p.club.nombre_fijo = nombreFijo;
      }
      // Cómo escribe el juego el nombre del club (para reconocer sus fichajes y ventas en el feed)
      var nombreJuego = (s.club && s.club.nombre) || (p.club && p.club.nombre_juego) || null;
      if (s.club && nombreFijo) {
        // El juego puede llamar al club de otra forma ("aletico paniagua") en la tabla, el calendario
        // y los fichajes, aunque el bookmarklet ya haya corregido club.nombre: se cambian todas.
        var autos = [s.club.nombre];
        ((s.liga && s.liga.tabla) || []).forEach(function (f) { if (f.yo) autos.push(f.equipo); });
        ((s.liga && s.liga.equipos) || []).forEach(function (e) { if (e.yo) autos.push(e.nombre); });
        autos.forEach(function (a) { if (a && a !== nombreFijo) s = renombrar(s, a, nombreFijo); });
        s.club.nombre = nombreFijo; s.club.nombre_fijo = nombreFijo; s.club.nombre_auto = false;
      }
      ['club', 'temporada', 'jornada', 'proximo_rival', 'clasificacion', 'rivales_directos', 'plantilla', 'economia']
        .forEach(function (k) { if (s[k] !== undefined) p[k] = s[k]; });
      if (p.club && nombreJuego) p.club.nombre_juego = nombreJuego;
      if (Array.isArray(s.enfermeria)) p.enfermeria = s.enfermeria;
      if (s.liga) fusionarLiga(p, s.liga);
      if (Array.isArray(s.fichajes_juego)) fusionarFichajes(p, s.fichajes_juego);
      if (Array.isArray(s.aficion)) fusionarAficion(p, s.aficion);
      p.ejemplo = false;
    }

    // 2) Efectos del evento
    var ev = entrada.evento || {};
    var datos = ev.datos || {};
    var noticia = entrada.noticia || {};
    var tipo = noticia.tipo_evento || ev.tipo;
    var marcador = datos.marcador || noticia.marcador;
    if (tipo === 'resultado' && marcador && /^\d+-\d+$/.test(marcador)) {
      var g = marcador.split('-').map(Number);
      var r = g[0] > g[1] ? 'V' : g[0] < g[1] ? 'D' : 'E';
      p.ultimo_partido = {
        jornada: ev.jornada || noticia.jornada || p.jornada,
        rival: datos.rival || noticia.rival || null,
        marcador: marcador,
        resultado: r,
        supertecnica: noticia.supertecnica || datos.tecnica || null
      };
      p.racha.ultimos = [r].concat(p.racha.ultimos || []).slice(0, 5);
      if (p.racha.actual === r) p.racha.n++; else { p.racha.actual = r; p.racha.n = 1; }
    }
    if (tipo === 'lesion') {
      var nombreL = datos.pokemon || noticia.pokemon_protagonista;
      if (nombreL && !p.enfermeria.some(function (x) { return norm(x.nombre) === norm(nombreL); })) {
        var jm = /(\d+)\s*(jornadas?|semanas?)/i.exec(ev.texto_crudo || '');
        p.enfermeria.push({ nombre: nombreL, jornadas: jm ? +jm[1] : null });
        var jl = buscarJugador(p, nombreL);
        if (jl) jl.estado = 'lesionado';
      }
    }
    if (tipo === 'evolucion') {
      var em = /([A-Za-zÀ-ÿ\-]+)\s+(?:ha\s+)?evoluciona(?:do)?\s+(?:a|en)\s+([A-Za-zÀ-ÿ\-]+)/i.exec(ev.texto_crudo || '');
      if (em) { var je = buscarJugador(p, em[1]); if (je) { je.especie = em[2]; if (norm(je.nombre) === norm(em[1])) je.nombre = em[2]; } }
    }

    // 3) Historial breve (para dar continuidad a la IA)
    if (ev.texto_crudo && tipo !== 'sync') {
      p.historial = [{ jornada: ev.jornada || p.jornada, tipo: tipo || 'otro', texto: String(ev.texto_crudo).slice(0, 200) }]
        .concat(p.historial || []).slice(0, 15);
    }

    // 4) Tramas
    p.tramas = mezclarTramas(p.tramas || [], tramasAuto(p), entrada.tramas);

    p.actualizado = new Date().toISOString();
    return p;
  }

  // Tramas que se deducen solas del estado
  function tramasAuto(p) {
    var t = [];
    var r = p.racha || {};
    if (r.actual === 'V' && r.n >= 3) t.push({ id: 'racha-victorias', texto: 'Racha de ' + r.n + ' victorias seguidas', estado: 'abierta' });
    if (r.actual === 'D' && r.n >= 2) t.push({ id: 'racha-derrotas', texto: 'Crisis: ' + r.n + ' derrotas seguidas', estado: 'abierta' });
    (p.enfermeria || []).forEach(function (x) {
      t.push({ id: 'lesion-' + norm(x.nombre), texto: x.nombre + ' en la enfermería' + (x.jornadas ? ' (' + x.jornadas + ' jornadas)' : ''), estado: 'abierta' });
    });
    var c = p.clasificacion || {};
    if (c.posicion === 1 && c.pj >= 3) t.push({ id: 'liderato', texto: 'Líderes de la liga', estado: 'abierta' });
    if (c.posicion && c.equipos && c.posicion > c.equipos - 3 && c.pj >= 3) t.push({ id: 'descenso', texto: 'En zona baja de la tabla', estado: 'abierta' });
    var porteros = (p.plantilla || []).filter(function (j) { return j.posicion === 'POR'; }).length;
    if ((p.plantilla || []).length >= 11 && porteros === 0) t.push({ id: 'busca-portero', texto: 'El club busca portero', estado: 'abierta' });
    return t;
  }

  function mezclarTramas(previas, auto, deIA) {
    var mapa = {};
    // Las automáticas anteriores se cierran si ya no se cumplen
    previas.forEach(function (t) {
      if (t && t.id) mapa[t.id] = Object.assign({}, t, (t.origen === 'auto') ? { estado: 'cerrada' } : {});
    });
    auto.forEach(function (t) { mapa[t.id] = Object.assign({}, mapa[t.id] || {}, t, { origen: 'auto' }); });
    (Array.isArray(deIA) ? deIA : []).slice(0, 10).forEach(function (t) {
      if (!t || typeof t.texto !== 'string') return;
      var id = String(t.id || norm(t.texto).replace(/[^a-z0-9]+/g, '-')).slice(0, 60);
      mapa[id] = { id: id, texto: t.texto.slice(0, 160), estado: t.estado === 'cerrada' ? 'cerrada' : 'abierta', origen: 'ia' };
    });
    var lista = Object.keys(mapa).map(function (k) { return mapa[k]; });
    // abiertas primero; como mucho 12
    return lista.sort(function (a, b) { return (a.estado === 'abierta' ? 0 : 1) - (b.estado === 'abierta' ? 0 : 1); }).slice(0, 12);
  }

  // Resumen corto para que el redactor automático dé contexto en las crónicas
  function contexto(p) {
    if (!p) return null;
    var c = p.clasificacion || {};
    return {
      club: p.club && p.club.nombre,
      manager: p.club && p.club.manager,
      posicion: c.posicion, puntos: c.puntos, pj: c.pj,
      racha: p.racha,
      titulares: (p.plantilla || []).filter(function (j) { return j.titular && j.estado !== 'lesionado'; })
        .sort(function (a, b) { return (b.media || 0) - (a.media || 0); }).map(function (j) { return j.nombre; }),
      enfermeria: (p.enfermeria || []).map(function (x) { return x.nombre; }),
      proximo_rival: p.proximo_rival
    };
  }

  return { vacia: vacia, actualizar: actualizar, contexto: contexto, tramasAuto: tramasAuto, novedades: novedades };
});
