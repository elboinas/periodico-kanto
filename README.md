# El Periódico de Kanto

Un **periódico deportivo retro que se escribe solo con tu partida de [PokéSoccer](https://pokesoccer.com)**. Juegas, y en uno o dos minutos aparecen en tu web la crónica del partido, tus fichajes, la clasificación completa, los resultados y fichajes del resto de la liga y lo que dice la afición en «La Grada». Cada noticia sale con un estilo distinto: crónica, opinión, las claves, declaraciones, última hora, en datos…

Es gratis: funciona con GitHub Pages y GitHub Actions, sin servidores propios. Cada persona tiene **su propio periódico**, en su propia cuenta.

> **Proyecto de fans, sin ánimo de lucro.** No está afiliado a PokéSoccer, Nintendo, Game Freak, Creatures ni The Pokémon Company. Los nombres de Pokémon son marcas de sus dueños. El script solo **lee** tu partida en tu navegador; nunca la modifica.

## Crea tu propio periódico (unos 10 minutos)

Necesitas una cuenta de GitHub (gratis) y un navegador de escritorio con extensiones (Chrome, Brave, Edge o Firefox).

### 1. Copia la plantilla
1. Arriba en esta página, pulsa el botón verde **«Use this template» → «Create a new repository»**.
2. Ponle un nombre (por ejemplo `periodico-kanto`), déjalo en **Public** y pulsa **«Create repository»**.

### 2. Activa la web (GitHub Pages)
1. En tu repositorio nuevo: **Settings → Pages**.
2. En **Build and deployment → Source**, elige **«GitHub Actions»**.
3. Ve a la pestaña **Actions**. Si GitHub pregunta, pulsa **«I understand my workflows, go ahead and enable them»**.
4. Entra en **«Publicar en El Periódico de Kanto» → «Run workflow»**, deja el texto vacío y pulsa el botón verde **«Run workflow»**.
5. En uno o dos minutos tu periódico estará en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`. Verás una portada de bienvenida con estos mismos pasos.

### 3. Crea tu token de GitHub
El token deja que el script publique en **tu** periódico. Solo sirve para ese repositorio.
1. Abre <https://github.com/settings/personal-access-tokens/new>.
2. **Token name:** `periodico-kanto`. **Expiration:** la que quieras (cuando caduque, crea otro).
3. **Repository access:** «Only select repositories» → elige tu repositorio del periódico.
4. **Permissions → Repository permissions → Contents:** «Read and write».
5. Pulsa **«Generate token»** y copia el código (empieza por `github_pat_`).

> Trátalo como una contraseña: no lo compartas, no lo pegues en chats ni lo enseñes en capturas. Si se te escapa, en esa misma página pulsa «Regenerate token».

### 4. Instala el script en tu navegador
1. Instala la extensión **[Tampermonkey](https://www.tampermonkey.net/)**.
2. En la página de extensiones del navegador (`chrome://extensions`, `brave://extensions`…), abre **Detalles** de Tampermonkey y activa **«Permitir scripts de usuario»** (si no aparece, activa antes el **Modo de desarrollador**).
3. Abre `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/herramientas/pokesoccer-kanto.user.js` y pulsa **«Instalar»**. Ese script ya viene configurado para tu periódico.
4. Ve a **pokesoccer.com**, pulsa el icono de Tampermonkey → **«Kanto: pegar token de GitHub»**, pega tu token y acepta.

### 5. Juega
Mientras tengas pokesoccer.com abierto, cada partido, fichaje, sobre o mensaje de la afición se publica solo. Abajo a la izquierda del juego verás **«📰 Enviado al periódico»**.

### Problemas típicos
| Lo que ves | Qué hacer |
|---|---|
| No sale ningún aviso del script en el juego | En el menú de Tampermonkey, arriba, tiene que poner **✓ Habilitado**, y el script tener el interruptor en verde. Revisa también «Permitir scripts de usuario» (algunas actualizaciones del navegador lo apagan). |
| «GitHub no acepta el token» | Está mal copiado, caducado o no tiene «Contents: Read and write» en tu repositorio. Crea otro y vuelve a pegarlo. |
| «No sé cuál es tu periódico» | Menú de Tampermonkey → «Kanto: cambiar el repositorio del periódico» → escribe `tu-usuario/nombre-del-repo`. |
| El club sale con otro nombre | Edita `club.nombre_fijo` en `partida.json` desde GitHub (por ejemplo `"nombre_fijo": "Atlético Pradera"`). |
| Jugaste con el script apagado | Al volver a abrir el juego, el script compara con lo publicado y recupera el último partido. |

### Mantenerlo al día
Las mejoras se publican en el repositorio original. Para traerlas a tu copia, sustituye los archivos de código (`*.js`, `index.html`, `styles.css`, `herramientas/`, `scripts/`, `.github/`) por los nuevos. **No toques** `partida.json` ni `noticias.json`: son tu partida.

---

## Detalles técnicos

```
```
periodico-kanto/
├── index.html                  ← la web
├── styles.css
├── app.js                      ← carga, filtros, buscador, panel "Mi club", lector, Redacción rápida
├── redactor.js                 ← aviso crudo → noticia (respaldo automático si la IA falla)
├── cronista.js                 ← piezas automáticas: «La Liga» (otros equipos), «Mercado de la liga», «La Grada»
├── partida.js                  ← mantiene partida.json (tabla, resultados, fichajes, afición, racha, tramas…)
├── partida.json                ← ESTADO VIVO DE MI PARTIDA (club, tabla completa, fichajes, afición, plantilla…)
├── noticias.json               ← las noticias publicadas
├── scripts/publicar.js         ← lo ejecuta GitHub Actions: valida la IA, añade piezas de liga/grada y actualiza ambos JSON
├── .github/workflows/publicar.yml
├── artifex/prompt-sistema.md   ← PROMPT DE SISTEMA + flujo exacto de Artifex (webhook → Claude → GitHub)
├── artifex/payloads-ejemplo.md ← formato de datos y payloads de ejemplo (partido, fichaje, tabla, otros equipos, afición)
└── herramientas/
    ├── instantanea.js          ← guardado de PokéSoccer → instantánea (tabla, calendario, fichajes, posts de la afición)
    ├── captura.js              ← panel del bookmarklet (Enviar aviso · Reporte de partido · La Grada · Sincronizar)
    └── pokesoccer-kanto.user.js ← captura automática (Tampermonkey)
```
```

Al publicar, la Action escribe en `partida.json` el repositorio dueño de los datos (`"repo"`). Si alguien crea una copia desde la plantilla, la web lo detecta y muestra una portada de bienvenida en vez de la partida original, y la primera publicación de la copia empieza un periódico vacío. El script de Tampermonkey se personaliza en el despliegue (`__REPO__` y `__PAGINAS__` se sustituyen por el repositorio y la dirección de cada copia).

## 0. Cómo se ata el periódico a tu partida

```
 pokesoccer.com  ──(solo LECTURA del guardado localStorage "pokesoccer_v5")──┐
   bookmarklet 📰 Kanto: Enviar aviso · Reporte de partido · Sincronizar      │
   userscript: detecta resultados, fichajes, sobres, evoluciones… solo        │
                                                                              ▼
                         { evento, partida: instantánea, clave }  →  Artifex (webhook)
                                                                              │
              GET partida.json + noticias.json (Pages)  ◄─────────────────────┤
              Claude (claude-opus-5-5) + prompt de sistema → { noticia, tramas }
                                                                              │
                         POST /dispatches { evento, partida, noticia, tramas }▼
                         GitHub Actions: valida → noticias.json + partida.json → Pages
```

- **Instantánea** (`herramientas/instantanea.js`): club y mánager, temporada, jornada, próximo rival, clasificación (posición, puntos, V/E/D, goles, top 5), rivales directos, plantilla (XI + banquillo con posición, media, rareza, shiny, lesión), enfermería, dinero y sobres.
- **Lo que añade `partida.js` en cada evento**: último partido (marcador, rival, supertécnica), racha (actual + últimos 5), altas en enfermería, evoluciones, historial breve y **tramas** (automáticas: rachas, lesiones, liderato, descenso, falta de portero; y las que abra o cierre la IA).
- **Reporte de partido**: el bookmarklet compara tu guardado con el del último envío; si se ha jugado una jornada, deduce el marcador por la diferencia de goles a favor/en contra y el rival por el calendario.
- **Sin IA también funciona**: si Artifex no manda `noticia` (o la manda mal), la Action escribe la crónica con `redactor.js`, que también usa el contexto de la partida.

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
**Versión con IA (recomendada): sigue [`artifex/prompt-sistema.md`](artifex/prompt-sistema.md)**, que tiene el prompt de sistema exacto, el esquema JSON de salida y los 5 pasos (webhook → clave → contexto de Pages → Claude → GitHub). Necesitas además una clave de API de Anthropic (console.anthropic.com → API keys), guardada como secreto en Artifex.

Versión mínima sin IA, para probar primero la tubería (la Action redacta con `redactor.js`). Crea un flujo con estos pasos (los nombres exactos dependen de Artifex; la idea es la misma en cualquier herramienta de automatización con webhooks):

1. **Disparador: Webhook (POST)**. Copia su URL pública. Acepta el cuerpo como JSON; si llega como texto (el bookmarklet envía `text/plain` para esquivar CORS), añade un paso *Parse JSON* sobre el cuerpo.
2. **Condición**: `body.clave == "tu-clave"` → si no coincide, termina. (Y que `body.evento.texto_crudo` no esté vacío.)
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
$b = '{"event_type":"aviso-pokesoccer","client_payload":{"evento":{"texto_crudo":"Victoria 3-1 con Tormenta de Fuego","via":"prueba"}}}'
Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/TU_USUARIO/periodico-kanto/dispatches" -Headers $h -Body $b -ContentType "application/json"
```

### Paso 5 · Conectar la web y el bookmarklet
1. Abre tu periódico → **Redacción rápida** (botón ✎ discreto abajo a la derecha, el enlace del pie o la tecla **R**) → **Configuración de la conexión**.
2. Pega la URL del webhook de Artifex y tu clave → *Guardar configuración*.
3. Arrastra el botón **📰 Kanto** a la barra de marcadores (si cambias la configuración, vuelve a arrastrarlo).
4. Desde el móvil u otro PC: abre el periódico, pulsa ✎ y pega el aviso. Llega sin instantánea, pero Artifex usa el `partida.json` publicado.

### Paso 6 · Prueba de punta a punta
1. En `pokesoccer.com`, pulsa **📰 Kanto → Sincronizar**. En ~1 min `partida.json` tiene tu club real y desaparece el aviso de «datos de ejemplo».
2. Juega un partido y pulsa **📰 Kanto → Reporte de partido**.
3. Artifex → ejecución del flujo en verde: respuesta de Claude con `noticia` y HTTP 204 de GitHub.
4. GitHub → **Actions**: la ejecución *repository_dispatch* termina en verde con un commit de `noticias.json` y `partida.json`.
5. Recarga el periódico: la crónica sale en *Crónicas de Partido*, y el panel *Mi club* muestra el marcador, la racha y la tabla nuevos.

### Problemas típicos
| Síntoma | Causa / solución |
|---|---|
| GitHub responde 404 a `/dispatches` | Usuario/repo mal escritos o el token no tiene acceso a ese repo. |
| GitHub responde 403 | Al token le falta *Contents: Read and write*. |
| El workflow no arranca | `event_type` debe ser exactamente `aviso-pokesoccer`. |
| La web no muestra la noticia nueva | Caché de Pages: espera 1–2 min y recarga con Ctrl+F5. |
| El bookmarklet abre el periódico en vez de enviar | PokéSoccer bloquea peticiones externas (CSP): usa el userscript, que no tiene esa limitación. |
| "Enviado (sin confirmación)" en el panel | El webhook no devuelve cabeceras CORS; funciona igual, pero no se puede leer la respuesta. |
| Sale la noticia pero no la de la IA | En el log de la Action aparece `Noticia de la IA descartada (campo)`. Revisa que Artifex reenvía `noticia` dentro de `client_payload`. |
| "No encuentro tu partida en este navegador" | El bookmarklet se pulsó fuera de `pokesoccer.com` o en un navegador donde no tienes la partida cargada. |
| El reporte dice "Parte de la jornada" en vez del resultado | Es el primer envío (no había instantánea previa) o has jugado varias jornadas entre envíos. Pulsa *Reporte* después de cada partido. |

### Probar en local
- Doble clic en `index.html` → funciona con noticias de respaldo (el navegador no deja leer `noticias.json` desde `file://`).
- Con servidor: `python -m http.server 8000` dentro de la carpeta y abre `http://localhost:8000`.
- Probar el script de Actions (necesita Node 18+): `$env:EVENTO='{"evento":{"texto_crudo":"¡Has fichado a Charizard!"}}'; node scripts/publicar.js`

---

*Publicación fan sin ánimo de lucro, sin relación oficial con PokéSoccer ni con The Pokémon Company.*