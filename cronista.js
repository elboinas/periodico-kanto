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
    var ajenos = (fichajes || []).filter(function (f) { return f && !f.propio && f.club && f.jugador && f.tipo !== 'baja'; });
    if (!ajenos.length) return null;
    var porClub = {};
    ajenos.forEach(function (f) { (porClub[f.club] = porClub[f.club] || []).push(f); });
    var clubes = Object.keys(porClub);
    var valor = function (f) { var m = /([\d.,]+)\s*([KkMm])?/.exec(String(f.precio || '')); if (!m) return 0; var x = parseFloat(m[1].replace(/\./g, '').replace(',', '.')); return x * (/m/i.test(m[2] || '') ? 1e6 : /k/i.test(m[2] || '') ? 1e3 : 1); };
    var top = ajenos.slice().sort(function (a, b) { return valor(b) - valor(a) || (b.media || 0) - (a.media || 0); })[0];
    var clave = ajenos.map(function (f) { return f.id || f.texto; }).join('|');
    var s = hash(clave);
    var n = base('mercado', 'mercado_liga', clave, partida, ahora);
    var desc = function (f) { return f.jugador + (f.tipos ? ', de tipo ' + f.tipos.toLowerCase() : '') + (f.media ? ' y media ' + f.media : ''); };
    var formato = ajenos.length === 1 ? 'flash' : elegir(['cronica', 'datos', 'claves'], s);
    n.formato = formato;
    n.antetitulo = { cronica: 'Crónica', datos: 'En datos', claves: 'Las claves', flash: 'Última hora' }[formato];

    if (ajenos.length === 1) {
      n.titular = elegir([
        'El ' + top.club + ' se refuerza con ' + top.jugador + (top.precio ? ' por ' + top.precio : ''),
        top.jugador + ' cambia de aires: firma por el ' + top.club,
        'Movimiento en el ' + top.club + ': llega ' + top.jugador
      ], s);
      n.subtitulo = top.sale ? 'A cambio, ' + top.sale + ' abandona la disciplina del club.' : (top.puja ? 'Operación cerrada en la puja del mercado.' : 'Un rival menos dormido en el mercado.');
      n.cuerpo = [
        'El ' + top.club + ' ha cerrado la llegada de ' + desc(top) + (top.precio ? ', en una operación de ' + top.precio : '') + '.',
        top.sale ? 'Para hacer sitio, ' + top.sale + ' deja el club.' : null,
        'Seguiremos informando.'
      ].filter(Boolean);
    } else {
      n.titular = elegir([
        'Mercado de la liga: ' + ajenos.length + ' fichajes en ' + clubes.length + (clubes.length === 1 ? ' club' : ' clubes'),
        top.jugador + (top.precio ? ' (' + top.precio + ')' : '') + ' encabeza un mercado movido en la liga',
        'Los rivales se arman: ' + listaY(clubes.slice(0, 2).map(function (c) { return 'el ' + c; })) + (clubes.length > 2 ? ' y ' + (clubes.length - 2) + ' más' : '') + ' fichan',
        'Baile de fichajes: ' + ajenos.length + ' caras nuevas en la liga'
      ], s);
      n.subtitulo = elegir([
        'Los rivales también refuerzan sus plantillas. Repasamos los movimientos del resto de la competición.',
        'La operación más cara: ' + top.jugador + ' al ' + top.club + (top.precio ? ' por ' + top.precio : '') + '.',
        'Quién llega, a dónde y por cuánto: el mercado de la jornada, al detalle.'
      ], s.slice(1) || s);
      if (formato === 'datos') {
        n.cuerpo = ajenos.slice(0, 8).map(function (f) {
          return '▸ ' + f.club + ': ' + f.jugador + (f.tipos ? ' (' + f.tipos + (f.media ? ', ' + f.media : '') + ')' : '') + (f.precio ? ' — ' + f.precio : '') + (f.sale ? '. Sale ' + f.sale : '') + '.';
        }).concat(['Cada refuerzo rival es un partido más difícil en el calendario.']);
      } else if (formato === 'claves') {
        var caro = top, mejor = ajenos.slice().sort(function (a, b) { return (b.media || 0) - (a.media || 0); })[0];
        var activo = clubes.slice().sort(function (a, b) { return porClub[b].length - porClub[a].length; })[0];
        n.cuerpo = [
          'Tres apuntes del mercado de la liga.',
          '1. La operación más cara: ' + caro.jugador + ' al ' + caro.club + (caro.precio ? ' por ' + caro.precio : '') + '.',
          mejor && mejor.media ? '2. El de más calidad: ' + mejor.jugador + ', media ' + mejor.media + ', para el ' + mejor.club + '.' : '2. Nadie quiere quedarse atrás: ' + clubes.length + ' clubes han movido ficha.',
          '3. El más activo: el ' + activo + ', con ' + porClub[activo].length + (porClub[activo].length === 1 ? ' incorporación.' : ' incorporaciones.')
        ];
      } else {
        n.cuerpo = [
          'El mercado no descansa. ' + clubes.map(function (c) {
            return 'El ' + c + ' incorpora a ' + listaY(porClub[c].map(function (f) { return f.jugador + (f.precio ? ' (' + f.precio + ')' : ''); }));
          }).join('. ') + '.',
          elegir(['Movimientos que obligan a tomar nota: cada refuerzo rival es un partido más difícil en el calendario.',
            'Nadie se queda quieto. La liga se encarece y la exigencia sube jornada a jornada.',
            'En las oficinas del club se toma nota: los rivales no esperan.'], s),
          'Seguiremos de cerca el mercado del resto de la liga en esta misma sección.'
        ];
      }
    }
    n.pokemon_protagonista = top.especie || top.jugador || null;
    n.etiquetas = ['Mercado de la liga'].concat(clubes.slice(0, 4));
    n.firma = 'Sección de Mercado · Ciudad Azulona';
    n.fuente.texto_crudo = ajenos.map(function (f) { return f.texto; }).join(' | ').slice(0, 1000);
    return n;
  }

  /* ------------------------------------------------------------------ */
  /*  Previa del próximo partido                                         */
  /* ------------------------------------------------------------------ */
  var TIPO_ES = { normal: 'normal', fuego: 'fuego', agua: 'agua', planta: 'planta', 'eléctrico': 'electrico', electrico: 'electrico',
    hielo: 'hielo', lucha: 'lucha', veneno: 'veneno', tierra: 'tierra', volador: 'volador', 'psíquico': 'psiquico', psiquico: 'psiquico',
    bicho: 'bicho', roca: 'roca', fantasma: 'fantasma', 'dragón': 'dragon', dragon: 'dragon', siniestro: 'siniestro', acero: 'acero', hada: 'hada' };

  function previa(partida, ahora) {
    var p = partida || {};
    var club = (p.club && p.club.nombre) || 'nuestro club';
    var rival = p.proximo_rival;
    if (!rival) return null;
    var j = p.jornada || 1;
    var liga = p.liga || {};
    var info = (liga.equipos || []).filter(function (e) { return e.nombre === rival; })[0] || {};
    var tabla = liga.tabla || [];
    var filaR = tabla.filter(function (f) { return f.equipo === rival; })[0];
    var c = p.clasificacion || {};
    var sanos = (p.plantilla || []).filter(function (x) { return x.estado !== 'lesionado' && x.titular; })
      .sort(function (a, b) { return (b.media || 0) - (a.media || 0); });
    var estrellas = sanos.slice(0, 2);
    var mediaNuestra = sanos.length ? Math.round(sanos.reduce(function (s, x) { return s + (x.media || 0); }, 0) / sanos.length) : null;
    var dif = info.media && mediaNuestra ? info.media - mediaNuestra : null;
    var tipos = (info.tipos || []).join(' y ');
    var local = ((liga.siguiente && liga.siguiente.partidos) || []).some(function (m) { return m[0] === club && m[1] === rival; });
    var bajas = (p.enfermeria || []).map(function (x) { return x.nombre; });
    var term = p.aficion && p.aficion.termometro;
    var ajenos = ((liga.siguiente && liga.siguiente.partidos) || []).filter(function (m) { return m[0] !== club && m[1] !== club; });

    var n = base('cronicas', 'previa', 'T' + (p.temporada || 1) + 'J' + j + rival, p, ahora);
    n.id = 'nk-previa-t' + (p.temporada || 1) + '-j' + j;
    n.jornada = j;
    n.rival = rival;
    n.urgencia = 'media';
    n.pokemon_protagonista = estrellas[0] ? estrellas[0].nombre : null;
    n.tipo_elemental = TIPO_ES[String((info.tipos || [])[0] || '').toLowerCase()] || 'normal';
    n.titular = dif != null && dif >= 10
      ? 'Previa J' + j + ': el ' + club + ' se mide a un ' + rival + ' que parte como favorito'
      : dif != null && dif <= -5
        ? 'Previa J' + j + ': el ' + club + ' quiere hacer valer su favoritismo ante el ' + rival
        : 'Previa J' + j + ': ' + club + ' – ' + rival + ', duelo de máxima igualdad';
    n.subtitulo = (local ? 'En casa' : 'A domicilio') + ' y con ' + (estrellas.length ? estrellas.map(function (x) { return x.nombre; }).join(' y ') + ' como estandartes' : 'todo por demostrar') +
      (info.media ? ', ante un rival de media ' + info.media + (tipos ? ' y tipo ' + tipos : '') : '') + '.';
    n.cuerpo = [
      'Llega la jornada ' + j + ' y el ' + club + ' ' + (local ? 'abre las puertas de su estadio al ' : 'viaja para medirse al ') + rival + '. ' +
        (c.pj ? 'Los nuestros son ' + c.posicion + 'º con ' + c.puntos + ' puntos' + (filaR ? ', y el rival, ' + filaR.pos + 'º con ' + filaR.pts : '') + '.' :
          'Es el estreno liguero: nadie tiene un solo punto y todo está por escribir.'),
      info.media ? 'El ' + rival + ' es un bloque de tipo ' + (tipos || 'variado') + ' que forma con un ' + (info.formacion || 'dibujo clásico') + ' y una media de ' + info.media +
        (dif != null ? (dif > 0 ? ', ' + dif + ' puntos por encima de nuestro once titular (' + mediaNuestra + ').' : dif < 0 ? ', ' + (-dif) + ' puntos por debajo de nuestro once titular (' + mediaNuestra + ').' : ', idéntica a la de nuestro once.') : '.') : null,
      estrellas.length ? 'La responsabilidad recae sobre ' + estrellas.map(function (x) { return x.nombre + ' (' + x.posicion + ', ' + x.media + ')'; }).join(' y ') + '. ' +
        (bajas.length ? 'El míster no podrá contar con ' + listaY(bajas) + ', en la enfermería.' : 'La enfermería está vacía: el míster tiene a todos disponibles.') : null,
      term ? { indignada: 'La grada llega indignada y en pie de guerra: solo una buena tarde puede empezar a cerrar heridas.',
        'escéptica': 'La grada sigue escéptica; un buen resultado empezaría a ganársela.',
        expectante: 'La afición espera señales. El partido puede inclinar la balanza hacia un lado u otro.',
        entregada: 'La grada está entregada y promete llevar en volandas al equipo.' }[term] : null,
      ajenos.length ? 'En el resto de la jornada destacan el ' + ajenos.slice(0, 2).map(function (m) { return m[0] + ' – ' + m[1]; }).join(' y el ') + '.' : null
    ].filter(Boolean);
    // Variedad: según la jornada, la previa sale como crónica, en claves o como apuesta de la redacción
    var sp = hash('previa' + j + rival);
    var fmt = elegir(['cronica', 'claves', 'pronostico'], sp);
    n.formato = fmt;
    n.antetitulo = { cronica: 'Previa', claves: 'Las claves', pronostico: 'El pronóstico' }[fmt];
    if (fmt === 'claves') {
      n.titular = elegir(['Tres claves para el ' + club + ' – ' + rival, 'Lo que hay que saber antes del ' + club + ' – ' + rival, 'Jornada ' + j + ': el duelo ante el ' + rival + ', en tres claves'], sp);
      n.cuerpo = [
        '1. El rival. ' + (info.media ? 'Bloque de tipo ' + (tipos || 'variado') + ', ' + (info.formacion || 'dibujo clásico') + ' y media ' + info.media + (dif != null ? (dif > 0 ? ': ' + dif + ' puntos más que nuestro once.' : dif < 0 ? ': ' + (-dif) + ' puntos menos que nuestro once.' : ': igualdad total.') : '.') : 'Un rival por descubrir.'),
        '2. Nuestros hombres. ' + (estrellas.length ? estrellas.map(function (x) { return x.nombre + ' (' + x.media + ')'; }).join(' y ') + ' tiran del carro. ' : '') + (bajas.length ? 'Baja de ' + listaY(bajas) + '.' : 'Sin bajas.'),
        '3. El ambiente. ' + ({ indignada: 'Grada indignada: hace falta una reacción.', 'escéptica': 'Grada escéptica: toca convencer.', expectante: 'Grada expectante: el partido puede marcar el rumbo.', entregada: 'Grada entregada: el estadio empujará.' }[term] || (local ? 'Se juega en casa.' : 'Se juega fuera.'))
      ];
    } else if (fmt === 'pronostico') {
      var fav = dif == null ? null : dif >= 5 ? 'rival' : dif <= -5 ? 'nos' : 'igual';
      var apuesta = fav === 'rival' ? (local ? '1-1' : '1-2') : fav === 'nos' ? (local ? '2-0' : '2-1') : '1-1';
      n.titular = elegir(['La redacción se moja: ' + club + ' ' + apuesta + ' ' + rival, 'Nuestro pronóstico para la jornada ' + j + ': ' + apuesta + ' ante el ' + rival, '¿Qué pasará ante el ' + rival + '? La redacción apuesta por un ' + apuesta], sp);
      n.subtitulo = fav === 'rival' ? 'Los números dicen que el rival es favorito; el corazón, que no está todo dicho.'
        : fav === 'nos' ? 'Toca ganar: los números están de nuestro lado.' : 'Partido de moneda al aire.';
      n.cuerpo = [
        'Cada semana, la redacción se juega su prestigio con un pronóstico. Esta vez apostamos por un ' + apuesta + '.',
        n.cuerpo[1] || null,
        estrellas.length ? 'Si hay que señalar a alguien, ojo a ' + estrellas[0].nombre + ': cuando aparece, el equipo es otro.' : null,
        'El lunes, en estas mismas páginas, comprobaremos si acertamos.'
      ].filter(Boolean);
    }
    n.etiquetas = ['Previa', 'Jornada ' + j, rival].concat(estrellas.map(function (x) { return x.nombre; }));
    n.firma = 'Redacción · Pueblo Paleta';
    n.fuente.texto_crudo = 'Previa automática de la jornada ' + j;
    return n;
  }

  function recorte(t, max) { t = String(t || ''); return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t.replace(/[.!]+$/, ''); }
  function redondeo(x) { return x >= 1000 ? (Math.floor(x / 100) * 100).toLocaleString('es-ES') : String(Math.floor(x / 10) * 10 || x); }

  return { grada: grada, jornadaLiga: jornadaLiga, mercadoLiga: mercadoLiga, previa: previa };
});
