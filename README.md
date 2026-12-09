# El Periódico de Kanto

Diario deportivo retro-editorial que publica automáticamente como noticias los avisos de mis partidas en **PokéSoccer** (`pokesoccer.com`).
Web estática (HTML + CSS + JS puros) alojada en GitHub Pages. Sin frameworks ni proceso de build.

```
periodico-kanto/
├── index.html                  ← la web
├── styles.css
├── app.js                      ← carga, filtros, lector, mesa de redacción
├── redactor.js                 ← aviso crudo → noticia (lo usan la web Y GitHub Actions)
├── noticias.json               ← la "base de datos" del periódico
├── scripts/publicar.js         ← lo ejecuta GitHub Actions para añadir una noticia
├── .github/workflows/publicar.yml
└── herramientas/pokesoccer-kanto.user.js   ← captura semiautomática (Tampermonkey)
```

---

## 1. Arquitectura

```
 pokesoccer.com (tu navegador)
 │
 │  a) Bookmarklet "📰 Enviar a Kanto"  (1 clic: lee el aviso visible o el texto seleccionado)
 │  b) Userscript Tampermonkey          (detecta los avisos solo y te pide "Publicar")
 │  c) Panel "Redacción" de la web      (pegas el aviso a mano)
 │
 ▼  POST  { evento JSON }               ← SIN token: solo la URL del webhook + clave opcional
 Artifex (webhook)
 │   1. comprueba la clave compartida
 │   2. (opcional) filtra / enriquece
 │   3. POST https://api.github.com/repos/USUARIO/REPO/dispatches   ← CON el token (guardado en Artifex)
 ▼
 GitHub Actions  (.github/workflows/publicar.yml)
 │   node scripts/publicar.js  → redactor.js convierte el aviso en noticia
 │   commit de noticias.json   (con reintentos si llegan varios avisos a la vez)
 │   despliegue a GitHub Pages
 ▼
 https://USUARIO.github.io/periodico-kanto/   (la web relee noticias.json cada 2 min)
```

### Por qué así (y no escribiendo `noticias.json` directamente desde Artifex)

| | **Recomendado: `repository_dispatch`** | Alternativa: API *Contents* (`PUT /contents/noticias.json`) |
|---|---|---|
| Qué hace Artifex | 1 sola petición HTTP con el evento | GET del archivo + decodificar base64 + insertar + PUT con `sha` |
| Redacción de la noticia | En el repo (`redactor.js`), idéntica a la vista previa de la web | Tendrías que replicarla en Artifex |
| Avisos simultáneos | El workflow reintenta y no pierde ninguno | Choques de `sha` (409) que debes gestionar tú |
| Historial | Un commit por noticia | Igual |

Reglas de seguridad:

- **El token de GitHub solo vive en Artifex** (o en sus secretos). Nunca en el bookmarklet, el userscript ni la web: todo lo que está en GitHub Pages es público.
- Lo que sí viaja en el navegador es la **URL del webhook** y una **clave compartida** que Artifex comprueba. Si alguien las consigue, como mucho puede publicar noticias falsas (no tocar tu repo). Si pasa, cámbialas.
- Usa un **token fine-grained** limitado a ese único repositorio.
- El script borra el campo `clave` antes de guardar nada.

### Las vías de captura

**a) Bookmarklet (semiautomática, 1 clic).** Lo genera la propia web con tu configuración: *Redacción → Configuración de la conexión → arrastra «📰 Enviar a Kanto» a la barra de marcadores*. En `pokesoccer.com`:
1. Cuando salga un aviso, pulsa el marcador (o selecciona antes el texto del aviso).
2. El marcador busca la notificación visible (`[role=alert]`, `[aria-live]`, `.toast`, `[class*=notif]`, modales…) y te la enseña en un cuadro para que la corrijas.
3. La envía al webhook. Si la web de PokéSoccer bloquea la petición (CSP), abre el periódico con el aviso ya puesto en la mesa de redacción.

**b) Userscript (la vía recomendada, automática).** Instala [Tampermonkey](https://www.tampermonkey.net/) o Violentmonkey y crea un script nuevo con el contenido de `herramientas/pokesoccer-kanto.user.js`.

PokéSoccer guarda tu partida en el navegador (`localStorage`, clave `pokesoccer_v5` para la ranura 1) y la sincroniza con su nube. El userscript **solo lee** ese guardado cada 2 segundos y compara con la versión anterior:

| Cambio en el guardado | Noticia |
|---|---|
| `league.table[tu equipo].pj` sube | Resultado con marcador exacto (goles que suben) y rival (sacado de `league.fx`) |
| Pasas a 1.º en `league.table` | Liderato |
| 3/5/10 victorias seguidas | Racha |
| `league.season` sube | Campeón (si ibas 1.º) y nueva temporada |
| Jugador nuevo en `xi`/`bench` | Fichaje (o sobre, si a la vez bajan los `packs`), con rareza `legend` → "legendario" y `shiny` → "variocolor" |
| Mismo jugador (`id`) con otra especie (`sp`) | Evolución |
| Entrada nueva en `mail` | Correo del club |
| Entrada nueva en `mkt.offers` | Alerta de mercado |

También vigila el aviso emergente `#toast` de la web. Te muestra una pastilla con **Publicar / Ignorar**; desde el menú de la extensión puedes pasarlo a modo automático.
> Si PokéSoccer cambia el formato del guardado en una actualización, habrá que ajustar `detectar()` en el userscript.

**c) Panel manual.** Botón discreto **✎ Redacción** de la web: pegas el aviso, ves la noticia maquetada al momento y eliges *Publicar en este navegador* (solo borrador local) o *Enviar a Artifex* (publicación real).

---

## 2. Esquemas JSON

### Evento (lo que envían bookmarklet / userscript / panel → Artifex → GitHub)

```json
{
  "version": 1,
  "origen": "pokesoccer.com",
  "via": "bookmarklet",
  "capturado": "2026-12-09T18:02:00.000Z",
  "texto_crudo": "¡Has fichado a Charizard!",
  "jornada": 7,
  "url": "https://pokesoccer.com/club",
  "clave": "kanto-2026",
  "tipo": "fichaje",
  "datos": { "pokemon": "Charizard", "marcador": "3-1", "rival": "Team Rocket FC", "tecnica": "Tormenta de Fuego", "nivel": 25, "tipo_elemental": "fuego" }
}
```

| Campo | Obligatorio | Notas |
|---|---|---|
| `texto_crudo` | **sí** | El aviso tal cual (máx. 1000 caracteres). |
| `capturado` | recomendado | ISO 8601. Junto con el texto forma el `id`: el mismo aviso no se publica dos veces. |
| `via` | no | `bookmarklet` · `userscript` · `panel` · `prueba` · `github-manual` |
| `jornada` | no | Si falta: la busca en el texto ("Jornada 12") o usa la última publicada. |
| `clave` | no | La comprueba Artifex. Nunca se guarda. |
| `tipo` | no | Fuerza la clasificación: `fichaje` `sobre` `mercado` `resultado` `gol_supertecnica` `lesion` `evolucion` `nivel` `racha` `otro`. |
| `datos.*` | no | Si Artifex ya extrae datos, tienen prioridad sobre lo que deduce el redactor. |
| `seccion`, `urgencia` | no | Fuerzan sección / urgencia. |

> `repository_dispatch` admite como máximo 10 claves en el primer nivel de `client_payload`; este evento usa 10 como mucho.

### Noticia (cada elemento de `noticias.json → noticias[]`)

```json
{
  "id": "nk-20261208-175hcee",
  "fecha": "2026-12-08T18:02:00.000Z",
  "jornada": 7,
  "seccion": "mercado",
  "titular": "Golpe de mercado: Charizard aterriza en el vestuario",
  "subtitulo": "La afición ya sueña con ver a Charizard sobre el césped en la próxima jornada.",
  "cuerpo": ["Párrafo 1…", "Párrafo 2…", "Párrafo 3…"],
  "pokemon_protagonista": "Charizard",
  "tipo_elemental": "fuego",
  "urgencia": "media",
  "tipo_evento": "fichaje",
  "marcador": null,
  "supertecnica": null,
  "rival": null,
  "etiquetas": ["Mercado y Sobres", "Fuego", "Charizard"],
  "firma": "Sección de Deportes · Pueblo Paleta",
  "fuente": { "origen": "pokesoccer.com", "via": "bookmarklet", "texto_crudo": "¡Has fichado a Charizard!" }
}
```

| Campo | Valores |
|---|---|
| `seccion` | `portada` (Portada) · `mercado` (Mercado y Sobres) · `cronicas` (Crónicas de Liga) · `supertecnicas` (Supertécnicas) · `vestuario` (Enfermería y Vestuario) |
| `tipo_elemental` | `normal` `fuego` `agua` `planta` `electrico` `hielo` `lucha` `veneno` `tierra` `volador` `psiquico` `bicho` `roca` `fantasma` `dragon` `siniestro` `acero` `hada` |
| `urgencia` | `alta` (va a portada, parpadea "Urgente") · `media` · `baja` |
| `cuerpo` | Array de párrafos (la web también acepta un string con párrafos separados por línea en blanco). |

Archivo completo: `{ "periodico": "...", "actualizado": "ISO", "noticias": [ ...más reciente primero, máx. 300 ] }`.

### Cómo decide el redactor

| Si el aviso habla de… | `tipo_evento` | Sección |
|---|---|---|
| lesión, enfermería, baja, expulsión | `lesion` | Vestuario |
| evoluciona / ha evolucionado | `evolucion` | Portada (urgencia alta) |
| sube de nivel, nivel N | `nivel` | Vestuario |
| racha, seguidas, líderes, ascenso (sin marcador) | `racha` | Portada |
| marcador `3-1`, victoria, derrota, empate | `resultado` | Crónicas (goleada de 3+ → Portada) |
| sobre, pack, has abierto | `sobre` | Mercado (legendario/variocolor → Portada) |
| fichado, has conseguido, se une | `fichaje` | Mercado |
| mercado, oferta, subasta, precio | `mercado` | Mercado |
| gol, marca, supertécnica | `gol_supertecnica` | Supertécnicas |

El tipo elemental sale del Pokémon (Pokédex mínima en `redactor.js` → `POKEDEX`, añade los tuyos) o de la supertécnica ("Tormenta de **Fuego**" → fuego, "**Hidro**bomba" → agua…).

---

## 3. Puesta en marcha (hoy mismo)

### Paso 1 · Crear el repo y activar Pages
1. En GitHub: **New repository** → nombre `periodico-kanto` → **Public** → *Create*.
2. **Add file → Upload files** → arrastra *todo el contenido* de esta carpeta (incluida la carpeta oculta `.github`; si el explorador no la muestra, créala a mano con *Add file → Create new file* y la ruta `.github/workflows/publicar.yml`). Commit en `main`.
3. **Settings → Pages → Build and deployment → Source: _GitHub Actions_.**
4. **Actions**: verás *Publicar en El Periódico de Kanto* ejecutándose por el push. Al terminar, la web está en `https://TU_USUARIO.github.io/periodico-kanto/`.

### Paso 2 · Primera prueba sin Artifex (comprueba el workflow)
**Actions → Publicar en El Periódico de Kanto → Run workflow** → texto `¡Has fichado a Charizard!` → *Run*.
En ~1 minuto habrá un commit nuevo en `noticias.json` y la noticia saldrá en la web (recarga la página).

### Paso 3 · Token de GitHub (solo para Artifex)
1. GitHub → avatar → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. *Repository access*: **Only select repositories** → `periodico-kanto`.
3. *Permissions → Repository permissions → **Contents: Read and write*** (es lo que exige `repository_dispatch`). Nada más.
4. Caducidad: 90 días, por ejemplo. Copia el token (`github_pat_…`) y guárdalo **solo** en Artifex.

### Paso 4 · Flujo en Artifex
Crea un flujo con estos pasos (los nombres exactos dependen de Artifex; la idea es la misma en cualquier herramienta de automatización con webhooks):

1. **Disparador: Webhook (POST)**. Copia su URL pública. Acepta el cuerpo como JSON; si llega como texto (el bookmarklet envía `text/plain` para esquivar CORS), añade un paso *Parse JSON* sobre el cuerpo.
2. **Condición**: `body.clave == "tu-clave"` → si no coincide, termina. (Y que `body.texto_crudo` no esté vacío.)
3. **Acción: HTTP Request**
   - Método: `POST`
   - URL: `https://api.github.com/repos/TU_USUARIO/periodico-kanto/dispatches`
   - Cabeceras:
     ```
     Authorization: Bearer {{secreto GITHUB_TOKEN}}
     Accept: application/vnd.github+json
     X-GitHub-Api-Version: 2022-11-28
     Content-Type: application/json
     ```
   - Cuerpo:
     ```json
     { "event_type": "aviso-pokesoccer", "client_payload": {{body del webhook}} }
     ```
   - Respuesta esperada: **204 No Content**.
   - Si Artifex lo permite, quita `clave` del body antes de reenviarlo: el script la ignora, pero así ni siquiera llega a GitHub.
4. (Opcional) **Responder al webhook** con `200` y la cabecera `Access-Control-Allow-Origin: *` para que el panel de la web pueda confirmar el envío.

Si Artifex no tuviera webhooks entrantes, cualquier función serverless (Cloudflare Workers, Netlify/Vercel Functions, Make, n8n, Zapier…) sirve para exactamente los mismos 3 pasos.

Prueba la llamada a GitHub desde tu PC (sustituye el token y el usuario):

```powershell
$h = @{ Authorization = "Bearer github_pat_XXXX"; Accept = "application/vnd.github+json" }
$b = '{"event_type":"aviso-pokesoccer","client_payload":{"texto_crudo":"Victoria 3-1 con Tormenta de Fuego","via":"prueba"}}'
Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/TU_USUARIO/periodico-kanto/dispatches" -Headers $h -Body $b -ContentType "application/json"
```

### Paso 5 · Conectar la web y el bookmarklet
1. Abre tu periódico → **✎ Redacción → Configuración de la conexión**.
2. Pega la URL del webhook de Artifex y tu clave → *Guardar configuración*.
3. Arrastra el botón **📰 Enviar a Kanto** a la barra de marcadores.

### Paso 6 · Prueba de punta a punta
1. En la web: Redacción → escribe `Squirtle ha evolucionado a Wartortle` → **Enviar a Artifex**.
2. Artifex → ejecución del flujo en verde, HTTP 204 de GitHub.
3. GitHub → **Actions**: la ejecución *repository_dispatch* termina en verde y hay un commit en `noticias.json`.
4. Recarga el periódico (o espera 2 min): la evolución aparece en portada.
5. Ahora en `pokesoccer.com`: juega, y cuando salga un aviso pulsa **📰 Enviar a Kanto**.

### Problemas típicos
| Síntoma | Causa / solución |
|---|---|
| GitHub responde 404 a `/dispatches` | Usuario/repo mal escritos o el token no tiene acceso a ese repo. |
| GitHub responde 403 | Al token le falta *Contents: Read and write*. |
| El workflow no arranca | `event_type` debe ser exactamente `aviso-pokesoccer`. |
| La web no muestra la noticia nueva | Caché de Pages: espera 1–2 min y recarga con Ctrl+F5. |
| El bookmarklet abre el periódico en vez de enviar | PokéSoccer bloquea peticiones externas (CSP): usa el userscript, que no tiene esa limitación. |
| "Enviado (sin confirmación)" en el panel | El webhook no devuelve cabeceras CORS; funciona igual, pero no se puede leer la respuesta. |

### Probar en local
- Doble clic en `index.html` → funciona con noticias de respaldo (el navegador no deja leer `noticias.json` desde `file://`).
- Con servidor: `python -m http.server 8000` dentro de la carpeta y abre `http://localhost:8000`.
- Probar el script de Actions (necesita Node 18+): `$env:EVENTO='{"texto_crudo":"¡Has fichado a Charizard!"}'; node scripts/publicar.js`

---

*Publicación fan sin ánimo de lucro, sin relación oficial con PokéSoccer ni con The Pokémon Company.*
