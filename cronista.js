/*!
 * cronista.js — El Periódico de Kanto
 * Piezas automáticas que no salen de un único aviso, sino del estado de la liga:
 *
 *   grada(mensajes, partida)          → "La Grada": los mensajes de la afición convertidos en crónica
 *   jornadaLiga(resultados, partida)  → "La Liga": resultados del resto de equipos, líder y colista
 *   mercadoLiga(fichajes, partida)    → "Mercado de la liga": fichajes de los demás clubes
 *
 * Son el respaldo cuando la IA de Artifex no las escribe. Mismo formato que redactor.js.
 * Lo usan scripts/publicar.js (GitHub Actions) y la web (vista previa).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KantoCronista = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function hash(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }
  function elegir(lista, semilla) { return lista[parseInt(semilla, 36) % lista.length]; }
  function ymd(d) { return d.toISOString().slice(0, 10).replace(/-/g, ''); }
  function listaY(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : (a[0] || ''); }

  function base(seccion, tipo, clave, partida, ahora) {
    ahora = ahora || new Date();
    return {
      id: 'nk-' + ymd(ahora) + '-' + tipo + '-' + hash(clave),
      fecha: ahora.toISOString(),
      jornada: (partida && partida.jornada) || 1,
      seccion: seccion,
      tipo_evento: tipo,
      tipo_elemental: 'normal',
      urgencia: 'baja',
      pokemon_protagonista: null, marcador: null, supertecnica: null, rival: null,
      etiquetas: [],
      fuente: { origen: 'pokesoccer.com', via: 'cronista', texto_crudo: '' }
    };
  }

  /* ------------------------------------------------------------------ */
  /*  La Grada: mensajes de la afición                                   */
  /* ------------------------------------------------------------------ */
  function grada(mensajes, partida, ahora) {
    mensajes = (mensajes || []).filter(function (m) { return m && m.texto; });
    if (!mensajes.length) return null;
    var club = (partida && partida.club && partida.club.nombre) || 'el club';
    var manager = partida && partida.club && partida.club.manager;
    var ord = mensajes.slice().sort(function (a, b) { return (b.likes || 0) - (a.likes || 0); });
    var top = ord[0];
    var media = mensajes.reduce(function (s, m) { return s + (m.animo || 0); }, 0) / mensajes.length;
    var tono = media <= -0.5 ? 'negro' : media < 0 ? 'gris' : media < 0.5 ? 'expectante' : 'eufórico';
    var likes = mensajes.reduce(function (s, m) { return s + (m.likes || 0); }, 0);
    var n = base('grada', 'aficion', mensajes.map(function (m) { return m.id; }).join('|'), partida, ahora);
    var cita = function (m) { return '«' + m.texto.replace(/[«»]/g, '"') + '»'; };

    var titulares = {
      negro: ['La grada estalla: «' + recorte(top.texto, 60) + '»', 'Cartas al director: la afición del ' + club + ' pide explicaciones', 'Voz del estadio: indignación en las redes del ' + club],
      gris: ['La grada duda: la afición del ' + club + ' aún no se fía', 'Cartas de la afición: entre la queja y la esperanza'],
      expectante: ['La afición del ' + club + ' espera señales', 'Voz del estadio: la grada da un voto de confianza'],
      'eufórico': ['¡La grada está en llamas! La afición del ' + club + ' sueña despierta', 'Voz del estadio: fiesta en las redes del ' + club]
    }[tono];

    n.titular = elegir(titulares, hash(top.id || top.texto));
    n.subtitulo = mensajes.length + (mensajes.length === 1 ? ' mensaje' : ' mensajes') + ' de aficionados y más de ' +
      redondeo(likes) + ' «me gusta»: así está el ánimo en la grada.';
    var otros = ord.slice(1, 4);
    n.cuerpo = [
      'El mensaje más compartido de la jornada lo firma ' + (top.usuario ? '@' + top.usuario : top.autor) + ', que resumía así el sentir de buena parte de la grada: ' + cita(top) + ' Más de ' + redondeo(top.likes || 0) + ' aficionados le dieron la razón.',
      otros.length
        ? 'No fue una voz aislada. ' + otros.map(function (m) { return (m.usuario ? '@' + m.usuario : m.autor) + ' escribía ' + cita(m); }).join('; ') + '.'
        : null,
      {
        negro: 'El mensaje es claro: la paciencia está bajo mínimos y la afición pide hechos, no palabras.' + (manager ? ' El míster ' + manager + ' tiene deberes dentro y fuera del campo.' : ''),
        gris: 'Hay enfado, pero también una rendija abierta. La grada quiere creer; solo necesita un motivo.',
        expectante: 'La grada se mantiene a la espera. Los próximos resultados decidirán hacia dónde se inclina la balanza.',
        'eufórico': 'Hacía tiempo que no se respiraba algo así. La grada ya se ha subido al tren y no piensa bajarse.'
      }[tono],
      'Esta columna recoge cada semana la voz de la afición. Si tienes algo que decirle al club, el estadio te escucha.'
    ].filter(Boolean);
    n.urgencia = tono === 'negro' && likes > 1500 ? 'media' : 'baja';
    n.etiquetas = ['La Grada', 'Afición'].concat(ord.slice(0, 3).map(function (m) { return '@' + (m.usuario || m.autor); }));
    n.firma = 'Voz del Estadio';
    n.fuente.texto_crudo = mensajes.slice(0, 5).map(function (m) { return '@' + (m.usuario || m.autor) + ': ' + m.texto; }).join(' | ').slice(0, 1000);
    return n;
  }

  /* ------------------------------------------------------------------ */
  /*  La Liga: resultados del resto de equipos                           */
  /* ------------------------------------------------------------------ */
  function jornadaLiga(res, partida, ahora) {
    if (!res || !res.partidos || !res.partidos.length) return null;
    var club = partida && partida.club && partida.club.nombre;
    var ajenos = res.partidos.filter(function (m) { return m.local !== club && m.visitante !== club; });
    if (!ajenos.length) return null;
    var tabla = (partida && partida.liga && partida.liga.tabla) || [];
    var lider = tabla[0], colista = tabla[tabla.length - 1];
    var goleada = ajenos.slice().sort(function (a, b) {
      return Math.abs(b.goles_local - b.goles_visitante) - Math.abs(a.goles_local - a.goles_visitante);
    })[0];
    var dif = goleada.goles_local - goleada.goles_visitante;
    var ganador = dif > 0 ? goleada.local : dif < 0 ? goleada.visitante : null;
    var perdedor = dif > 0 ? goleada.visitante : dif < 0 ? goleada.local : null;
    var mk = function (m) { return m.local + ' ' + m.goles_local + '-' + m.goles_visitante + ' ' + m.visitante; };
    var empates = ajenos.filter(function (m) { return m.goles_local === m.goles_visitante; }).length;

    var n = base('liga', 'jornada_liga', res.jornada + '|' + ajenos.map(mk).join('|'), partida, ahora);
    n.jornada = res.jornada;
    n.titular = ganador && Math.abs(dif) >= 3
      ? 'Jornada ' + res.jornada + ': el ' + ganador + ' arrolla al ' + perdedor + ' (' + Math.max(goleada.goles_local, goleada.goles_visitante) + '-' + Math.min(goleada.goles_local, goleada.goles_visitante) + ')'
      : 'Así fue la jornada ' + res.jornada + ' en el resto de la liga';
    n.subtitulo = (lider ? (lider.yo ? 'El ' + lider.equipo + ' manda en la tabla' : 'El ' + lider.equipo + ' es el líder con ' + lider.pts + ' puntos') : 'La tabla empieza a dibujarse') +
      (colista && !colista.yo ? '; el ' + colista.equipo + ' cierra la clasificación.' : '.');
    n.cuerpo = [
      'Mientras todas las miradas estaban puestas en nuestro partido, el resto de la liga no se tomó descanso. Los resultados de la jornada ' + res.jornada + ': ' + ajenos.map(mk).join('; ') + '.',
      ganador
        ? 'El golpe de la jornada lo dio el ' + ganador + ', que no dejó opción al ' + perdedor + '. ' + (empates ? 'Hubo ' + empates + (empates === 1 ? ' empate' : ' empates') + ' en una jornada muy igualada en la zona media.' : 'No hubo ni un solo empate: jornada de todo o nada.')
        : 'Jornada de máxima igualdad, sin un dominador claro.',
      lider ? 'En la cabeza, el ' + lider.equipo + ' suma ' + lider.pts + ' puntos (' + lider.pg + 'V ' + lider.pe + 'E ' + lider.pp + 'D, ' + (lider.dg >= 0 ? '+' : '') + lider.dg + ' de diferencia de goles).' +
        (colista ? ' Abajo, el ' + colista.equipo + ' es colista con ' + colista.pts + (colista.pts === 1 ? ' punto' : ' puntos') + '.' : '') : null,
      club ? 'Para el ' + club + ', cada resultado ajeno cuenta: la tabla completa, actualizada, está en la columna de clasificación.' : null
    ].filter(Boolean);
    n.etiquetas = ['La Liga', 'Jornada ' + res.jornada].concat(ganador ? [ganador] : []);
    n.urgencia = 'baja';
    n.firma = 'Sección de Liga · Meseta Añil';
    n.fuente.texto_crudo = ajenos.map(mk).join(' | ');
    return n;
  }

  /* ------------------------------------------------------------------ */
  /*  Mercado de la liga: fichajes de los demás clubes                   */
  /* ------------------------------------------------------------------ */
  function mercadoLiga(fichajes, partida, ahora) {
    var ajenos = (fichajes || []).filter(function (f) { return f && !f.propio; });
    if (!ajenos.length) return null;
    var porClub = {};
    ajenos.forEach(function (f) { (porClub[f.club || 'Un rival'] = porClub[f.club || 'Un rival'] || []).push(f); });
    var clubes = Object.keys(porClub);
    var top = ajenos.filter(function (f) { return f.precio; })[0] || ajenos[0];
    var n = base('mercado', 'mercado_liga', ajenos.map(function (f) { return f.id || f.texto; }).join('|'), partida, ahora);
    n.titular = ajenos.length === 1
      ? 'El ' + top.club + ' se mueve: ficha a ' + top.jugador + (top.precio ? ' por ' + top.precio : '')
      : 'Mercado de la liga: ' + ajenos.length + ' fichajes en ' + clubes.length + (clubes.length === 1 ? ' club' : ' clubes');
    n.subtitulo = 'Los rivales también refuerzan sus plantillas. Repasamos los movimientos del resto de la competición.';
    n.cuerpo = [
      'El mercado no descansa. ' + clubes.map(function (c) {
        return 'El ' + c + ' incorpora a ' + listaY(porClub[c].map(function (f) { return f.jugador + (f.precio ? ' (' + f.precio + ')' : ''); }));
      }).join('. ') + '.',
      'Movimientos que obligan a tomar nota: cada refuerzo rival es un partido más difícil en el calendario.',
      'Seguiremos de cerca el mercado del resto de la liga en esta misma sección.'
    ];
    n.pokemon_protagonista = top.especie || top.jugador || null;
    n.etiquetas = ['Mercado de la liga'].concat(clubes.slice(0, 4));
    n.firma = 'Sección de Mercado · Ciudad Azulona';
    n.fuente.texto_crudo = ajenos.map(function (f) { return f.texto; }).join(' | ').slice(0, 1000);
    return n;
  }

  function recorte(t, max) { t = String(t || ''); return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t.replace(/[.!]+$/, ''); }
  function redondeo(x) { return x >= 1000 ? (Math.floor(x / 100) * 100).toLocaleString('es-ES') : String(Math.floor(x / 10) * 10 || x); }

  return { grada: grada, jornadaLiga: jornadaLiga, mercadoLiga: mercadoLiga };
});
