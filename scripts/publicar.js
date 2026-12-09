#!/usr/bin/env node
/*
 * scripts/publicar.js — lo ejecuta GitHub Actions.
 * Lee el evento (variable de entorno EVENTO, JSON) o un texto suelto (TEXTO),
 * lo redacta con redactor.js y lo añade al principio de noticias.json.
 *
 * Uso local de prueba:
 *   EVENTO='{"texto_crudo":"¡Has fichado a Charizard!"}' node scripts/publicar.js
 */
'use strict';

var fs = require('fs');
var path = require('path');
var Redactor = require('../redactor.js');

var RAIZ = path.join(__dirname, '..');
var ARCHIVO = path.join(RAIZ, 'noticias.json');
var MAX_NOTICIAS = 300;

function fallar(msg) {
  console.error('::error::' + msg);
  process.exit(1);
}

// 1) Leer el evento
var evento;
try {
  evento = process.env.EVENTO && process.env.EVENTO !== 'null' ? JSON.parse(process.env.EVENTO) : {};
} catch (e) {
  fallar('EVENTO no es JSON válido: ' + e.message);
}
// Artifex puede mandar el evento envuelto en { evento: {...} }
if (evento && evento.evento && typeof evento.evento === 'object') evento = evento.evento;

if (process.env.TEXTO) {
  evento = {
    version: 1,
    origen: 'pokesoccer.com',
    via: 'github-manual',
    capturado: new Date().toISOString(),
    texto_crudo: process.env.TEXTO,
    jornada: process.env.JORNADA || null
  };
}

if (!evento || typeof evento.texto_crudo !== 'string' || !evento.texto_crudo.trim()) {
  fallar('El evento no trae "texto_crudo".');
}
if (evento.texto_crudo.length > 1000) fallar('El aviso supera los 1000 caracteres.');

// Nunca guardamos la clave compartida en el repositorio público.
delete evento.clave;

// 2) Leer noticias.json
var datos = { periodico: 'El Periódico de Kanto', actualizado: null, noticias: [] };
if (fs.existsSync(ARCHIVO)) {
  try {
    var leido = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
    datos = Array.isArray(leido) ? { periodico: datos.periodico, actualizado: null, noticias: leido } : leido;
    if (!Array.isArray(datos.noticias)) datos.noticias = [];
  } catch (e) {
    fallar('noticias.json está corrupto: ' + e.message);
  }
}

// 3) Redactar
var jornadaActual = datos.noticias.reduce(function (m, n) { return Math.max(m, +n.jornada || 0); }, 0) || 1;
var noticia = Redactor.redactar(evento, { jornadaPorDefecto: jornadaActual });

if (datos.noticias.some(function (n) { return n.id === noticia.id; })) {
  console.log('Aviso repetido (' + noticia.id + '): no se publica de nuevo.');
  process.exit(0);
}

// 4) Guardar
datos.noticias.unshift(noticia);
datos.noticias = datos.noticias.slice(0, MAX_NOTICIAS);
datos.actualizado = new Date().toISOString();
fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 2) + '\n', 'utf8');

console.log('Publicada: [' + noticia.seccion + '] ' + noticia.titular);
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, 'titular=' + noticia.titular.replace(/[\r\n]/g, ' ') + '\n');
}
