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
      tramas: [],
      historial: []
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
      if (s.club && nombreFijo && s.club.nombre !== nombreFijo) {
        var auto = s.club.nombre;
        s = JSON.parse(JSON.stringify(s));
        s.club.nombre = nombreFijo; s.club.nombre_fijo = nombreFijo; s.club.nombre_auto = false;
        (s.clasificacion && s.clasificacion.top || []).forEach(function (f) { if (f.yo || f.equipo === auto) f.equipo = nombreFijo; });
        (s.rivales_directos || []).forEach(function (f) { if (f.equipo === auto) f.equipo = nombreFijo; });
      }
      ['club', 'temporada', 'jornada', 'proximo_rival', 'clasificacion', 'rivales_directos', 'plantilla', 'economia']
        .forEach(function (k) { if (s[k] !== undefined) p[k] = s[k]; });
      if (Array.isArray(s.enfermeria)) p.enfermeria = s.enfermeria;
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

  return { vacia: vacia, actualizar: actualizar, contexto: contexto, tramasAuto: tramasAuto };
});
