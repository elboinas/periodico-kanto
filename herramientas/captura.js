/*!
 * captura.js — cuerpo del bookmarklet "📰 Kanto" para pokesoccer.com
 *
 * NO se usa suelto: la web (Redacción rápida → Configuración) lo empaqueta junto
 * con instantanea.js y tu configuración en un enlace javascript: que arrastras
 * a la barra de marcadores. Dentro recibe CFG = { webhook, clave, periodico }.
 *
 * Al pulsarlo en pokesoccer.com abre un panel con:
 *   · Enviar aviso       → el texto seleccionado o el último aviso (#toast) del juego
 *   · Reporte de partido → compara tu guardado con el último envío y redacta el resultado
 *   · Sincronizar        → solo actualiza partida.json (sin noticia)
 * Cada envío lleva la instantánea de tu partida (club, tabla, plantilla…).
 */
/* global CFG, KantoInstantanea */
(function () {
  'use strict';
  var ID = 'kanto-panel';
  var MEMO = 'kanto_ultima_instantanea'; // clave propia; el guardado del juego no se toca

  var viejo = document.getElementById(ID);
  if (viejo) { viejo.remove(); return; }

  var g = KantoInstantanea.leerGuardado(window.localStorage);
  var snap = g ? KantoInstantanea.instantanea(g.d) : null;
  // El juego no guarda el nombre del club: se usa el del periódico
  if (snap && CFG.club && snap.club.nombre !== CFG.club) {
    var auto = snap.club.nombre;
    snap.club.nombre = CFG.club; snap.club.nombre_auto = false;
    snap.clasificacion.top.forEach(function (f) { if (f.yo) f.equipo = CFG.club; });
    snap.rivales_directos.forEach(function (f) { if (f.equipo === auto) f.equipo = CFG.club; });
  }
  var anterior = null;
  try { anterior = JSON.parse(localStorage.getItem(MEMO) || 'null'); } catch (e) { /* nada */ }

  var seleccion = String(window.getSelection() || '').trim();
  var toast = document.getElementById('toast');
  var textoInicial = seleccion || (toast ? (toast.innerText || '').trim() : '');

  /* ---------- Panel ---------- */
  var p = document.createElement('div');
  p.id = ID;
  p.style.cssText = 'position:fixed;right:16px;top:16px;z-index:2147483647;width:340px;background:#f4ecd8;color:#1b1a17;' +
    'border:3px solid #1b1a17;box-shadow:5px 5px 0 #c8102e;font:14px/1.4 Georgia,serif;padding:12px';
  p.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
      '<b style="font:700 16px Georgia,serif">📰 El Periódico de Kanto</b>' +
      '<button data-a="cerrar" style="border:0;background:none;font-size:20px;cursor:pointer">×</button></div>' +
    '<div data-r="estado" style="font-size:12px;color:#4a463d;margin-bottom:6px"></div>' +
    '<textarea data-r="texto" rows="3" style="width:100%;box-sizing:border-box;font:14px Georgia,serif;padding:6px;border:1px solid #1b1a17;background:#fbf6e8"></textarea>' +
    '<select data-r="tipo" style="width:100%;margin:6px 0;padding:4px;font:13px Georgia,serif">' +
      '<option value="">Tipo: detectar solo</option><option value="resultado">Resultado</option><option value="fichaje">Fichaje</option>' +
      '<option value="sobre">Sobre</option><option value="lesion">Lesión</option><option value="evolucion">Evolución</option>' +
      '<option value="gol_supertecnica">Gol / supertécnica</option><option value="mercado">Mercado / rumor</option><option value="aficion">Afición (La Grada)</option><option value="otro">Otro</option></select>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      boton('enviar', 'Enviar aviso', '#c8102e', '#fff') +
      boton('reporte', 'Reporte de partido', '#1b1a17', '#f4ecd8') +
      boton('grada', 'La Grada', '#f2c230', '#1b1a17') +
      boton('sync', 'Sincronizar', 'transparent', '#1b1a17') +
    '</div>' +
    '<div data-r="msg" style="margin-top:6px;font-style:italic;font-size:13px"></div>';
  document.body.appendChild(p);

  function boton(a, t, bg, c) {
    return '<button data-a="' + a + '" style="border:2px solid #1b1a17;background:' + bg + ';color:' + c +
      ';padding:4px 9px;cursor:pointer;font:13px Georgia,serif">' + t + '</button>';
  }
  function $(r) { return p.querySelector('[data-r="' + r + '"]'); }

  $('texto').value = textoInicial;
  $('estado').textContent = snap
    ? snap.club.nombre + ' · T' + snap.temporada + ' J' + snap.jornada +
      (snap.clasificacion.posicion ? ' · ' + snap.clasificacion.posicion + 'º con ' + snap.clasificacion.puntos + ' pts' : '') +
      ' · ' + snap.plantilla.length + ' jugadores'
    : 'No encuentro tu partida en este navegador: se enviará solo el texto.';

  /* ---------- Reporte del último partido ---------- */
  function reporte() {
    if (!snap) return null;
    var a = anterior && anterior.clasificacion, b = snap.clasificacion;
    if (a && b.pj === a.pj + 1) {
      var gf = b.gf - a.gf, gc = b.gc - a.gc;
      var res = gf > gc ? 'Victoria' : gf < gc ? 'Derrota' : 'Empate';
      var rival = anterior.proximo_rival;
      return {
        texto: res + ' ' + gf + '-' + gc + (rival ? ' contra ' + rival : '') + ' en la jornada ' + anterior.jornada +
          '. El ' + snap.club.nombre + ' queda ' + b.posicion + 'º con ' + b.puntos + ' puntos',
        tipo: 'resultado',
        jornada: anterior.jornada,
        datos: { marcador: gf + '-' + gc, rival: rival }
      };
    }
    return {
      texto: 'Parte de la jornada ' + snap.jornada + ': el ' + snap.club.nombre + ' es ' + (b.posicion || '?') + 'º con ' +
        b.puntos + ' puntos (' + b.g + 'V ' + b.e + 'E ' + b.p + 'D)' + (snap.proximo_rival ? '. Próximo rival: ' + snap.proximo_rival : ''),
      tipo: 'otro',
      jornada: snap.jornada
    };
  }

  /* ---------- Envío ---------- */
  function enviar(evento) {
    var cuerpo = { evento: evento, partida: snap };
    if (CFG.clave) cuerpo.clave = CFG.clave;
    var msg = $('msg');
    if (!CFG.webhook) {
      // Sin webhook: el periódico (que guarda tu token) publica en GitHub por nosotros
      if (!CFG.periodico) { msg.textContent = 'Falta la URL del periódico en la configuración.'; return; }
      window.open(CFG.periodico + '#publicar=' + encodeURIComponent(JSON.stringify({ evento: evento, partida: snap })), '_blank');
      if (snap) localStorage.setItem(MEMO, JSON.stringify(snap));
      anterior = snap;
      msg.textContent = '✔ Abierto el periódico en otra pestaña: allí se publica. Mira el aviso amarillo de arriba.';
      return;
    }
    msg.textContent = 'Enviando…';
    fetch(CFG.webhook, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(cuerpo) })
      .then(function () {
        if (snap) localStorage.setItem(MEMO, JSON.stringify(snap));
        anterior = snap;
        msg.textContent = '✔ Enviado a la redacción. Saldrá publicado en 1–2 minutos.';
      })
      .catch(function () {
        msg.textContent = 'PokéSoccer ha bloqueado el envío: abro la Redacción rápida del periódico.';
        abrirPeriodico(evento.texto_crudo);
      });
  }

  function abrirPeriodico(t) {
    if (CFG.periodico) window.open(CFG.periodico + '#redaccion=' + encodeURIComponent(t || ''), '_blank');
  }

  function evento(texto, tipo, extra) {
    var e = {
      version: 1, origen: location.hostname, via: 'bookmarklet', capturado: new Date().toISOString(),
      texto_crudo: String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 1000),
      jornada: snap ? snap.jornada : null
    };
    if (tipo) e.tipo = tipo;
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] != null) e[k] = extra[k]; });
    return e;
  }

  p.addEventListener('click', function (ev) {
    var a = ev.target.getAttribute && ev.target.getAttribute('data-a');
    if (!a) return;
    if (a === 'cerrar') { p.remove(); return; }
    if (a === 'enviar') {
      var t = $('texto').value.trim();
      if (!t) { $('msg').textContent = 'Escribe o selecciona primero el aviso.'; return; }
      enviar(evento(t, $('tipo').value || null));
    }
    if (a === 'reporte') {
      var r = reporte();
      if (!r) { $('msg').textContent = 'No encuentro tu partida en este navegador.'; return; }
      $('texto').value = r.texto; $('tipo').value = r.tipo === 'otro' ? 'otro' : 'resultado';
      enviar(evento(r.texto, r.tipo, { jornada: r.jornada, datos: r.datos }));
    }
    if (a === 'grada') {
      var ms = (snap && snap.aficion) || [];
      if (!ms.length) { $('msg').textContent = 'No hay mensajes de la afición en tu partida.'; return; }
      var top = ms.slice().sort(function (x, y) { return (y.likes || 0) - (x.likes || 0); }).slice(0, 3);
      enviar(evento('Mensajes de la afición: ' + top.map(function (m) { return '@' + (m.usuario || m.autor) + ': «' + m.texto + '»'; }).join(' · '), 'aficion'));
    }
    if (a === 'sync') {
      if (!snap) { $('msg').textContent = 'No encuentro tu partida en este navegador.'; return; }
      enviar(evento('Sincronización de la partida', 'sync'));
    }
  });
})();
