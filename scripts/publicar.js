#!/usr/bin/env node
/*
 * scripts/publicar.js — lo ejecuta GitHub Actions.
 *
 * Entrada (variable de entorno EVENTO = client_payload del repository_dispatch):
 *   {
 *     "evento":  { texto_crudo, tipo?, jornada?, datos?, via, capturado, ... },   ← obligatorio
 *     "partida": { instantánea del guardado: club, jornada, clasificacion, plantilla… },  ← opcional
 *     "noticia": { titular, subtitulo, cuerpo[], seccion, ... }  ← opcional: la redacta la IA de Artifex
 *     "tramas":  [ { id, texto, estado } ]                        ← opcional: también de la IA
 *   }
 * Con varios avisos a la vez: "eventos": [ … ] (el userscript los agrupa en un solo envío).
 * También acepta el formato antiguo (el evento suelto en el primer nivel) y TEXTO/JORNADA
 * para la prueba manual desde la pestaña Actions.
 *
 * Salida: noticias.json (+1 noticia, salvo evento "sync") y partida.json actualizado.
 */
'use strict';

var fs = require('fs');
var path = require('path');
var Redactor = require('../redactor.js');
var Partida = require('../partida.js');
var Cronista = require('../cronista.js');

var RAIZ = path.join(__dirname, '..');
var F_NOTICIAS = path.join(RAIZ, 'noticias.json');
var F_PARTIDA = path.join(RAIZ, 'partida.json');
var MAX_NOTICIAS = 300;

function fallar(msg) { console.error('::error::' + msg); process.exit(1); }
function leer(f, defecto) {
  if (!fs.existsSync(f)) return defecto;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { fallar(path.basename(f) + ' está corrupto: ' + e.message); }
}
function escribir(f, datos) { fs.writeFileSync(f, JSON.stringify(datos, null, 2) + '\n', 'utf8'); }

/* 1) Entrada ------------------------------------------------------------ */
var carga;
try {
  carga = process.env.EVENTO && process.env.EVENTO !== 'null' ? JSON.parse(process.env.EVENTO) : {};
} catch (e) { fallar('EVENTO no es JSON válido: ' + e.message); }

if (process.env.TEXTO) {
  carga = { evento: { version: 1, origen: 'pokesoccer.com', via: 'github-manual', capturado: new Date().toISOString(),
    texto_crudo: process.env.TEXTO, jornada: process.env.JORNADA || null } };
}
if (carga && !carga.evento && carga.texto_crudo) carga = { evento: carga }; // formato antiguo

// Varios avisos en un solo envío: se redactan uno a uno, en orden, dentro de la misma ejecución
if (carga && Array.isArray(carga.eventos) && carga.eventos.length) {
  var lote = carga.eventos.slice(0, 20), bien = 0;
  var hayFichaje = lote.some(function (e) { return e && e.tipo === 'fichaje'; });
  lote.forEach(function (e) {
    try {
      require('child_process').execFileSync(process.execPath, [__filename], {
        stdio: 'inherit',
        env: Object.assign({}, process.env, { TEXTO: '', EVENTO: JSON.stringify({ evento: e, partida: carga.partida, con_fichaje: hayFichaje }) })
      });
      bien++;
    } catch (err) { console.log('::warning::Un aviso del lote no se pudo publicar: ' + err.message); }
  });
  if (!bien) fallar('No se pudo publicar ningún aviso del lote.');
  process.exit(0);
}

var evento = carga && carga.evento;
if (!evento || typeof evento.texto_crudo !== 'string' || !evento.texto_crudo.trim()) fallar('El evento no trae "texto_crudo".');
if (evento.texto_crudo.length > 1000) fallar('El aviso supera los 1000 caracteres.');
delete evento.clave; delete carga.clave; // nunca se guarda la clave compartida

/* 2) Estado actual ------------------------------------------------------ */
var noticias = leer(F_NOTICIAS, { periodico: 'El Periódico de Kanto', actualizado: null, noticias: [] });
if (Array.isArray(noticias)) noticias = { periodico: 'El Periódico de Kanto', actualizado: null, noticias: noticias };
if (!Array.isArray(noticias.noticias)) noticias.noticias = [];
var partida = leer(F_PARTIDA, Partida.vacia());

// Copia nueva de la plantilla: partida.json todavía es la de otra persona → se empieza de cero
var REPO = process.env.GITHUB_REPOSITORY || '';
if (REPO && partida.repo && String(partida.repo).toLowerCase() !== REPO.toLowerCase()) {
  console.log('Copia nueva de la plantilla (' + partida.repo + ' → ' + REPO + '): empiezo un periódico vacío.');
  partida = Partida.vacia();
  noticias = { periodico: 'El Periódico de Kanto', actualizado: null, noticias: [] };
}
if (REPO) partida.repo = REPO;

// Si llega la primera instantánea real, fuera las noticias de ejemplo
var eraEjemplo = partida.ejemplo === true;

/* 3) Qué ha cambiado en la liga con esta instantánea --------------------- */
// "previa": partida.json con la instantánea ya aplicada, sin los efectos del evento todavía
var previa = Partida.actualizar(JSON.parse(JSON.stringify(partida)), { partida: carga.partida });
var nov = Partida.novedades(partida, previa);
var ctx = Partida.contexto(previa);
// Géneros de las últimas piezas, para no repetir formato (crónica, opinión, claves…)
var recientes = noticias.noticias.slice(0, 4).map(function (n) { return n.formato || 'cronica'; });
var jornadaDefecto = previa.jornada || noticias.noticias.reduce(function (m, n) { return Math.max(m, +n.jornada || 0); }, 0) || 1;

/* 4) Noticia principal (la del evento) ---------------------------------- */
var noticia = null;
var ia = validarIA(carga.noticia);
if (carga.noticia && !ia.ok) console.log('::warning::Noticia de la IA descartada (' + ia.error + '). Uso el redactor automático.');

// "Previa…" (lo manda el userscript antes de cada jornada, o un aviso que empiece así)
if (!evento.tipo && /^\s*previa\b/i.test(evento.texto_crudo)) evento.tipo = 'previa';

if (evento.tipo !== 'sync') {
  var base;
  if (evento.tipo === 'previa') {
    base = Cronista.previa(previa);
    if (!base) evento.tipo = 'otro';
  }
  if (evento.tipo === 'aficion') {
    // Mensajes de la afición → columna "La Grada"
    var msgs = nov.mensajes.length ? nov.mensajes : (previa.aficion.mensajes || []).slice(0, 5);
    base = Cronista.grada(msgs, previa);
    nov.mensajes = []; // ya cubiertos
  }
  if (!base) base = Redactor.redactar(evento.tipo === 'aficion' ? Object.assign({}, evento, { tipo: 'otro' }) : evento,
    { jornadaPorDefecto: jornadaDefecto, partida: ctx, recientes: recientes });
  base.fuente = Object.assign({}, base.fuente, { via: evento.via || base.fuente.via, texto_crudo: evento.texto_crudo });
  noticia = ia.ok
    // La IA manda en el texto; id, fecha y fuente los pone el sistema
    ? Object.assign({}, base, ia.noticia, { id: base.id, fecha: base.fecha, fuente: base.fuente, redactado_por: 'ia' })
    : base;
}

/* 5) Piezas extra: resto de la liga, mercado de los rivales, La Grada ------- */
var extras = [];
(Array.isArray(carga.extras) ? carga.extras : []).slice(0, 3).forEach(function (x, i) {
  var v = validarIA(x);
  if (!v.ok) return console.log('::warning::Extra ' + i + ' de la IA descartado (' + v.error + ').');
  var b = Redactor.redactar({ texto_crudo: v.noticia.titular, capturado: evento.capturado }, { jornadaPorDefecto: jornadaDefecto });
  extras.push(Object.assign({}, b, v.noticia, { redactado_por: 'ia', fuente: { origen: 'pokesoccer.com', via: 'ia-extra', texto_crudo: '' } }));
});
var cubre = function (sec) { return extras.some(function (x) { return x.seccion === sec; }); };

if (nov.resultados && !cubre('liga')) extras.push(Cronista.jornadaLiga(nov.resultados, previa));
var rivales = nov.fichajes.filter(function (f) { return !f.propio; });
if (rivales.length && !cubre('mercado')) extras.push(Cronista.mercadoLiga(rivales, previa));
if (nov.mensajes.length && !cubre('grada')) extras.push(Cronista.grada(nov.mensajes, previa));
// Fichajes propios que no llegaron como evento (p. ej. con "Sincronizar")
if (evento.tipo !== 'fichaje' && !carga.con_fichaje) nov.fichajes.filter(function (f) { return f.propio && f.tipo !== 'baja'; }).slice(0, 2).forEach(function (f) {
  extras.push(Redactor.redactar({ texto_crudo: '¡Has fichado a ' + f.jugador + (f.precio ? ' por ' + f.precio : '') + '!', tipo: 'fichaje', capturado: evento.capturado, jornada: f.jornada },
    { jornadaPorDefecto: jornadaDefecto, partida: ctx, recientes: recientes }));
});

/* 6) Publicar ------------------------------------------------------------ */
var publicadas = [noticia].concat(extras).filter(Boolean).filter(function (n) {
  if (noticias.noticias.some(function (x) { return x.id === n.id; })) { console.log('Ya publicada: ' + n.id); return false; }
  return true;
});
if (publicadas.length) {
  if (eraEjemplo && carga.partida) noticias.noticias = [];
  noticias.noticias = publicadas.concat(noticias.noticias).slice(0, MAX_NOTICIAS);
  noticias.actualizado = new Date().toISOString();
}

partida = Partida.actualizar(partida, {
  partida: carga.partida, evento: evento, noticia: noticia, tramas: carga.tramas
});

if (publicadas.length) escribir(F_NOTICIAS, noticias);
escribir(F_PARTIDA, partida);

var titular = publicadas.length ? publicadas.map(function (n) { return '[' + n.seccion + '] ' + n.titular; }).join(' · ') : 'Partida sincronizada';
console.log('Publicado: ' + titular);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'titular=' + titular.replace(/[\r\n]/g, ' ') + '\n');

/* ---------------------------------------------------------------------- */
function validarIA(n) {
  if (!n || typeof n !== 'object') return { ok: false, error: 'sin noticia' };
  var SECC = Object.keys(Redactor.SECCIONES), TIPOS = Object.keys(Redactor.TIPOS);
  var txt = function (v, max) { return typeof v === 'string' && v.trim() && v.length <= max; };
  if (!txt(n.titular, 140)) return { ok: false, error: 'titular' };
  if (!txt(n.subtitulo, 300)) return { ok: false, error: 'subtitulo' };
  var cuerpo = Array.isArray(n.cuerpo) ? n.cuerpo : typeof n.cuerpo === 'string' ? n.cuerpo.split(/\n{2,}/) : [];
  cuerpo = cuerpo.filter(function (p) { return typeof p === 'string' && p.trim(); }).map(function (p) { return p.trim().slice(0, 1500); }).slice(0, 8);
  if (cuerpo.length < 2) return { ok: false, error: 'cuerpo' };
  var limpia = {
    titular: n.titular.trim(),
    subtitulo: n.subtitulo.trim(),
    cuerpo: cuerpo,
    seccion: SECC.indexOf(n.seccion) !== -1 ? n.seccion : undefined,
    tipo_elemental: TIPOS.indexOf(n.tipo_elemental) !== -1 ? n.tipo_elemental : undefined,
    urgencia: /^(alta|media|baja)$/.test(n.urgencia) ? n.urgencia : undefined,
    pokemon_protagonista: txt(n.pokemon_protagonista, 40) ? n.pokemon_protagonista : undefined,
    supertecnica: txt(n.supertecnica, 60) ? n.supertecnica : undefined,
    rival: txt(n.rival, 80) ? n.rival : undefined,
    marcador: typeof n.marcador === 'string' && /^\d{1,2}-\d{1,2}$/.test(n.marcador) ? n.marcador : undefined,
    etiquetas: Array.isArray(n.etiquetas) ? n.etiquetas.filter(function (e) { return txt(e, 40); }).slice(0, 8) : undefined
  };
  Object.keys(limpia).forEach(function (k) { if (limpia[k] === undefined) delete limpia[k]; });
  return { ok: true, noticia: limpia };
}
