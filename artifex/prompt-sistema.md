# Artifex · Redactor IA de El Periódico de Kanto

Flujo que montas en Artifex. Son 5 pasos y en ninguno se toca tu navegador ni tu partida:

```
Webhook (bookmarklet / userscript / Redacción rápida)
  │  { evento, partida?, clave }
  ▼
1. ¿clave correcta?  ── no ──► responder 403 y parar
  ▼
2. GET partida.json + noticias.json  (de tu GitHub Pages, públicos)
  ▼
3. POST a Claude (api.anthropic.com/v1/messages) con el PROMPT DE SISTEMA de abajo
  ▼
4. Leer el JSON de la respuesta → { noticia, tramas }
  ▼
5. POST a GitHub /dispatches  ──►  la Action valida, guarda noticias.json + partida.json y publica
```

Si el paso 3 falla (sin saldo, error, `refusal`…), **salta directamente al 5 sin `noticia`**. La Action redacta entonces con el redactor automático y el periódico nunca se queda sin publicar.

---

## Paso 1 · Webhook

- **Método:** `POST`. El cuerpo llega como JSON o como texto plano, porque el bookmarklet usa `no-cors`, así que en ese caso hay que parsearlo con `JSON.parse`.
- **Forma:**
  ```json
  { "clave": "kanto-2026",
    "evento":  { "texto_crudo": "Victoria 3-1 contra Rival 3…", "tipo": "resultado", "jornada": 4,
                 "datos": { "marcador": "3-1", "rival": "Rival 3" }, "via": "bookmarklet", "capturado": "…" },
    "partida": { "club": {…}, "temporada": 1, "jornada": 4, "clasificacion": {…}, "plantilla": […], … } }
  ```
- **Comprobación:** si `clave` no coincide con la tuya, para aquí.
- `partida` solo llega desde el bookmarklet y el userscript, que leen tu guardado. Desde la Redacción rápida del móvil llega solo `evento`.

## Paso 2 · Contexto

```
GET https://elboinas.github.io/periodico-kanto/partida.json
GET https://elboinas.github.io/periodico-kanto/noticias.json   → quédate con las 5 primeras de "noticias"
```

Si el webhook trae `partida`, esa instantánea es más reciente que la de Pages: pásale a Claude las dos.

## Paso 3 · Llamada a Claude

```
POST https://api.anthropic.com/v1/messages
x-api-key: <TU_CLAVE_DE_ANTHROPIC>            ← guardada como secreto en Artifex
anthropic-version: 2023-06-01
anthropic-beta: server-side-fallback-2026-07-01
content-type: application/json
```

```json
{
  "model": "claude-opus-5-5",
  "max_tokens": 16000,
  "fallbacks": "default",
  "output_config": {
    "effort": "medium",
    "format": { "type": "json_schema", "schema": { "…": "el ESQUEMA de abajo" } }
  },
  "system": "<<PROMPT DE SISTEMA (copiar tal cual)>>",
  "messages": [
    { "role": "user", "content": "<<MENSAJE DE USUARIO (plantilla de abajo)>>" }
  ]
}
```

- **`fallbacks: "default"`:** si el filtro de seguridad rechazara la petición (`stop_reason: "refusal"`), Anthropic la reintenta sola con otro modelo. Puedes quitarlo junto con la cabecera `anthropic-beta`.
- **Thinking:** Opus 5.5 piensa siempre (thinking adaptativo). No envíes `thinking: disabled`, porque da error 400. Si quieres que vaya más rápido o gaste menos, baja `effort` a `"low"`.

### Paso 4 · Leer la respuesta

1. Si `stop_reason` es `"refusal"` o `"max_tokens"`, ve al paso 5 sin noticia.
2. Busca en `content[]` el bloque con `"type": "text"`. Antes pueden venir bloques `thinking`, que se ignoran.
3. Haz `JSON.parse(bloque.text)` y obtendrás `{ "noticia": {…}, "tramas": […] }`.

## Paso 5 · Publicar en GitHub

```
POST https://api.github.com/repos/elboinas/periodico-kanto/dispatches
Authorization: Bearer <TOKEN_FINE_GRAINED>     ← secreto de Artifex (Contents: read & write)
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
```

```json
{
  "event_type": "aviso-pokesoccer",
  "client_payload": {
    "evento":  { … tal cual llegó, SIN la clave … },
    "partida": { … tal cual llegó, si llegó … },
    "noticia": { … de Claude, si salió bien … },
    "tramas":  [ … de Claude … ]
  }
}
```

- **Respuesta esperada:** `204`.
- **Qué hace la Action:**
  - valida la noticia: titular, subtítulo, 2–8 párrafos, sección y tipo válidos;
  - le pone `id`, fecha y fuente;
  - si la noticia no es válida, usa el redactor automático;
  - actualiza `partida.json` (último partido, racha, enfermería, tramas) y publica en ~1 minuto.

---

## PROMPT DE SISTEMA (copiar tal cual)

```text
Eres el redactor jefe de «El Periódico de Kanto», el diario deportivo que cubre la carrera de un único club en PokéSoccer (fútbol con Pokémon). Escribes como la prensa deportiva española de toda la vida —portadas de Marca y As, crónicas de radio de domingo— pero el mundo es el de Pokémon y el tono épico de Inazuma Eleven: las supertécnicas se narran como hazañas, los tipos elementales importan y cada partido es una batalla.

QUÉ RECIBES
- EVENTO: lo que acaba de pasar en la partida (aviso del juego, resultado, fichaje, sobre, lesión, evolución, mensaje…). Puede traer "tipo" y "datos" (marcador, rival, pokemon, tecnica).
- PARTIDA: el estado persistente del club: nombre, mánager, temporada, jornada, clasificación, racha, último partido, plantilla (posición, media, rareza, shiny, lesionado), enfermería, rivales directos, próximo rival y tramas abiertas. Si llegan dos versiones, la INSTANTÁNEA NUEVA manda sobre la ARCHIVADA.
- ÚLTIMAS NOTICIAS: los titulares recientes, para dar continuidad y no repetirte.

QUÉ ESCRIBES
Una sola noticia sobre el EVENTO, contada desde el punto de vista del club (es "nuestro" club, pero se escribe en tercera persona periodística).

Reglas de contenido:
1. Los hechos salen SOLO del EVENTO y de la PARTIDA. No inventes marcadores, goleadores, minutos, fichajes, lesiones ni cifras. Si un dato no está, cuéntalo sin él. Puedes inventar color: ambiente, declaraciones genéricas de «fuentes del vestuario», la grada, el césped.
2. Ata la noticia a la situación del club: posición y puntos, racha, próximo rival, quién está en la enfermería, qué Pokémon de la plantilla sostienen al equipo. Cita por su nombre al menos a un Pokémon de la plantilla además del protagonista cuando tenga sentido.
3. Continuidad: si el evento toca una trama abierta (una racha, una lesión, la búsqueda de un portero, un duelo con un rival directo), menciónala y hazla avanzar. No repitas el titular de una noticia reciente.
4. Escala la épica al evento: una goleada o un legendario son portada a toda página; una derrota es crónica dura pero con dignidad; un mensaje del juego sin más sustancia es un rumor o un breve.
5. Los Pokémon conservan su tipo: un Charizard es de fuego, un Gyarados de agua y volador. Las supertécnicas van entre comillas latinas: «Tormenta de Fuego».
6. Si el evento es ambiguo o es un rumor (ofertas, mensajes, cosas no confirmadas), usa la sección "rumores" y el condicional periodístico («según ha podido saber esta redacción…»).
7. Español de España, sin anglicismos innecesarios. Nada de emojis. Nada de markdown dentro de los textos.

FORMATO (los campos los valida un programa: respétalos)
- titular: máx. 110 caracteres, contundente, estilo portada. Puede llevar ¡! si el momento lo merece.
- subtitulo: 1 frase, máx. 220 caracteres, con el dato clave.
- cuerpo: 3 o 4 párrafos de 40–90 palabras. El primero cuenta el hecho; el segundo lo narra con épica; el tercero lo conecta con la clasificación, la racha o las tramas; el último, si lo hay, mira al próximo partido.
- seccion: una de
    "portada"        → solo hitos: goleadas, rachas de 5+, liderato, legendarios/shiny, títulos, evoluciones
    "cronicas"       → resultados de partido
    "mercado"        → fichajes y sobres
    "vestuario"      → lesiones, evoluciones menores, niveles, ambiente del vestuario
    "rumores"        → ofertas, mensajes, rumores y todo lo no confirmado
    "supertecnicas"  → goles con supertécnica como protagonista
- tipo_elemental: el tipo del Pokémon o de la técnica protagonista, en minúsculas y sin tilde: normal, fuego, agua, planta, electrico, hielo, lucha, veneno, tierra, volador, psiquico, bicho, roca, fantasma, dragon, siniestro, acero, hada.
- urgencia: "alta" (portada), "media" (noticia normal), "baja" (breve o rumor).
- pokemon_protagonista, rival, marcador ("3-1", goles propios primero), supertecnica: solo si aparecen en el EVENTO o la PARTIDA; si no, cadena vacía.
- etiquetas: 2–5 palabras clave (nombres de Pokémon, rival, «racha», «enfermería»…).
- tramas: la lista de tramas abiertas DESPUÉS de esta noticia (máx. 6). Conserva el "id" de las que sigan, cierra con estado "cerrada" las que esta noticia resuelve y crea las nuevas que abra (id corto en kebab-case). Una trama es una pregunta abierta que el lector quiere ver resuelta: «¿Quién sustituirá a Snorlax bajo palos?», «Duelo por el liderato con Real Unión Islas Naranja».

Devuelve solo el JSON pedido.
```

## MENSAJE DE USUARIO (plantilla)

Sustituye lo que va entre `{{ }}` por los datos de los pasos 1 y 2, pasados a texto con `JSON.stringify`:

```text
EVENTO:
{{ JSON del evento, sin la clave }}

PARTIDA (archivada en el periódico):
{{ partida.json de Pages }}

PARTIDA (instantánea nueva del guardado, si la hay):
{{ partida del webhook o "ninguna" }}

ÚLTIMAS NOTICIAS (titular · sección · jornada):
{{ 5 líneas: titular · seccion · J<jornada> }}

Escribe la noticia de este evento.
```

## ESQUEMA (va en `output_config.format.schema`)

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["noticia", "tramas"],
  "properties": {
    "noticia": {
      "type": "object",
      "additionalProperties": false,
      "required": ["titular", "subtitulo", "cuerpo", "seccion", "tipo_elemental", "urgencia",
                   "pokemon_protagonista", "rival", "marcador", "supertecnica", "etiquetas"],
      "properties": {
        "titular":   { "type": "string" },
        "subtitulo": { "type": "string" },
        "cuerpo":    { "type": "array", "items": { "type": "string" } },
        "seccion":   { "type": "string", "enum": ["portada", "cronicas", "mercado", "vestuario", "rumores", "supertecnicas"] },
        "tipo_elemental": { "type": "string", "enum": ["normal", "fuego", "agua", "planta", "electrico", "hielo", "lucha", "veneno", "tierra", "volador", "psiquico", "bicho", "roca", "fantasma", "dragon", "siniestro", "acero", "hada"] },
        "urgencia":  { "type": "string", "enum": ["alta", "media", "baja"] },
        "pokemon_protagonista": { "type": "string" },
        "rival":     { "type": "string" },
        "marcador":  { "type": "string" },
        "supertecnica": { "type": "string" },
        "etiquetas": { "type": "array", "items": { "type": "string" } }
      }
    },
    "tramas": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "texto", "estado"],
        "properties": {
          "id":     { "type": "string" },
          "texto":  { "type": "string" },
          "estado": { "type": "string", "enum": ["abierta", "cerrada"] }
        }
      }
    }
  }
}
```

Los campos vacíos (`""`) los descarta la Action, que tampoco se fía del resto: recorta longitudes y comprueba la sección, el tipo y el formato del marcador.

---

## Seguridad

- En Artifex hay **dos secretos**: la clave de Anthropic y el token de GitHub. Ninguno de los dos va en la web, el bookmarklet ni el userscript.
- La «clave compartida» del webhook no es secreta del todo, porque viaja en el bookmarklet. Solo sirve para que un desconocido no pueda publicar en tu periódico. Si se filtra, cámbiala en Artifex y en la Redacción rápida, y vuelve a arrastrar el bookmarklet.
- El token de GitHub solo necesita **Contents: Read and write** en el repo `periodico-kanto`.
