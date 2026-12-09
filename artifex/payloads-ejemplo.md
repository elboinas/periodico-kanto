# Payloads de ejemplo y formato de datos

Todo el periódico sale de **dos archivos** del repositorio, que solo escribe la GitHub Action:

| Archivo | Qué guarda | Quién lo actualiza |
|---|---|---|
| `noticias.json` | Todas las piezas publicadas, de la más nueva a la más vieja (máx. 300) | `scripts/publicar.js` |
| `partida.json` | El estado vivo: club, plantilla, **tabla completa**, resultados, **fichajes**, **afición**, tramas… | `scripts/publicar.js` con `partida.js` |

Va todo unificado en `partida.json`, sin un `tabla.json`, un `fichajes.json` ni un `aficionados.json` aparte. Así cada aviso actualiza todo en un único commit y la tabla, los fichajes y la afición nunca se desincronizan.

---

## 1. Formato de `partida.json` (lo nuevo)

```jsonc
{
  "club": { "nombre": "Atlético Paniagua", "nombre_fijo": "Atlético Paniagua", "manager": "elptoboinas", "formacion": "4-3-3" },
  "temporada": 1, "jornada": 2, "proximo_rival": "Real Unión Islas Naranja",

  "liga": {
    // Tabla completa: la pinta la web en la sección "Clasificación"
    "tabla": [
      { "pos": 1, "equipo": "Real Unión Islas Naranja", "yo": false, "pj": 1, "pg": 1, "pe": 0, "pp": 0,
        "gf": 4, "gc": 0, "dg": 4, "pts": 3, "forma": ["V"] },
      { "pos": 4, "equipo": "Atlético Paniagua", "yo": true, "pj": 1, "pg": 1, "pe": 0, "pp": 0,
        "gf": 2, "gc": 1, "dg": 1, "pts": 3, "forma": ["V"] }
      // … los 16 equipos
    ],
    "equipos":    [ { "nombre": "Unión Celeste", "media": 99, "tipos": ["Agua"], "color": "#1e3a8a", "formacion": "4-3-3", "elite": true } ],
    "resultados": { "jornada": 1, "partidos": [
      { "local": "Atlético Paniagua", "visitante": "Club Pradera", "goles_local": 2, "goles_visitante": 1 },
      { "local": "Real Unión Islas Naranja", "visitante": "Club Escarcha", "goles_local": 4, "goles_visitante": 0 }
    ] },
    "siguiente":  { "jornada": 2, "partidos": [ ["Real Unión Islas Naranja", "Atlético Paniagua"] ] }
  },

  "fichajes": [
    { "id": "f-1-…", "tipo": "alta", "propio": true,  "club": "Atlético Paniagua", "jugador": "Primeape",
      "posicion": "DFC", "media": 68, "rareza": "común", "precio": "€1,5M", "temporada": 1, "jornada": 1 },
    { "id": "f-1-…", "tipo": "alta", "propio": false, "club": "Club Escarcha", "jugador": "Weezing",
      "precio": "€2,1M", "temporada": 1, "jornada": 2 }
  ],

  "aficion": {
    "termometro": "indignada",          // indignada · escéptica · expectante · entregada
    "mensajes": [
      { "id": "1796833754533.4238", "autor": "Nidoran♀", "usuario": "nidoran_f_socia",
        "texto": "Las gradas se caen a trozos…", "animo": -1, "likes": 415, "compartidos": 14, "jornada": 1 }
    ]
  }
}
```

**Cómo se calculan los resultados de los demás equipos:** el juego no guarda marcadores ajenos, pero sí la tabla y el calendario. Cuando llega una instantánea con una jornada más, `partida.js` compara los goles a favor de cada equipo con los de la instantánea anterior y reconstruye cada marcador. Con eso también lleva la racha (`forma`) de los 16 equipos.

**De dónde sale cada dato del guardado** (`pokesoccer_v5`, solo lectura):

| Dato | Campo del juego |
|---|---|
| Tabla | `league.table` + `league.teams` |
| Calendario | `league.fx[jornada]` |
| Fichajes (nuestros y ajenos) | `news[]`, frases del tipo «X ficha a Y por €Z» (`kind: "me"` = nuestros) |
| Mensajes de aficionados | `posts[]` (`n`, `h`, `t`, `lk`, `rt`, `m`) |

---

## 2. Eventos que manda el bookmarklet o el userscript

Todos tienen la misma forma: `{ "clave", "evento", "partida" }`. Aquí `partida` es la instantánea completa del guardado, con `liga`, `fichajes_juego` y `aficion`; por brevedad se abrevia.

### a) Partido
```json
{ "clave": "kanto-2026",
  "evento": { "tipo": "resultado", "texto_crudo": "Victoria 2-1 contra Club Pradera en la jornada 1. El Atlético Paniagua queda 4º con 3 puntos",
              "jornada": 1, "datos": { "marcador": "2-1", "rival": "Club Pradera" }, "via": "bookmarklet", "capturado": "2026-12-10T18:02:00Z" },
  "partida": { "jornada": 2, "liga": { "tabla": ["…"], "jugada": { "jornada": 1, "partidos": [["Atlético Paniagua","Club Pradera"], "…"] } }, "…": "…" } }
```
Publica la **crónica** de nuestro partido. Como `liga.jugada` es nueva, publica también **«La Liga»** con los resultados de los otros 7 partidos, y la tabla de la web se actualiza.

### b) Fichaje
```json
{ "evento": { "tipo": "fichaje", "texto_crudo": "¡Has fichado a Primeape por €1,5M!", "datos": { "pokemon": "Primeape" }, "via": "userscript" },
  "partida": { "fichajes_juego": [ { "texto": "aletico paniagua ficha a Primeape por €1,5M.", "propio": true, "jugador": "Primeape", "precio": "€1,5M", "jornada": 1 } ], "…": "…" } }
```
Publica la pieza de **Mercado** y añade el alta a la tabla **Fichajes → Nuestros**.

### c) Tabla / sincronización (sin noticia propia)
```json
{ "evento": { "tipo": "sync", "texto_crudo": "Sincronización de la partida", "via": "bookmarklet" }, "partida": { "…": "…" } }
```
No hay noticia principal: solo actualiza `partida.json` (tabla, plantilla, fichajes, afición). Si la instantánea trae novedades de la liga, también publica sus piezas automáticas.

### d) Otros equipos (fichajes ajenos)
El userscript lo detecta solo cuando aparece una frase nueva en `news[]` que no es nuestra:
```json
{ "evento": { "tipo": "sync", "texto_crudo": "Movimientos en el resto de la liga: Club Escarcha ficha a Weezing por €2,1M.", "via": "userscript" },
  "partida": { "fichajes_juego": [ { "texto": "Club Escarcha ficha a Weezing por €2,1M.", "propio": false, "club": "Club Escarcha", "jugador": "Weezing", "precio": "€2,1M" } ], "…": "…" } }
```
Publica **«Mercado de la liga»** y lo añade a **Fichajes → Resto de la liga**.

### e) Mensajes de aficionados → La Grada
Se manda con el botón **La Grada** del bookmarklet, o lo manda solo el userscript cuando entran posts nuevos:
```json
{ "evento": { "tipo": "aficion", "texto_crudo": "Mensajes de la afición: @nidoran_f_socia: «Las gradas se caen a trozos…» · @caterpie_dice_la_verdad: «Nuevo mánager, misma basura…»", "via": "bookmarklet" },
  "partida": { "aficion": [ { "id": "1796833754533.4238", "autor": "Nidoran♀", "usuario": "nidoran_f_socia", "texto": "Las gradas se caen a trozos y los vestuarios huelen a Grimer. ¿En qué se gastaron el dinero?", "animo": -1, "likes": 415 } ], "…": "…" } }
```
Publica la columna **«La Grada»**: cita a los fans más compartidos, mide el ánimo y lo relaciona con el momento del club. En la barra lateral, el termómetro y las 3 citas más compartidas se actualizan.

---

## 3. Lo que Artifex reenvía a GitHub

```json
{ "event_type": "aviso-pokesoccer",
  "client_payload": {
    "evento":  { "…sin la clave…": "" },
    "partida": { "…instantánea…": "" },
    "noticia": { "titular": "…", "subtitulo": "…", "cuerpo": ["…","…","…"], "seccion": "cronicas", "…": "…" },
    "extras":  [ { "titular": "…", "seccion": "liga", "…": "…" } ],
    "tramas":  [ { "id": "debut-liga", "texto": "Debut liguero ante Club Pradera", "estado": "cerrada" } ] } }
```

Si la IA falla o no manda `noticia` ni `extras`, la Action lo escribe todo con el redactor automático (`redactor.js` + `cronista.js`). El periódico se actualiza igual.

## 4. Probar sin Artifex

En GitHub: **Actions → Publicar aviso de PokéSoccer → Run workflow**, con un texto como `Derrota 0-3 contra Club Escarcha`. También puedes mandar a mano un `repository_dispatch` con cualquiera de los payloads de arriba:

```powershell
$cuerpo = Get-Content .\evento.json -Raw
Invoke-RestMethod -Method Post -Uri https://api.github.com/repos/elboinas/periodico-kanto/dispatches -Headers @{ Authorization = "Bearer $env:GITHUB_TOKEN"; Accept = "application/vnd.github+json" } -Body $cuerpo
```
