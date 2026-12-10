/*!
 * redactor.js — El Periódico de Kanto
 * Convierte un AVISO crudo de PokéSoccer en una NOTICIA maquetable.
 *
 * Es el mismo archivo que usan:
 *   - la web (panel "Redacción / Simular aviso"), en el navegador;
 *   - el script de GitHub Actions (scripts/publicar.js), en Node.
 * Así la vista previa y lo que se publica de verdad salen idénticos.
 *
 * Sin dependencias. Determinista: el mismo aviso produce la misma noticia.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Redactor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  Catálogos                                                          */
  /* ------------------------------------------------------------------ */

  var SECCIONES = {
    portada:       { nombre: 'Portada',                corto: 'Portada' },
    cronicas:      { nombre: 'Crónicas de Partido',    corto: 'Crónicas' },
    mercado:       { nombre: 'Mercado y Sobres',       corto: 'Mercado' },
    vestuario:     { nombre: 'Vestuario y Enfermería', corto: 'Vestuario' },
    rumores:       { nombre: 'Rumores',                corto: 'Rumores' },
    liga:          { nombre: 'La Liga',                corto: 'Liga' },
    grada:         { nombre: 'La Grada',               corto: 'Grada' },
    supertecnicas: { nombre: 'Supertécnicas',          corto: 'Supertécnicas' }
  };

  var TIPOS = {
    normal:    { nombre: 'Normal',    color: '#9a9479' },
    fuego:     { nombre: 'Fuego',     color: '#e4572e' },
    agua:      { nombre: 'Agua',      color: '#3a7bd5' },
    planta:    { nombre: 'Planta',    color: '#4f9d3a' },
    electrico: { nombre: 'Eléctrico', color: '#e0a800' },
    hielo:     { nombre: 'Hielo',     color: '#4fb6c6' },
    lucha:     { nombre: 'Lucha',     color: '#b23a2b' },
    veneno:    { nombre: 'Veneno',    color: '#8e44ad' },
    tierra:    { nombre: 'Tierra',    color: '#b58b3c' },
    volador:   { nombre: 'Volador',   color: '#7f8fd6' },
    psiquico:  { nombre: 'Psíquico',  color: '#e0487a' },
    bicho:     { nombre: 'Bicho',     color: '#8ea21a' },
    roca:      { nombre: 'Roca',      color: '#a38c45' },
    fantasma:  { nombre: 'Fantasma',  color: '#5d4c8a' },
    dragon:    { nombre: 'Dragón',    color: '#5a3fd1' },
    siniestro: { nombre: 'Siniestro', color: '#4a3d35' },
    acero:     { nombre: 'Acero',     color: '#7c8a99' },
    hada:      { nombre: 'Hada',      color: '#d77fb1' }
  };

  // Pokédex mínima para reconocer protagonistas y su tipo principal.
  // Añade aquí los que uses en tu equipo de PokéSoccer.
  var POKEDEX = {
    bulbasaur: 'planta', ivysaur: 'planta', venusaur: 'planta',
    charmander: 'fuego', charmeleon: 'fuego', charizard: 'fuego',
    squirtle: 'agua', wartortle: 'agua', blastoise: 'agua',
    pikachu: 'electrico', raichu: 'electrico', pichu: 'electrico',
    jigglypuff: 'normal', meowth: 'normal', snorlax: 'normal', eevee: 'normal',
    psyduck: 'agua', golduck: 'agua', poliwag: 'agua', gyarados: 'agua', magikarp: 'agua',
    lapras: 'agua', vaporeon: 'agua', totodile: 'agua', mudkip: 'agua', swampert: 'agua',
    piplup: 'agua', empoleon: 'acero', greninja: 'agua', froakie: 'agua', sobble: 'agua',
    growlithe: 'fuego', arcanine: 'fuego', ponyta: 'fuego', flareon: 'fuego', cyndaquil: 'fuego',
    typhlosion: 'fuego', torchic: 'fuego', blaziken: 'fuego', chimchar: 'fuego', infernape: 'fuego',
    fennekin: 'fuego', delphox: 'fuego', scorbunny: 'fuego', cinderace: 'fuego', moltres: 'fuego',
    jolteon: 'electrico', zapdos: 'electrico', mareep: 'electrico', ampharos: 'electrico',
    luxray: 'electrico', electivire: 'electrico', magnemite: 'electrico',
    oddish: 'planta', chikorita: 'planta', treecko: 'planta', sceptile: 'planta', turtwig: 'planta',
    torterra: 'planta', leafeon: 'planta', chespin: 'planta', grookey: 'planta', rillaboom: 'planta',
    machop: 'lucha', machamp: 'lucha', hitmonlee: 'lucha', hitmonchan: 'lucha', lucario: 'lucha',
    riolu: 'lucha', hawlucha: 'lucha',
    gengar: 'fantasma', gastly: 'fantasma', haunter: 'fantasma', mimikyu: 'fantasma', dusknoir: 'fantasma',
    abra: 'psiquico', kadabra: 'psiquico', alakazam: 'psiquico', mewtwo: 'psiquico', mew: 'psiquico',
    espeon: 'psiquico', gardevoir: 'psiquico', ralts: 'psiquico',
    dratini: 'dragon', dragonair: 'dragon', dragonite: 'dragon', rayquaza: 'dragon', garchomp: 'dragon',
    gible: 'dragon', salamence: 'dragon', bagon: 'dragon', dragapult: 'dragon',
    geodude: 'roca', onix: 'roca', tyranitar: 'roca', larvitar: 'roca', rhydon: 'tierra',
    diglett: 'tierra', sandshrew: 'tierra', groudon: 'tierra', kyogre: 'agua',
    articuno: 'hielo', glaceon: 'hielo', snorunt: 'hielo', glalie: 'hielo',
    pidgey: 'volador', pidgeot: 'volador', fearow: 'volador', staraptor: 'volador', corviknight: 'volador',
    scyther: 'bicho', scizor: 'acero', heracross: 'bicho', pinsir: 'bicho',
    umbreon: 'siniestro', absol: 'siniestro', zoroark: 'siniestro', houndoom: 'siniestro',
    steelix: 'acero', metagross: 'acero', aggron: 'acero',
    sylveon: 'hada', clefairy: 'hada', togepi: 'hada', togekiss: 'hada',
    ekans: 'veneno', arbok: 'veneno', nidoking: 'veneno', nidoqueen: 'veneno',
    lugia: 'psiquico', 'ho-oh': 'fuego', celebi: 'planta', jirachi: 'acero', deoxys: 'psiquico',
    zacian: 'hada', zamazenta: 'lucha', eternatus: 'dragon'
  };

  // Especies de PokéSoccer por tipo principal (extraído del juego, dic. 2026).
  // Tienen prioridad sobre la lista de arriba.
  var DEX_POKESOCCER = {
    lucha: 'machamp hitmonchan hawlucha hitmontop hitmonlee primeape lucario hariyama conkeldurr pangoro grapploct zamazenta medicham koraidon',
    agua: 'poliwrath tentacruel blastoise starmie dewgong greninja panpour simipour suicune azumarill qwilfish lanturn dracovish arctovish carracosta lapras seadra seaking gyarados golduck slowbro slowking cloyster kingler mudkip marshtomp squirtle wartortle gastrodon feraligatr kingdra swampert milotic empoleon samurott vaporeon kyogre ludicolo pelipper araquanid primarina inteleon sharpedo wailord basculegion mantine octillery corsola quagsire huntail',
    veneno: 'muk arbok nidoqueen nidoking golbat weezing crobat seviper toxicroak drapion skuntank toxapex swalot',
    planta: 'venusaur exeggutor vileplume chesnaught pansage simisage weepinbell tangela treecko grovyle bulbasaur ivysaur leafeon meganium sceptile torterra roserade serperior abomasnow whimsicott ferrothorn amoonguss gogoat decidueye rillaboom breloom jumpluff sunflora shiftry tropius cacturne',
    fuego: 'rapidash ninetales charizard delphox talonflame pansear simisear hooh entei magcargo moltres magmar arcanine torchic combusken charmander charmeleon camerupt centiskorch heatmor heatran pyroar magmortar typhlosion blaziken infernape flareon torkoal incineroar cinderace skeledirge',
    bicho: 'beedrill pinsir scyther parasect venomoth ledian yanma forretress butterfree scizor heracross volcarona ariados shuckle galvantula vivillon golisopod vikavolt kleavor beautifly ninjask masquerain shedinja volbeat illumise spidops rabsca dustox',
    electrico: 'electrode raichu magneton raikou arctozolt dracozolt zapdos electabuzz electivire ampharos luxray zebstrika jolteon manectric thundurus plusle minun miraidon',
    normal: 'raticate wigglytuff fearow dodrio ditto persian miltank stantler smeargle farfetchd pidgeot snorlax kangaskhan porygon tauros lickitung chansey blissey noctowl girafarig eevee zangoose swellow staraptor lopunny ambipom diggersby bewear toucannon silvally linoone kecleon slaking wyrdeer dudunsparce delcatty exploud',
    hada: 'clefable florges togepi togetic granbull sylveon togekiss zacian enamorus ironvaliant',
    psiquico: 'alakazam hypno mewtwo wobbuffet lugia mew mrmime espeon gardevoir gallade grumpig celebi unown',
    tierra: 'dugtrio sandslash gligar donphan marowak rhydon rhyperior flygon hippowdon golurk excadrill krookodile groudon gliscor claydol ursaluna landorus',
    fantasma: 'gengar chandelure banette dusknoir',
    roca: 'golem onix omastar kabutops armaldo cradily sudowoodo archeops tyrantrum aurorus rampardos bastiodon aerodactyl tyranitar regirock lycanroc lunatone solrock garganacl',
    acero: 'aegislash steelix skarmory aggron metagross registeel mawile gholdengo',
    dragon: 'goodra rayquaza dragonite salamence garchomp haxorus latias latios dragapult altaria baxcalibur',
    volador: 'noivern corviknight tornadus',
    hielo: 'delibird piloswine articuno jynx glaceon walrein regice avalugg mrrime glalie',
    siniestro: 'umbreon murkrow houndoom sneasel absol weavile zoroark hydreigon darkrai liepard grimmsnarl obstagoon mightyena overqwil sableye kingambit'
  };
  Object.keys(DEX_POKESOCCER).forEach(function (t) {
    DEX_POKESOCCER[t].split(' ').forEach(function (sp) { POKEDEX[sp] = t; });
  });

  // Supertécnicas reales de PokéSoccer por tipo. La ÚLTIMA de cada tipo es la legendaria.
  var TECNICAS_POKESOCCER = {
    normal: 'Tiro Rápido|Cañonazo Limpio|Giga Impacto|Finta|Quiebro Puro|Velocidad Extrema|Placaje|Plantón|Derribo|Abrazo Seguro|Protección|Golpe Cuerpo|Hiperrayo',
    fuego: 'Balón Ígneo|Volea de Brasas|Tornado de Fuego|Rueda Fuego|Estela Ardiente|Nitrocarga|Ascuas|Cortafuegos|Llamarada|Palmas de Lava|Puño Fuego|Despeje de Fuego Explosivo|Tormenta de Fuego',
    agua: 'Pistola Agua|Cañón de Marea|Hidrobomba|Acua Jet|Eslalon de Espuma|Surf|Burbuja|Resaca|Ola Rompiente|Burbuja Cerrojo|Acua Aro|Muro Cascada|Hidrocañón',
    electrico: 'Impactrueno|Chispazo Directo|Trueno|Chispa|Zigzag de Voltios|Voltio Cruel|Onda Trueno|Valla de Alta Tensión|Campo Eléctrico|Imán de Rayos|Puño Trueno|Electro Palmas|Electrocañón',
    planta: 'Balón de Polen|Latigazo|Garrote Liana|Hoja Afilada|Senda de Polen|Danza Pétalo|Drenadoras|Zarzal|Planta Feroz|Hoja Guardiana|Red de Lianas|Escudo Espinoso|Tormenta Floral',
    hielo: 'Canto Helado|Témpano Raso|Ventisca|Viento Hielo|Patinaje Boreal|Liofilización|Neblina|Pista Helada|Frío Polar|Cierre Glacial|Puño Hielo|Despeje de Hielo Polar|Glaciación',
    lucha: 'Patada Baja|Patada de Cinturón Negro|Patada Salto Alta|Golpe Kárate|Paso de Dojo|Puño Dinámico|Desarme|Derribo Noble|Sumisión|Despeje Directo|Despeje Explosivo|A Bocajarro|Puño Certero',
    veneno: 'Ácido|Globo de Ponzoña|Lanzamugre|Puya Nociva|Rastro Viscoso|Cola Veneno|Púas Tóxicas|Charco Pegajoso|Trampa Venenosa|Guante Corrosivo|Barrera Tóxica|Armadura Ácida|Tóxico Letal',
    tierra: 'Bofetón Lodo|Sismo a la Escuadra|Terremoto|Bucle Arena|Cortina de Arena|Excavar|Ataque Arena|Grieta|Fisura|Loma Repentina|Muro de Arena|Terratemblor|Falla Tectónica',
    volador: 'Tornado|Picado de Halcón|Pájaro Osado|Ataque Ala|Vuelo Rasante|Acróbata|Remolino|Contraviento|Huracán|Alas Cruzadas|Respiro|Alas Vendaval|Pájaro Divino',
    psiquico: 'Comba Mental|Tiro Espejismo|Triángulo Letal|Confusión|Doble Visión|Psicocorte|Barrera|Hipnosis Táctica|Paranormal|Reflejo|Mano Invisible|Telequinesis|Psicoonda',
    bicho: 'Picadura|Aguijón Curvo|Megacuerno|Ida y Vuelta|Enjambre Danzante|Zumbido|Disparo Demora|Tela Tensa|Red Viscosa|Capullo|Telaraña|Parada de Mil Aguijones|Enjambre Letal',
    roca: 'Lanzarrocas|Meteorito de Cantera|Roca Afilada|Rodar|Desprendimiento|Avalancha|Trampa Rocas|Monolito|Muralla de Piedra|Muro de Piedra|Caverna Sellada|Fortaleza Roca|Lluvia de Meteoros',
    fantasma: 'Bola Sombra|Tornado Oscuro|Fénix Oscuro|Lengüetazo|Paso Etéreo|Golpe Fantasma|Rayo Confuso|Susto de Medianoche|Mal de Ojo|Tinieblas|Manos del Más Allá|Puño Sombra|Reino de Sombras',
    dragon: 'Dragoaliento|Rugido de Escamas|Cometa Draco|Danza Dragón|Cola de Cometa|Enfado|Furia Dragón|Garra Vigía|Pulso Dragón|Escama Guardiana|Fauces Cerradas|Ala Dragón|Tempestad Draco',
    siniestro: 'Mordisco|Golpe a Traición|Pulso Umbrío|Robo|Treta Callejera|Juego Sucio|Embargo|Emboscada|Triturar|Eclipse de Palos|Manto Nocturno|Despeje a Traición|Noche Eterna',
    hada: 'Viento Feérico|Polvo de Estrellas|Fuerza Lunar|Beso Drenaje|Vals de Luces|Brillo Mágico|Encanto|Encanto Cegador|Carantoña|Campo de Niebla|Velo de Luna|Velo Sagrado|Fulgor Estelar',
    acero: 'Garra Metal|Bala de Yunque|Foco Resplandor|Giro Bola|Rodillo Blindado|Cabeza de Hierro|Defensa Férrea|Compuerta|Cola Férrea|Escudo Forjado|Escudo Rey|Puño Bala|Meteoro de Acero'
  };
  // nombre normalizado -> { nombre, tipo, legendaria }; ordenadas de más larga a más corta
  var TECNICAS = [];
  Object.keys(TECNICAS_POKESOCCER).forEach(function (t) {
    var lista = TECNICAS_POKESOCCER[t].split('|');
    lista.forEach(function (nombreTec, i) {
      TECNICAS.push({ nombre: nombreTec, tipo: t, legendaria: i === lista.length - 1 });
    });
  });
  TECNICAS.sort(function (a, b) { return b.nombre.length - a.nombre.length; });

  var LEGENDARIOS = /\b(mewtwo|mew|lugia|ho-oh|rayquaza|groudon|kyogre|zapdos|moltres|articuno|celebi|jirachi|deoxys|zacian|zamazenta|eternatus)\b/;

  // Palabras de una supertécnica -> tipo elemental.
  var TECNICA_TIPO = [
    [/fuego|llama|ignea|igneo|lanzallamas|ascuas|infierno|volcan|solar ardiente|incendi/, 'fuego'],
    [/agua|hidro|tsunami|\bolas?\b|oleaje|burbuja|marea|torrente|cascada|diluvio|acua/, 'agua'],
    [/hoja|planta|rayo solar|raiz|floral|petalo|bosque|latigo cepa|semilla/, 'planta'],
    [/rayo|trueno|electric|voltio|chispa|relampago|tormenta electrica|impactrueno|voltaje/, 'electrico'],
    [/hielo|ventisca|glacial|helad|nieve|escarcha/, 'hielo'],
    [/dragon|draco/, 'dragon'],
    [/psiqu|mental|telequin|psico/, 'psiquico'],
    [/sombra|fantasma|espectr|bola sombra|pesadilla/, 'fantasma'],
    [/tierra|terremoto|sismo|excavar|arena/, 'tierra'],
    [/roca|meteor|piedra|avalancha/, 'roca'],
    [/viento|tornado|huracan|ciclon|ala |aereo|vendaval|pajaro/, 'volador'],
    [/acero|metal|hierro/, 'acero'],
    [/hada|encanto|luz lunar|brillo magico|fantasia/, 'hada'],
    [/veneno|toxic|acido/, 'veneno'],
    [/puno|patada|karate|golpe|combate|lucha|chilena/, 'lucha'],
    [/bicho|enjambre|tijera x|picadura/, 'bicho'],
    [/oscur|siniestr|tinieblas|noche/, 'siniestro']
  ];

  /* ------------------------------------------------------------------ */
  /*  Utilidades                                                         */
  /* ------------------------------------------------------------------ */

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  // Hash FNV-1a de 32 bits -> base36. Para ids y para elegir plantillas.
  function hash(s) {
    var h = 0x811c9dc5;
    s = String(s);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function elegir(lista, semilla) {
    return lista[semilla % lista.length];
  }

  function capitalizar(s) {
    s = String(s || '').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function rellenar(plantilla, v) {
    return plantilla.replace(/\{(\w+)\}/g, function (_, k) {
      return v[k] != null && v[k] !== '' ? v[k] : '';
    }).replace(/\s{2,}/g, ' ').replace(/\s+([,.!?:;])/g, '$1').trim();
  }

  function limpiarTexto(t) {
    return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  }

  /* ------------------------------------------------------------------ */
  /*  Extracción de datos del aviso                                      */
  /* ------------------------------------------------------------------ */

  var MAY = 'A-ZÁÉÍÓÚÑÜ';
  var PAL = 'A-Za-zÁÉÍÓÚÑÜáéíóúñü0-9\\-\'';

  function buscarPokemon(texto) {
    var n = norm(texto);
    var mejor = null, pos = Infinity;
    Object.keys(POKEDEX).forEach(function (nombre) {
      if (nombre.indexOf('_') !== -1) return;
      var re = new RegExp('(^|[^a-z])' + nombre.replace('-', '\\-') + '([^a-z]|$)');
      var m = re.exec(n);
      if (m && m.index < pos) { pos = m.index; mejor = nombre; }
    });
    if (mejor) return { nombre: nombreBonito(mejor), tipo: POKEDEX[mejor] };

    // Heurística 1: "fichado a X", "consigues a X", "tu X"...
    var re2 = new RegExp('(?:^|[\\s¡!])(?:fichad[oa]s?|fichas|ficha|conseguid[oa]|consigues|obtenid[oa]|obtienes|evolucionad[oa]|evoluciona|tu|tus)\\s+(?:a\\s+|al\\s+|en\\s+)?([' + MAY + '][' + PAL + ']{2,})');
    var m2 = re2.exec(texto);
    if (m2 && !esPalabraComun(m2[1])) return { nombre: m2[1], tipo: null };
    // Heurística 2: "X se ha lesionado", "X marca...", "X sube de nivel"
    var re3 = new RegExp('(?:^|[\\s¡!])([' + MAY + '][' + PAL + ']{2,})\\s+(?:se\\s+ha|se|ha|sube|marca|anota|cae|esta|está|evoluciona|alcanza)\\s');
    var m3 = re3.exec(texto);
    if (m3 && !esPalabraComun(m3[1])) return { nombre: m3[1], tipo: null };
    return null;
  }

  function nombreBonito(n) {
    return n.split('-').map(capitalizar).join('-');
  }

  var COMUNES = /^(has|victoria|derrota|empate|gol|golazo|jornada|liga|sobre|mercado|nivel|con|tu|el|la|los|las|un|una|nuevo|nueva|equipo|partido|racha|alerta|aviso|enhorabuena|felicidades|lesion|lesión|supertecnica|supertécnica|final|copa|rival|club|fc|cf)$/i;
  function esPalabraComun(p) { return COMUNES.test(p); }

  function buscarMarcador(texto) {
    var m = /(\d{1,2})\s*[-–:]\s*(\d{1,2})/.exec(texto);
    return m ? { propios: +m[1], rival: +m[2], texto: m[1] + '-' + m[2] } : null;
  }

  function buscarRival(texto) {
    var re = new RegExp('(?:contra|ante|vs\\.?|frente a|frente al|al)\\s+((?:el |los |la )?[' + MAY + '][' + PAL + ']*(?:\\s+[' + MAY + '0-9][' + PAL + ']*){0,3})');
    var m = re.exec(texto);
    return m ? m[1].trim() : null;
  }

  function tecnicaConocida(texto) {
    var n = ' ' + norm(texto).replace(/[^a-z0-9ñ]+/g, ' ') + ' ';
    for (var i = 0; i < TECNICAS.length; i++) {
      var t = ' ' + norm(TECNICAS[i].nombre) + ' ';
      if (n.indexOf(t) !== -1) return TECNICAS[i];
    }
    return null;
  }

  function buscarTecnica(texto) {
    // 0) Una supertécnica real de PokéSoccer
    var conocida = tecnicaConocida(texto);
    if (conocida) return conocida.nombre;
    // 1) Entre comillas: «Tormenta de Fuego», "Tormenta de Fuego"
    var q = /[«“"]([^»”"]{3,40})[»”"]/.exec(texto);
    if (q) return q[1].trim();
    // 2) "con / usando / gracias a <Frase En Mayúsculas>"
    var re = new RegExp('(?:con|usando|mediante|gracias a|tras)\\s+(?:la\\s+|el\\s+|su\\s+|una\\s+)?(?:supert[eé]cnica\\s+)?([' + MAY + '][' + PAL + ']+(?:\\s+(?:de|del|la|el|y|[' + MAY + '][' + PAL + ']+))*)');
    var m = re.exec(texto);
    if (m) {
      var t = m[1].replace(/\s+(de|del|la|el|y)$/i, '').trim();
      if (!POKEDEX[norm(t)]) return t;
    }
    // 3) "supertécnica X"
    var re3 = new RegExp('supert[eé]cnica\\s+([' + MAY + '][' + PAL + ']+(?:\\s+(?:de|del|[' + MAY + '][' + PAL + ']+))*)', 'i');
    var m3 = re3.exec(texto);
    return m3 ? m3[1].trim() : null;
  }

  function tipoDeTecnica(tecnica) {
    var k = tecnicaConocida(tecnica);
    if (k && norm(k.nombre) === norm(tecnica)) return k.tipo;
    var n = norm(tecnica);
    for (var i = 0; i < TECNICA_TIPO.length; i++) if (TECNICA_TIPO[i][0].test(n)) return TECNICA_TIPO[i][1];
    return null;
  }

  function buscarEvolucion(texto) {
    var re = new RegExp('([' + MAY + '][' + PAL + ']+)\\s+(?:ha\\s+)?evoluciona(?:do)?\\s+(?:a|en)\\s+([' + MAY + '][' + PAL + ']+)');
    var m = re.exec(texto);
    return m ? { de: m[1], a: m[2] } : null;
  }

  function clasificar(n, marcador) {
    if (/lesion|lesionad|enfermeria|tocad[oa]|fatiga|agotad|molestias|expulsad|tarjeta roja|baja (de|por|para)|estara de baja/.test(n)) return 'lesion';
    if (/evolucion|evoluciona/.test(n)) return 'evolucion';
    if (/sube de nivel|subido de nivel|sube al nivel|alcanza(do)? el nivel|nivel \d+|level up|nuevo nivel/.test(n)) return 'nivel';
    var esRacha = /racha|seguidas|consecutiv|invict|liderato|lider de|lideres|ascenso|asciendes|campeon|clasificad/.test(n);
    if (esRacha && !marcador) return 'racha';
    if (marcador || /victoria|derrota|empate|has ganado|has perdido|ganas|pierdes|empatas|final del partido/.test(n)) return 'resultado';
    if (esRacha) return 'racha';
    if (/\bsobres?\b|\bpack\b|abres|has abierto|abierto un/.test(n)) return 'sobre';
    if (/fichad|fichaje|ficha a|fichas a|se une|incorpora|has conseguido|has obtenido|nuevo jugador|consigues a|obtienes a/.test(n)) return 'fichaje';
    if (/mercado|oferta|subasta|precio|vendid|vendes|traspaso|clausula|cotiza|pokedolares|monedas/.test(n)) return 'mercado';
    if (/supertecnica|tecnica especial|\bgol\b|golazo|marca|anota/.test(n)) return 'gol_supertecnica';
    return 'otro';
  }

  /* ------------------------------------------------------------------ */
  /*  Plantillas periodísticas                                           */
  /* ------------------------------------------------------------------ */

  var PLANTILLAS = {
    fichaje: {
      titular: [
        '¡Bombazo! {P} ya es nuevo jugador del club',
        '{P} firma y llega para revolucionar el once',
        'Golpe de mercado: {P} aterriza en el vestuario',
        'Hay fichaje: {P} se viste de corto con los nuestros'
      ],
      subtitulo: [
        'El cuerpo técnico celebra una incorporación que {TIPOX} al once titular.',
        'La afición ya sueña con ver a {P} sobre el césped en la próxima jornada.',
        'La dirección deportiva cierra la operación en un tiempo récord.'
      ],
      cuerpo: [
        ['La noticia corrió como la pólvora por los pasillos del estadio: {P} es, desde hoy, jugador de pleno derecho de nuestro equipo. El aviso oficial no dejaba lugar a dudas: «{CRUDO}».',
          'Ya es oficial: {P} firma por el club. La operación se cerró con discreción y el anuncio pilló por sorpresa a media ciudad.',
          'Se acabaron los rumores. {P} se pone nuestra camiseta y la secretaría técnica respira tranquila tras semanas de negociaciones.'],
        'Fuentes del vestuario aseguran que el míster ya tiene pensado un hueco para el recién llegado{TIPOFRASE}. La pretemporada exprés empieza esta misma semana.',
        'En la grada, las bufandas ya llevan su nombre. Queda por ver si {P} responde a las expectativas cuando ruede el balón.'
      ]
    },
    sobre: {
      titular: [
        'Noche de sobres: {SORPRESA}',
        'Se abre el sobre y {SORPRESA}',
        'Lotería en las oficinas: {SORPRESA}'
      ],
      subtitulo: [
        'La plantilla crece tras una apertura de sobres que da que hablar.',
        'El presidente rasga el envoltorio con la afición conteniendo la respiración.',
        'Movimiento inesperado en la sección de Mercado y Sobres.'
      ],
      cuerpo: [
        'Hubo silencio, crujido de papel metalizado y, por fin, la revelación. El parte oficial lo resumía así: «{CRUDO}».',
        '{SOBREFRASE}',
        'La secretaría técnica estudia ya cómo encajar las novedades en la rotación de la próxima jornada.'
      ]
    },
    resultado: {
      titular: {
        victoria: [
          '¡Victoria {M}! {HEROE} manda en el campo',
          'Triunfo de autoridad: {M}{CONTRA}',
          '{M} y a otra cosa: el equipo no perdona{CONTRA}',
          'Tres puntos de oro: {M}{CONTRA}'
        ],
        goleada: [
          '¡Festival! Goleada {M}{CONTRA}',
          'Exhibición total: {M} y baile en el estadio',
          'Rodillo imparable: {M}{CONTRA}'
        ],
        empate: [
          'Reparto de puntos: {M}{CONTRA}',
          'Tablas en un duelo de alta tensión ({M})',
          'Ni para ti ni para mí: {M}{CONTRA}'
        ],
        derrota: [
          'Tropiezo doloroso: {M}{CONTRA}',
          'Noche para olvidar: derrota por {M}',
          'Golpe de realidad: {M}{CONTRA}'
        ]
      },
      subtitulo: {
        victoria: ['{TECNICAFRASE} El vestuario celebra y mira ya a la siguiente jornada.', 'El equipo suma de tres y la afición se marcha cantando a casa.'],
        goleada: ['{TECNICAFRASE} Una exhibición que se recordará durante toda la temporada.', 'La grada pide el balón del partido para enmarcarlo.'],
        empate: ['Un punto que sabe a poco… o a mucho, según a quién se pregunte.', '{TECNICAFRASE} El marcador no se movió lo suficiente.'],
        derrota: ['El míster pide calma: «Esto es muy largo».', 'Toca levantarse: la próxima jornada no espera a nadie.']
      },
      cuerpo: [
        ['{PITIDO} El acta oficial lo recogía así: «{CRUDO}».', '{PITIDO}', '{PITIDO} Noventa minutos que dieron para mucho más de lo que dice el marcador.'],
        '{TECNICAPARRAFO}',
        '{CIERRE}'
      ]
    },
    gol_supertecnica: {
      titular: [
        '¡{TEC}! {HEROE} rompe la red',
        '{HEROE} desata «{TEC}» y el estadio se viene abajo',
        'Golazo de supertécnica: {TEC} firma la jugada del día'
      ],
      subtitulo: [
        'Una supertécnica de tipo {TIPONOMBRE} que ya circula a cámara lenta por todos los resúmenes.',
        'Los analistas no encuentran adjetivos para describir lo ocurrido.',
        'El portero rival todavía la está buscando.'
      ],
      cuerpo: [
        'Hay jugadas que justifican el precio de la entrada. La de hoy fue una de ellas: «{CRUDO}».',
        'La ejecución de {TEC} fue impecable{TIPOFRASE2}. Desde la tribuna de prensa se escuchó un único grito.',
        'La jugada ya opta al premio a la Supertécnica de la Jornada que elige esta redacción.'
      ]
    },
    lesion: {
      titular: [
        'Parte médico: {P} pasa por la enfermería',
        'Mal fario: {P} cae lesionado',
        'Alarma en el vestuario por {P}'
      ],
      subtitulo: [
        'Los servicios médicos del club evalúan el alcance de la dolencia.',
        'El míster tendrá que reinventar el once para los próximos compromisos.',
        'La afición contiene la respiración a la espera de buenas noticias.'
      ],
      cuerpo: [
        'Malas noticias desde la enfermería. El comunicado oficial fue escueto: «{CRUDO}».',
        'Fuentes del vestuario hablan de preocupación contenida. {GRAVEDAD}',
        'Esta redacción seguirá de cerca la evolución de {P} y informará en cuanto haya parte médico actualizado.'
      ]
    },
    evolucion: {
      titular: [
        '¡Evolución histórica! {DE} ya es {A}',
        '{DE} da el salto: nace {A}',
        'Metamorfosis en el vestuario: {A} toma el relevo de {DE}'
      ],
      subtitulo: [
        'El club presenta a un jugador renovado, más fuerte y con hambre de títulos.',
        'Un cambio que obliga a reescribir la pizarra táctica.',
        'Los preparadores físicos no dan crédito al salto de rendimiento.'
      ],
      cuerpo: [
        'Hubo luz, hubo brillo y hubo un antes y un después. El aviso oficial lo confirmaba: «{CRUDO}».',
        'La evolución de {DE} en {A} supone un salto cualitativo para el equipo{TIPOFRASE}.',
        'En la ciudad deportiva ya se trabaja para sacar el máximo partido a la nueva versión del jugador.'
      ]
    },
    nivel: {
      titular: [
        '{P} sube de nivel{NIVELX} y apunta a titular',
        'Crecimiento imparable: {P} alcanza el nivel{NIVELX}',
        'Los entrenamientos dan fruto: {P} sube de nivel'
      ],
      subtitulo: [
        'El trabajo diario en la ciudad deportiva empieza a notarse en el césped.',
        'Un paso más en la progresión de uno de los pilares del equipo.',
        'El cuerpo técnico destaca su compromiso en cada sesión.'
      ],
      cuerpo: [
        'Buenas noticias desde los campos de entrenamiento: «{CRUDO}».',
        'La progresión de {P} es una de las mejores noticias de la temporada{TIPOREFUERZO}.',
        'Con este nivel, la competencia por un puesto en el once se vuelve más feroz que nunca.'
      ]
    },
    mercado: {
      titular: [
        'Alerta de mercado: {RESUMEN}',
        'Se mueve el mercado: {RESUMEN}',
        'Rumores en las oficinas: {RESUMEN}'
      ],
      subtitulo: [
        'Los ojeadores toman nota y la dirección deportiva estudia sus opciones.',
        'Una oportunidad que podría cambiar la planificación del curso.',
        'El teléfono de la secretaría técnica no deja de sonar.'
      ],
      cuerpo: [
        'El mercado de PokéSoccer nunca duerme. El último aviso decía así: «{CRUDO}».',
        'Desde la redacción recomendamos prudencia: no todo lo que brilla es un crack.',
        'Seguiremos informando de cualquier movimiento en esta sección.'
      ]
    },
    racha: {
      titular: [
        'Nadie para a este equipo: {RESUMEN}',
        'Este equipo no tiene techo: {RESUMEN}',
        'La liga tiembla: {RESUMEN}'
      ],
      subtitulo: [
        'La clasificación empieza a tener un color muy definido.',
        'La afición ya hace cuentas mirando a lo más alto.',
        'El vestuario pide calma, pero los números hablan solos.'
      ],
      cuerpo: [
        'Lo que hace unas semanas parecía un sueño ya es una realidad estadística: «{CRUDO}».',
        'El secreto, según el míster, está en el grupo: «Aquí nadie juega solo».',
        'La próxima jornada dirá si la racha sigue viva. Esta redacción estará allí para contarlo.'
      ]
    },
    otro: {
      titular: [
        'Última hora desde el estadio: {RESUMEN}',
        'Lo que se cuece en el club: {RESUMEN}',
        'Teletipo de PokéSoccer: {RESUMEN}'
      ],
      subtitulo: [
        'La redacción de Kanto recoge el último aviso llegado desde el campo.',
        'Una novedad que no ha pasado desapercibida en el vestuario.'
      ],
      cuerpo: [
        'El teletipo llegó a la redacción a toda velocidad: «{CRUDO}».',
        'Seguiremos ampliando la información en próximas ediciones.'
      ]
    }
  };

  // Titulares de resultado cuando el aviso no trae marcador.
  var SIN_MARCADOR = {
    victoria: ['¡Victoria! {HEROE} manda en el campo', 'Tres puntos de oro{CONTRA}', 'El equipo no perdona{CONTRA}'],
    goleada: ['¡Festival goleador{CONTRA}!'],
    empate: ['Reparto de puntos{CONTRA}', 'Tablas en un duelo de alta tensión'],
    derrota: ['Tropiezo doloroso{CONTRA}', 'Noche para olvidar en el estadio']
  };

  var FIRMAS = [
    'Redacción · Ciudad Verde',
    'Enviado especial · Estadio Azulona',
    'Sección de Deportes · Pueblo Paleta',
    'Corresponsal · Ciudad Celeste',
    'Mesa de Mercado · Ciudad Carmín'
  ];

  /* ------------------------------------------------------------------ */
  /*  Géneros periodísticos: para que no todas las noticias sean iguales */
  /* ------------------------------------------------------------------ */
  var NOMBRE_FORMATO = {
    cronica: 'Crónica', claves: 'Las claves', opinion: 'Opinión', flash: 'Última hora',
    datos: 'En datos', perfil: 'Perfil', declaraciones: 'Declaraciones'
  };
  var FORMATOS_POR_TIPO = {
    resultado: ['cronica', 'claves', 'opinion', 'flash', 'datos', 'declaraciones'],
    fichaje: ['cronica', 'perfil', 'opinion', 'flash', 'declaraciones'],
    sobre: ['cronica', 'flash', 'opinion'],
    evolucion: ['cronica', 'perfil', 'declaraciones', 'flash'],
    nivel: ['cronica', 'flash', 'declaraciones'],
    lesion: ['cronica', 'flash', 'declaraciones'],
    gol_supertecnica: ['cronica', 'opinion', 'flash'],
    racha: ['cronica', 'opinion', 'datos'],
    mercado: ['cronica', 'flash'],
    otro: ['cronica', 'flash']
  };

  // Elige el género sin repetir los de las últimas noticias publicadas.
  function elegirFormato(tipo, semilla, recientes) {
    var lista = FORMATOS_POR_TIPO[tipo] || ['cronica'];
    var evitar = (recientes || []).slice(0, 2);
    var libres = lista.filter(function (f) { return evitar.indexOf(f) === -1; });
    return elegir(libres.length ? libres : lista, semilla >>> 11);
  }

  function e(lista, s, k) { return lista[(s >>> (k || 0)) % lista.length]; }
  function sinComillas(t) { return String(t || '').replace(/[«»"]/g, ''); }
  function precioDe(crudo) { var m = /por\s+(€\s?[\d.,]+\s?[KkMm]?|[\d.,]+\s?(?:€|[KkMm]€?))/.exec(crudo); return m ? m[1].replace(/\s/g, '') : null; }
  function cifraClub(ctx) {
    if (!ctx || !ctx.posicion) return null;
    return ctx.posicion + 'º con ' + ctx.puntos + (ctx.puntos === 1 ? ' punto' : ' puntos');
  }

  var FORMATOS = {
    // Tres ideas numeradas
    claves: function (o) {
      var v = o.v;
      if (o.tipo !== 'resultado') return null;
      var c1 = {
        victoria: 'El resultado. Un ' + v.M + ' que vale tres puntos y, sobre todo, confianza.',
        goleada: 'El resultado. Un ' + v.M + ' sin discusión: el equipo fue superior de principio a fin.',
        empate: 'El resultado. Un ' + v.M + ' que deja al equipo con la sensación de que pudo ser más.',
        derrota: 'El resultado. Un ' + v.M + ' que duele y obliga a revisar muchas cosas.'
      }[o.desenlace] || 'El resultado. ' + v.M + '.';
      return {
        titular: e(['Las claves del ' + v.M + o.v.CONTRA, 'Tres ideas para entender el ' + v.M + o.v.CONTRA, o.v.M + o.v.CONTRA + ': el partido en tres claves'], o.semilla, 2),
        cuerpo: [
          e(['Lo que nos dejó la jornada ' + o.jornada + ', punto por punto.', 'Más allá del marcador, el partido dejó tres lecturas.', 'Tres apuntes rápidos tras el pitido final.'], o.semilla, 4),
          '1. ' + c1,
          '2. El protagonista. ' + v.TECNICAPARRAFO,
          '3. Lo que viene. ' + (o.extra || v.CIERRE)
        ]
      };
    },

    // Columna en primera persona
    opinion: function (o) {
      var v = o.v, s = o.semilla;
      var arranque = {
        victoria: ['Lo diré sin rodeos: este equipo empieza a parecerse al que soñamos en verano.', 'No me pidan mesura. Un ' + v.M + v.CONTRA + ' se celebra, y se celebra fuerte.'],
        goleada: ['Hay tardes que justifican un abono entero. La de hoy fue una de ellas.', 'Llevo años en esta tribuna y pocas veces he escrito una columna tan fácil.'],
        empate: ['Un empate es un examen aprobado a medias, y eso es exactamente lo que vimos.', 'Ni euforia ni drama: el ' + v.M + v.CONTRA + ' merece una lectura fría.'],
        derrota: ['Hay derrotas que enseñan y derrotas que preocupan. La de hoy pertenece a las dos categorías.', 'Escribo esta columna con el ' + v.M + ' todavía clavado en el estómago.']
      };
      var porTipo = {
        resultado: arranque[o.desenlace],
        fichaje: ['Me gusta el fichaje de ' + v.P + ', y les explico por qué.', 'Cada verano llegan nombres. Pocos llegan con el aura de ' + v.P + '.'],
        sobre: ['Confieso que los sobres me generan la misma ansiedad que un penalti en el minuto 90.', 'Abrir un sobre es lo más parecido a la lotería que tiene este deporte.'],
        gol_supertecnica: ['He visto muchos goles desde esta tribuna. Como el de hoy, pocos.', 'Si alguien duda de por qué amamos este deporte, que vea la jugada de ' + v.HEROE + '.'],
        racha: ['Prohibido soñar, dicen. Yo hace tiempo que me salté esa norma.', 'Los números no mienten, y los de este equipo empiezan a dar vértigo.']
      }[o.tipo];
      if (!porTipo) return null;
      var cierre = {
        victoria: 'Que nadie se equivoque: esto no ha hecho más que empezar.',
        goleada: 'Guarden este partido. Dentro de unos meses querrán recordarlo.',
        empate: 'El punto suma, pero el equipo tiene que exigirse más.',
        derrota: 'Toca autocrítica, y toca ya. La temporada no espera a nadie.'
      }[o.desenlace] || e(['Veremos si el tiempo me da la razón.', 'Esta columna estará vigilante.', 'Ojalá me equivoque; sospecho que no.'], s, 6);
      var medio = o.tipo === 'resultado' ? v.TECNICAPARRAFO : (o.clasico[1] || o.clasico[0]);
      return {
        subtitulo: e(['La opinión de nuestro columnista desde el palco de prensa.', 'Columna de El Palco: análisis sin filtros.', 'Lo que piensa la tribuna de prensa, sin anestesia.'], s, 3),
        cuerpo: [e(porTipo, s, 4), medio, o.extra, cierre],
        firma: e(['Columna · El Palco', 'Opinión · Tribuna de prensa', 'Columna · Desde el córner'], s, 8)
      };
    },

    // Breve, directo
    flash: function (o) {
      var v = o.v, s = o.semilla;
      var res = sinComillas(v.RESUMEN);
      var t = {
        resultado: 'Final: ' + v.M + v.CONTRA,
        fichaje: 'Última hora: ' + v.P + ' ficha por el club',
        sobre: 'Última hora: ' + (o.poke ? 'sale ' + v.P + ' del sobre' : 'apertura de sobres en el club'),
        evolucion: 'Última hora: ' + v.DE + ' evoluciona a ' + v.A,
        nivel: 'Última hora: ' + v.P + ' sube de nivel' + v.NIVELX,
        lesion: 'Última hora: ' + v.P + ', lesionado',
        gol_supertecnica: 'Última hora: golazo de ' + v.HEROE,
        mercado: 'Mercado: ' + res,
        otro: 'Breve: ' + res
      }[o.tipo];
      if (!t) return null;
      var linea = o.tipo === 'resultado' ? v.PITIDO : (o.clasico[1] || o.clasico[0]);
      return {
        titular: t,
        subtitulo: e(['Lo contamos en dos líneas.', 'La noticia, al instante.', 'Breve desde la redacción.'], s, 3),
        cuerpo: [linea, o.extra, e(['Ampliaremos.', 'Seguiremos informando.', 'Habrá más detalles en la próxima edición.'], s, 5)]
      };
    },

    // Los números
    datos: function (o) {
      var v = o.v, ctx = o.ctx || {};
      if (o.tipo !== 'resultado' && o.tipo !== 'racha') return null;
      var lineas = [];
      if (v.M) lineas.push('▸ Resultado: ' + v.M + (o.rival ? ' ante ' + o.rival : '') + '.');
      lineas.push('▸ Jornada: ' + o.jornada + '.');
      if (cifraClub(ctx)) lineas.push('▸ Clasificación: ' + cifraClub(ctx) + '.');
      if (o.poke) lineas.push('▸ Nombre propio: ' + o.poke.nombre + '.');
      if (v.TEC && v.TEC !== 'la supertécnica') lineas.push('▸ Supertécnica: «' + v.TEC + '».');
      if (ctx.proximo_rival) lineas.push('▸ Próximo rival: ' + ctx.proximo_rival + '.');
      return {
        titular: o.tipo === 'resultado' ? 'El ' + v.M + v.CONTRA + ', en números' : 'La racha, en números',
        subtitulo: 'Todo lo que hay que saber, de un vistazo.',
        cuerpo: lineas.concat([v.CIERRE || null])
      };
    },

    // Ficha del jugador
    perfil: function (o) {
      var v = o.v;
      if (!o.poke) return null;
      var precio = precioDe(o.crudo);
      return {
        titular: e(['Así es ' + v.P + ', ' + (o.tipo === 'evolucion' ? 'la nueva versión de ' + v.DE : 'el nuevo fichaje'), 'Perfil: ' + v.P + ', ' + (o.tipo === 'evolucion' ? 'evolución confirmada' : 'nuevo inquilino del vestuario'), 'Quién es ' + v.P + ' y qué aporta al equipo'], o.semilla, 2),
        cuerpo: [
          '▸ Nombre: ' + v.P + '.',
          '▸ Tipo: ' + o.tipoNombre + '.',
          precio ? '▸ Coste de la operación: ' + precio + '.' : null,
          o.tipo === 'evolucion' ? '▸ Antes: ' + v.DE + '.' : null,
          'Qué aporta. ' + (o.clasico[1] || 'Un perfil distinto para una plantilla que necesitaba alternativas.'),
          o.extra
        ]
      };
    },

    // Declaraciones (inventadas en tono de rueda de prensa, atribuidas al cuerpo técnico)
    declaraciones: function (o) {
      var v = o.v, s = o.semilla;
      var mister = (o.ctx && o.ctx.manager) ? 'el míster ' + o.ctx.manager : 'el míster';
      var frases = {
        resultado: {
          victoria: ['«El equipo ha hecho lo que habíamos trabajado durante la semana»', '«Tres puntos importantes, pero no nos volvemos locos»'],
          goleada: ['«Hoy ha salido todo, y eso no pasa siempre: hay que disfrutarlo»', '«Estoy orgulloso del grupo; han jugado de memoria»'],
          empate: ['«Nos llevamos un punto, pero merecimos algo más»', '«Hay que ser más contundentes en las áreas»'],
          derrota: ['«La responsabilidad es mía, el grupo lo ha dado todo»', '«Hay que levantarse rápido; esto es muy largo»']
        }[o.desenlace],
        fichaje: ['«' + v.P + ' es un jugador que seguíamos desde hace tiempo»', '«Llega para competir y para hacernos mejores»'],
        evolucion: ['«El salto de ' + v.DE + ' nos da otra dimensión»', '«Es el fruto del trabajo diario en la ciudad deportiva»'],
        nivel: ['«' + v.P + ' está creciendo a un ritmo espectacular»', '«Entrena como nadie y eso se nota»'],
        lesion: ['«Es un golpe, pero tenemos plantilla para competir»', '«Esperamos recuperar a ' + v.P + ' cuanto antes»']
      }[o.tipo];
      if (!frases) return null;
      var cita = e(frases, s, 4);
      return {
        titular: o.tipo === 'resultado'
          ? cita.replace(/[«»]/g, '').replace(/^./, function (c) { return c.toUpperCase(); }) + ', dice ' + mister + ' tras el ' + v.M
          : mister.replace(/^el/, 'El') + ', sobre ' + v.P + ': ' + cita,
        subtitulo: 'Lo que se dijo en la sala de prensa tras ' + (o.tipo === 'resultado' ? 'el ' + v.M + v.CONTRA : 'la noticia del día') + '.',
        cuerpo: [
          'Comparecencia breve y sin rodeos. Preguntado por ' + (o.tipo === 'resultado' ? 'el partido' : 'la actualidad del club') + ', ' + mister + ' fue claro: ' + cita + '.',
          o.tipo === 'resultado' ? v.TECNICAPARRAFO : (o.clasico[1] || null),
          'Sobre lo que viene, ' + mister + ' no quiso mojarse: ' + e(['«Partido a partido»', '«Ahora toca descansar y pensar en el siguiente»', '«No miro la clasificación, miro al grupo»'], s, 6) + '.',
          o.extra
        ]
      };
    }
  };

  /* ------------------------------------------------------------------ */
  /*  Función principal                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * @param {object|string} evento  Evento (ver esquema en README) o texto crudo.
   * @param {object} [opciones]     { jornadaPorDefecto: number, ahora: Date }
   * @returns {object} noticia
   */
  function redactar(evento, opciones) {
    if (typeof evento === 'string') evento = { texto_crudo: evento };
    evento = evento || {};
    opciones = opciones || {};

    var crudo = limpiarTexto(evento.texto_crudo || evento.texto || evento.aviso);
    if (!crudo) throw new Error('El aviso está vacío: falta "texto_crudo".');

    var datos = evento.datos || {};
    var n = norm(crudo);
    var capturado = evento.capturado ? new Date(evento.capturado) : (opciones.ahora || new Date());
    if (isNaN(capturado.getTime())) capturado = new Date();

    var semilla = hash(crudo + '|' + capturado.toISOString());
    var marcador = datos.marcador ? buscarMarcador(String(datos.marcador)) : buscarMarcador(crudo);
    var tipoEvento = evento.tipo && PLANTILLAS[evento.tipo] ? evento.tipo : clasificar(n, marcador);

    var poke = datos.pokemon ? { nombre: capitalizar(datos.pokemon), tipo: POKEDEX[norm(datos.pokemon)] || null } : buscarPokemon(crudo);
    var evo = buscarEvolucion(crudo);
    if (tipoEvento === 'evolucion' && evo) poke = { nombre: evo.a, tipo: POKEDEX[norm(evo.a)] || POKEDEX[norm(evo.de)] || null };

    var tecnica = datos.tecnica || buscarTecnica(crudo);
    var tipoTec = tecnica ? tipoDeTecnica(tecnica) : null;
    var tipoElemental = datos.tipo_elemental || (poke && poke.tipo) || tipoTec || tipoDeTecnica(crudo) || 'normal';
    if (!TIPOS[tipoElemental]) tipoElemental = 'normal';
    var tipoNombre = TIPOS[tipoElemental].nombre;

    var rival = datos.rival || buscarRival(crudo);
    if (rival && poke && norm(rival) === norm(poke.nombre)) rival = null;
    var nivel = datos.nivel || ((/nivel\s*(\d+)/i.exec(crudo) || [])[1]);
    var jMatch = /jornada\s*(\d+)/i.exec(crudo);
    var jornada = toInt(evento.jornada) || (jMatch ? +jMatch[1] : null) || toInt(opciones.jornadaPorDefecto) || 1;

    var P = poke ? poke.nombre : 'la nueva estrella';
    var Pmay = poke ? poke.nombre : 'La nueva estrella';
    var heroe = poke ? poke.nombre : 'El equipo';

    // Resultado
    var desenlace = null;
    if (tipoEvento === 'resultado') {
      if (marcador) {
        desenlace = marcador.propios > marcador.rival ? 'victoria' : marcador.propios < marcador.rival ? 'derrota' : 'empate';
        if (/derrota|has perdido|pierdes/.test(n) && desenlace === 'victoria') {
          // "Derrota 1-3": el marcador viene al revés
          desenlace = 'derrota';
        }
      } else {
        desenlace = /derrota|perdid|pierdes/.test(n) ? 'derrota' : /empate|empatas/.test(n) ? 'empate' : 'victoria';
      }
      if (desenlace === 'victoria' && marcador && Math.abs(marcador.propios - marcador.rival) >= 3) desenlace = 'goleada';
    }

    // Urgencia
    var tecInfo = tecnica ? tecnicaConocida(tecnica) : null;
    var tecLegendaria = !!(tecInfo && tecInfo.legendaria);
    var rarezaTop = /legendari|mitic|shiny|variocolor|brillante|dorad|ultra ?rar|epic/.test(n) || (LEGENDARIOS.test(n) && (tipoEvento === 'sobre' || tipoEvento === 'fichaje')) || tecLegendaria;
    var urgencia = 'baja';
    if (tipoEvento === 'evolucion' || tipoEvento === 'racha' || desenlace === 'goleada' || rarezaTop ||
        (tipoEvento === 'lesion' && /grave|larga|semanas|toda la temporada|rotura/.test(n))) urgencia = 'alta';
    else if (['fichaje', 'gol_supertecnica', 'lesion', 'sobre'].indexOf(tipoEvento) !== -1 ||
             desenlace === 'victoria' || desenlace === 'derrota') urgencia = 'media';
    if (evento.urgencia && /^(alta|media|baja)$/.test(evento.urgencia)) urgencia = evento.urgencia;

    // Sección
    var seccion = {
      fichaje: 'mercado', sobre: 'mercado', mercado: 'rumores',
      resultado: 'cronicas', racha: 'portada',
      gol_supertecnica: 'supertecnicas',
      lesion: 'vestuario', evolucion: 'vestuario', nivel: 'vestuario',
      otro: 'rumores'
    }[tipoEvento];
    if (desenlace === 'goleada' || (tipoEvento === 'evolucion') || (rarezaTop && tipoEvento !== 'lesion')) seccion = 'portada';
    if (evento.seccion && SECCIONES[evento.seccion]) seccion = evento.seccion;

    // Variables de plantilla
    var resumen = crudo
      .replace(/[¡!]/g, '')
      .replace(/^\s*(alerta|aviso|noticia|info|notificaci[oó]n|oferta recibida)[^:]{0,20}:\s*/i, '')
      .replace(/^[¿?\s]+/, '').replace(/[.\s]+$/, '');
    if (resumen.length > 70) resumen = resumen.slice(0, 67).replace(/\s+\S*$/, '') + '…';
    resumen = resumen.charAt(0).toLowerCase() + resumen.slice(1);
    if (poke) resumen = resumen.replace(new RegExp(norm(poke.nombre), 'i'), poke.nombre);

    var v = {
      P: P, HEROE: heroe, CRUDO: crudo,
      M: marcador ? marcador.texto : '',
      CONTRA: rival ? ' ante ' + rival : '',
      TEC: tecnica || 'la supertécnica',
      TIPONOMBRE: tipoNombre,
      TIPOX: 'aporta el músculo de tipo ' + tipoNombre,
      TIPOFRASE: poke && poke.tipo ? ', que aportará el carácter del tipo ' + tipoNombre + ' a la plantilla' : '',
      TIPOFRASE2: tipoTec ? ', una descarga de energía de tipo ' + TIPOS[tipoTec].nombre + ' imposible de detener' : '',
      DE: evo ? evo.de : P, A: evo ? evo.a : P,
      NIVELX: nivel ? ' ' + nivel : '',
      RESUMEN: resumen,
      SORPRESA: poke ? (rarezaTop ? '¡sale ' + P + ' y el estadio enloquece!' : 'sale ' + P + ' del sobre') : (rarezaTop ? '¡aparece una carta de leyenda!' : 'nuevas caras para la plantilla'),
      SOBREFRASE: poke
        ? (rarezaTop ? 'Que aparezca un ' + P + ' de esta categoría no ocurre todos los días: los cronistas más veteranos no recuerdan nada parecido.' : 'La llegada de ' + P + ' amplía el fondo de armario del equipo con un perfil de tipo ' + tipoNombre + '.')
        : 'Las nuevas incorporaciones amplían el fondo de armario del equipo.',
      TECNICAFRASE: tecnica ? '«' + tecnica + '» decidió el encuentro.' : '',
      TECNICAPARRAFO: tecnica
        ? 'La clave del partido tuvo nombre propio: «' + tecnica + '»' + (tipoTec ? ', una supertécnica ' + (tecLegendaria ? 'legendaria ' : '') + 'de tipo ' + TIPOS[tipoTec].nombre : '') + ' que ' + (desenlace === 'derrota' ? 'no bastó para cambiar el destino del choque.' : desenlace === 'empate' ? 'mantuvo vivo al equipo cuando peor pintaba.' : 'desniveló la balanza cuando más falta hacía.')
        : (desenlace === 'derrota'
            ? 'Al equipo le faltó chispa en los metros finales y el rival supo aprovechar cada una de sus ocasiones.'
            : desenlace === 'empate'
              ? 'Fue un partido de alternativas en el que ninguno de los dos conjuntos logró imponerse con claridad.'
              : (poke ? poke.nombre + ' fue el nombre propio de la tarde, omnipresente en ambas áreas.' : 'El equipo mostró oficio, orden y colmillo en los momentos decisivos.')),
      PITIDO: marcador
        ? 'El pitido final dejó el marcador en un ' + marcador.texto + ' que resume a la perfección lo vivido sobre el césped' + (rival ? ' ante ' + rival : '') + '.'
        : 'El pitido final puso el broche a un partido intenso' + (rival ? ' ante ' + rival : '') + '.',
      TIPOREFUERZO: poke && poke.tipo ? ' y refuerza el bloque de tipo ' + tipoNombre + ' de la plantilla' : '',
      CIERRE: {
        victoria: 'Con estos tres puntos, el equipo afronta la jornada ' + (jornada + 1) + ' con la moral por las nubes.',
        goleada: 'Una goleada que manda un mensaje claro al resto de la liga de cara a la jornada ' + (jornada + 1) + '.',
        empate: 'El punto obliga a afinar la puntería antes de la jornada ' + (jornada + 1) + '.',
        derrota: 'Toca pasar página y preparar a conciencia la jornada ' + (jornada + 1) + '.'
      }[desenlace] || '',
      GRAVEDAD: /grave|larga|semanas|rotura|toda la temporada/.test(n)
        ? 'Todo apunta a una baja prolongada que obligará a mover ficha en el mercado.'
        : 'En principio no parece nada grave, pero el cuerpo médico no quiere correr riesgos.'
    };

    var pl = PLANTILLAS[tipoEvento];
    var titularLista = tipoEvento === 'resultado'
      ? (marcador ? pl.titular[desenlace] : SIN_MARCADOR[desenlace])
      : pl.titular;
    var subLista = tipoEvento === 'resultado' ? pl.subtitulo[desenlace] : pl.subtitulo;

    var titular = capitalizar(rellenar(elegir(titularLista, semilla), v));
    if (!poke && tipoEvento !== 'resultado') titular = titular.replace(/^La nueva estrella/, Pmay);
    var subtitulo = capitalizar(rellenar(elegir(subLista, semilla >>> 3), v));
    if (!subtitulo) subtitulo = 'La redacción de Kanto recoge el último aviso llegado desde el campo.';
    var cuerpo = pl.cuerpo.map(function (p, i) { return capitalizar(rellenar(Array.isArray(p) ? elegir(p, semilla >>> (7 + i)) : p, v)); }).filter(Boolean);
    var extra = parrafoContexto(opciones.partida, tipoEvento, poke ? poke.nombre : null);
    if (extra) cuerpo.splice(cuerpo.length - 1, 0, extra);

    // Género periodístico: crónica, claves, opinión, última hora, en datos, perfil…
    var firma = elegir(FIRMAS, semilla >>> 5);
    var formato = elegirFormato(tipoEvento, semilla, opciones.recientes);
    if (formato !== 'cronica') {
      var alt = FORMATOS[formato]({
        tipo: tipoEvento, desenlace: desenlace, v: v, poke: poke, rival: rival, jornada: jornada,
        extra: extra, ctx: opciones.partida || null, crudo: crudo, semilla: semilla, tipoNombre: tipoNombre,
        clasico: cuerpo
      });
      if (alt) {
        if (alt.titular) titular = capitalizar(alt.titular);
        if (alt.subtitulo) subtitulo = capitalizar(alt.subtitulo);
        if (alt.cuerpo) cuerpo = alt.cuerpo.filter(Boolean).map(capitalizar);
        if (alt.firma) firma = alt.firma;
      } else formato = 'cronica';
    }

    var etiquetas = [SECCIONES[seccion].nombre, tipoNombre];
    if (poke) etiquetas.push(poke.nombre);
    if (tecnica) etiquetas.push(tecnica);
    if (rival) etiquetas.push(rival);

    return {
      id: 'nk-' + fechaCompacta(capturado) + '-' + hash(crudo + '|' + capturado.toISOString()).toString(36),
      fecha: capturado.toISOString(),
      jornada: jornada,
      seccion: seccion,
      titular: titular,
      subtitulo: subtitulo,
      cuerpo: cuerpo,
      pokemon_protagonista: poke ? poke.nombre : null,
      tipo_elemental: tipoElemental,
      urgencia: urgencia,
      tipo_evento: tipoEvento,
      marcador: marcador ? marcador.texto : null,
      supertecnica: tecnica || null,
      rival: rival || null,
      etiquetas: etiquetas,
      formato: formato,
      antetitulo: NOMBRE_FORMATO[formato],
      firma: firma,
      fuente: {
        origen: evento.origen || 'pokesoccer.com',
        via: evento.via || 'desconocida',
        texto_crudo: crudo
      }
    };
  }

  // Una frase que ata la noticia a la situación del club (partida.json → KantoPartida.contexto)
  function parrafoContexto(ctx, tipo, protagonista) {
    if (!ctx || !ctx.club) return null;
    var club = ctx.club;
    var otros = (ctx.titulares || []).filter(function (n) { return n !== protagonista; }).slice(0, 3);
    switch (tipo) {
      case 'resultado':
      case 'racha':
        if (!ctx.posicion) return null;
        return 'El ' + club + ' suma ' + ctx.puntos + ' puntos y ' +
          (ctx.posicion === 1 ? 'manda en la clasificación' : 'ocupa la ' + ctx.posicion + 'ª plaza') +
          (ctx.proximo_rival ? '. Próxima parada: ' + ctx.proximo_rival + '.' : '.');
      case 'lesion':
        return 'Un contratiempo serio para el míster' + (ctx.manager ? ' ' + ctx.manager : '') +
          ', que tendrá que recomponer el once' + (otros.length ? ' alrededor de ' + lista(otros) : '') + '.';
      case 'fichaje':
      case 'sobre':
      case 'evolucion':
        return otros.length ? (protagonista || 'La novedad') + ' se suma a un vestuario en el que ya brillan ' + lista(otros) + '.' : null;
      default:
        return null;
    }
  }

  function lista(a) {
    return a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0];
  }

  function toInt(x) {
    var v = parseInt(x, 10);
    return isFinite(v) && v > 0 ? v : null;
  }

  function fechaCompacta(d) {
    return d.toISOString().slice(0, 10).replace(/-/g, '');
  }

  return {
    redactar: redactar,
    SECCIONES: SECCIONES,
    TIPOS: TIPOS,
    POKEDEX: POKEDEX,
    normalizar: norm
  };
});
