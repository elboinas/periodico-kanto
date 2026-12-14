/*!
 * instantanea.js — El Periódico de Kanto
 * Convierte el guardado de PokéSoccer (localStorage "pokesoccer_v5", etc.)
 * en una INSTANTÁNEA compacta de la partida, con el formato de partida.json.
 *
 * Lo usan: el bookmarklet (captura.js), el userscript (@require) y la web.
 * Solo lee. Nunca escribe en el guardado del juego.
 */
(function (root) {
  'use strict';

  var CLAVE = /^pokesoccer_v\d+$/;

  function nombre(sp) {
    // "aggron_frigoadri" = Aggron con un aspecto especial: el sufijo no es parte del nombre
    return String(sp || '').split('_')[0].split('-').map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join('-');
  }

  // El guardado activo: la clave pokesoccer_vN modificada más recientemente (_t).
  function leerGuardado(storage) {
    storage = storage || root.localStorage;
    var mejor = null;
    for (var i = 0; i < storage.length; i++) {
      var k = storage.key(i);
      if (!CLAVE.test(k)) continue;
      try {
        var d = JSON.parse(storage.getItem(k));
        if (d && d.league && (!mejor || (d._t || 0) > (mejor.d._t || 0))) mejor = { k: k, d: d };
      } catch (e) { /* ignorar */ }
    }
    return mejor;
  }

  function miIndice(d) {
    var t = (d.league && d.league.teams) || [];
    for (var i = 0; i < t.length; i++) if (t[i] && t[i].me) return i;
    return 0;
  }

  function nombreClub(d) {
    var m = typeof d.manager === 'string' ? d.manager : '';
    return d.club || (m ? 'Club de ' + m : 'Mi club');
  }

  function nombreEquipo(d, i) {
    var t = d.league.teams[i] || {};
    return t.me ? nombreClub(d) : (t.name || 'Equipo ' + (i + 1));
  }

  function clasificacion(d) {
    var tab = (d.league && d.league.table) || [];
    var yo = miIndice(d);
    var filas = tab.map(function (f, i) {
      return {
        i: i, equipo: nombreEquipo(d, i), yo: i === yo,
        pts: 3 * (f.g || 0) + (f.e || 0), pj: f.pj || 0, g: f.g || 0, e: f.e || 0, p: f.p || 0,
        gf: f.gf || 0, gc: f.gc || 0
      };
    }).sort(function (a, b) { return b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf; });
    filas.forEach(function (f, k) { f.pos = k + 1; });
    return filas;
  }

  function lesion(j) {
    for (var k in j) {
      if (/inj|lesi|baja|hurt/i.test(k) && j[k]) return typeof j[k] === 'number' ? j[k] : true;
    }
    return null;
  }

  function jugador(j, titular) {
    var l = lesion(j);
    return {
      nombre: j.nick || nombre(j.sp),
      especie: nombre(j.sp),
      posicion: j.pos || null,
      media: j.o0 || null,
      rareza: /legend/.test(j.tier) ? 'legendario' : /epic/.test(j.tier) ? 'épico' : /rar/.test(j.tier) ? 'raro' :
        /inicial|starter/.test(j.tier) ? 'inicial' : 'común',
      shiny: !!j.shiny,
      titular: !!titular,
      estado: l ? 'lesionado' : 'ok',
      baja_jornadas: typeof l === 'number' ? l : null
    };
  }

  /**
   * @param {object} d  guardado de PokéSoccer (objeto ya parseado)
   * @returns {object}  instantánea con el formato de partida.json (sin tramas ni historial)
   */
  function instantanea(d) {
    if (!d || !d.league) return null;
    var tabla = clasificacion(d);
    var yo = tabla.filter(function (f) { return f.yo; })[0] || null;
    var plantilla = []
      .concat((d.xi || []).filter(Boolean).map(function (j) { return jugador(j, true); }))
      .concat((d.bench || []).filter(Boolean).map(function (j) { return jugador(j, false); }));

    // Rivales directos: los 2 de arriba y los 2 de abajo en la tabla
    var directos = yo && yo.pj ? tabla.filter(function (f) { return !f.yo && Math.abs(f.pos - yo.pos) <= 2; })
      .map(function (f) { return { equipo: f.equipo, posicion: f.pos, puntos: f.pts, diferencia: f.pts - yo.pts }; }) : [];

    // Próximo rival
    var fx = d.league.fx && d.league.fx[d.league.round || 0];
    var proximo = null, idx = miIndice(d);
    if (Array.isArray(fx)) fx.forEach(function (p) {
      if (p[0] === idx) proximo = nombreEquipo(d, p[1]);
      if (p[1] === idx) proximo = nombreEquipo(d, p[0]);
    });

    return {
      club: {
        nombre: nombreClub(d),
        nombre_auto: !d.club, // el juego no guarda nombre: el periódico conserva el suyo
        manager: typeof d.manager === 'string' ? d.manager : null,
        color: d.color || null,
        formacion: d.form || null
      },
      temporada: d.league.season || 1,
      // league.round cuenta las jornadas ya disputadas (empieza en 0): la jornada en curso es round + 1
      jornada: (d.league.round || 0) + 1,
      jornadas_jugadas: d.league.round || 0,
      proximo_rival: proximo,
      clasificacion: {
        posicion: yo && yo.pj ? yo.pos : null, // sin partidos no hay posición real
        puntos: yo ? yo.pts : 0,
        pj: yo ? yo.pj : 0, g: yo ? yo.g : 0, e: yo ? yo.e : 0, p: yo ? yo.p : 0,
        gf: yo ? yo.gf : 0, gc: yo ? yo.gc : 0,
        equipos: tabla.length,
        top: (yo && yo.pj ? tabla : []).slice(0, 5).map(function (f) { return { pos: f.pos, equipo: f.equipo, pts: f.pts, yo: f.yo }; })
      },
      rivales_directos: directos,
      plantilla: plantilla,
      enfermeria: plantilla.filter(function (j) { return j.estado === 'lesionado'; })
        .map(function (j) { return { nombre: j.nombre, jornadas: j.baja_jornadas }; }),
      economia: { dinero: d.money != null ? d.money : null, sobres: d.packs || 0 },
      liga: liga(d, tabla),
      fichajes_juego: fichajesJuego(d),
      aficion: aficion(d)
    };
  }

  /* ---------- La liga entera: tabla completa, equipos y emparejamientos ---------- */
  function emparejamientos(d, r) {
    var fx = d.league.fx && d.league.fx[r];
    return Array.isArray(fx) ? fx.map(function (p) { return [nombreEquipo(d, p[0]), nombreEquipo(d, p[1])]; }) : [];
  }

  function liga(d, tabla) {
    var ronda = d.league.round || 0;
    return {
      // Tabla completa (orden de clasificación). dg = diferencia de goles
      tabla: tabla.map(function (f) {
        return { pos: f.pos, equipo: f.equipo, yo: f.yo, pj: f.pj, pg: f.g, pe: f.e, pp: f.p, gf: f.gf, gc: f.gc, dg: f.gf - f.gc, pts: f.pts };
      }),
      equipos: d.league.teams.map(function (t, i) {
        return t.me ? { nombre: nombreEquipo(d, i), yo: true, color: d.color || null }
          : { nombre: t.name, media: t.ovr || null, tipos: t.theme || [], color: t.color || null, formacion: t.form || null, elite: !!t.elite };
      }),
      // Partidos de la última jornada disputada (para sacar los resultados comparando tablas) y de la siguiente
      jugada: ronda > 0 ? { jornada: ronda, partidos: emparejamientos(d, ronda - 1) } : null,
      siguiente: { jornada: ronda + 1, partidos: emparejamientos(d, ronda) }
    };
  }

  /* ---------- Fichajes: el propio juego los anuncia en su feed de noticias (d.news) ---------- */
  function fichajesJuego(d) {
    // Formatos del feed:
    //   "Club X ficha a Weepinbell (Planta/Veneno, media 76) por €5,5M. Dragonite sale del club."
    //   "Club X se lleva a Butterfree en la puja por €500K."
    //   "Club X vende a Golduck por €540K."
    //   "El mercado se renueva…" / "Nadie pujó por…"  → no son fichajes: se ignoran
    return (Array.isArray(d.news) ? d.news : []).slice(-40).map(function (n) {
      var t = String(n.text || '').trim();
      var m = /^(.+?)\s+(ficha a|se lleva a|vende a)\s+(.+?)(?:\s+\(([^)]*)\))?(?:\s+en la puja)?(?:\s+por\s+(€\s?[\d.,]+\s?[KkMm]?|[\d.,]+\s?[KkMm]?€?))?\.?(?:\s+(.+?)\s+sale del club\.?)?\s*$/i.exec(t);
      if (!m) return null;
      var extra = m[4] || '';
      var media = /media\s+(\d+)/i.exec(extra);
      var tipos = extra.split(',')[0];
      return {
        texto: t,
        tipo: /vende/i.test(m[2]) ? 'baja' : 'alta',
        puja: /puja/i.test(t),
        propio: n.kind === 'me',
        club: m[1],
        jugador: m[3],
        especie: n.sp ? nombre(n.sp) : m[3],
        tipos: tipos && !/media/i.test(tipos) ? tipos.trim() : null,
        media_juego: media ? +media[1] : null,
        precio: m[5] ? m[5].replace(/\s/g, '') : null,
        sale: m[6] || null,
        shiny: !!n.sh,
        temporada: n.s || null,
        jornada: n.r != null ? n.r + 1 : null
      };
    }).filter(Boolean);
  }

  /* ---------- Mensajes de la afición (d.posts: la red social del juego) ---------- */
  function aficion(d) {
    return (Array.isArray(d.posts) ? d.posts : []).slice(-30).map(function (p) {
      return {
        id: String(p.id), autor: p.n || 'Aficionado', usuario: p.h || null, texto: String(p.t || '').slice(0, 400),
        animo: typeof p.m === 'number' ? p.m : 0, likes: p.lk || 0, compartidos: p.rt || 0,
        temporada: p.s || null, jornada: p.r != null ? p.r + 1 : null
      };
    });
  }

  var api = { leerGuardado: leerGuardado, instantanea: instantanea, clasificacion: clasificacion };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KantoInstantanea = api;
})(typeof self !== 'undefined' ? self : this);
