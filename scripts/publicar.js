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

var evento = carga && carga.evento;
if (!evento || typeof evento.texto_crudo !== 'string' || !evento.texto_crudo.trim()) fallar('El evento no trae "texto_crudo".');
if (evento.texto_crudo.length > 1000) fallar('El aviso supera los 1000 caracteres.');
delete evento.clave; delete carga.clave; // nunca se guarda la clave compartida

/* 2) Estado actual ------------------------------------------------------ */
var noticias = leer(F_NOTICIAS, { periodico: 'El Periódico de Kanto', actualizado: null, noticias: [] });
if (Array.isArray(noticias)) noticias = { periodico: 'El Periódico de Kanto', actualizado: null, noticias: noticias };
if (!Array.isArray(noticias.noticias)) noticias.noticias = [];
var partida = leer(F_PARTIDA, Partida.vacia());

// Si llega la primera instantánea real, fuera las noticias de ejemplo
var eraEjemplo = partida.ejemplo === true;

/* 3) Noticia ------------------------------------------------------------ */
var noticia = null;
if (evento.tipo !== 'sync') {
  // Contexto con la instantánea ya aplicada (sin efectos del evento todavía)
  var previa = Partida.actualizar(JSON.parse(JSON.stringify(partida)), { partida: carga.partida });
  var jornadaDefecto = previa.jornada || noticias.noticias.reduce(function (m, n) { return Math.max(m, +n.jornada || 0); }, 0) || 1;
  var base = Redactor.redactar(evento, { jornadaPorDefecto: jornadaDefecto, partida: Partida.contexto(previa) });
  noticia = base;

  var ia = validarIA(carga.noticia);
  if (ia.ok) {
    // La IA manda en el texto; id, fecha, firma y fuente los pone el sistema
    noticia = Object.assign({}, base, ia.noticia, {
      id: base.id, fecha: base.fecha, fuente: base.fuente, redactado_por: 'ia'
    });
  } else if (carga.noticia) {
    console.log('::warning::Noticia de la IA descartada (' + ia.error + '). Uso el redactor automático.');
  }

  if (noticias.noticias.some(function (n) { return n.id === noticia.id; })) {
    console.log('Aviso repetido (' + noticia.id + '): no se publica de nuevo.');
    process.exit(0);
  }
  if (eraEjemplo && carga.partida) noticias.noticias = [];
  noticias.noticias.unshift(noticia);
  noticias.noticias = noticias.noticias.slice(0, MAX_NOTICIAS);
  noticias.actualizado = new Date().toISOString();
}

/* 4) Partida ------------------------------------------------------------ */
partida = Partida.actualizar(partida, {
  partida: carga.partida, evento: evento, noticia: noticia, tramas: carga.tramas
});

if (noticia) escribir(F_NOTICIAS, noticias);
escribir(F_PARTIDA, partida);

var titular = noticia ? '[' + noticia.seccion + '] ' + noticia.titular : 'Partida sincronizada';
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
