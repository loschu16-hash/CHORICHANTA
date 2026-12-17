# CHORICHANTA — Arquitectura técnica

> Cómo está construido el juego por dentro. Se apoya en [00-VISION.md](00-VISION.md) (qué tiene que ser) y [01-DECISIONES.md](01-DECISIONES.md) (por qué es así). El estado real de cada pieza (implementada o no) está en [03-HOJA-DE-RUTA.md](03-HOJA-DE-RUTA.md).

---

## 1. Vista general en capas

```
┌──────────────────────────────────────────────────────────────┐
│  apps/web (Etapa 10)        apps/escritorio · Electron (12E)   │  Presentación
│  React · solo lee estado y envía acciones                     │
└───────────────▲───────────────────────────────┬──────────────┘
                │ instantáneas / señales        │ acciones de un actor
┌───────────────┴───────────────────────────────▼──────────────┐
│  packages/motor — API pública: crearSimulacion, avanzar,      │
│  actuar, guardar, cargar                                      │
├──────────────────────────────────────────────────────────────┤
│  sistemas/ (dominio argentino, en español)                    │  Simulación
│  calendario · actores · partidos · provincias · constitución  │
│  ejecutivo · economía · presupuesto · congreso · elecciones   │
│  judicial · sociedad · medios · exterior · eventos            │
├──────────────────────────────────────────────────────────────┤
│  core/ (motor genérico, en inglés)                            │  Motor
│  calendar · clock/processes · rng · variables · effects ·     │
│  conditions · modifiers · scheduler · bus · history ·         │
│  actors · actions · persistence                               │
└──────────────────────────────────────────────────────────────┘
                ▲
                │ JSON validado
┌───────────────┴──────────────────────────────────────────────┐
│  content/ (YAML) → tools/contenido (valida con Zod)           │  Datos
└──────────────────────────────────────────────────────────────┘
```

**Regla de dependencias:**
- `core` no importa nada de `sistemas`.
- `sistemas` no importa nada de la presentación.
- La presentación no modifica el estado: solo llama a `actuar(...)` y lee.

El motor no usa APIs de Node ni del navegador, así que el mismo código corre en tests, en la CLI, en un Web Worker y en Electron.

---

## 2. Conceptos del motor (`core/`)

### 2.1 Tiempo: días enteros y calendario propio
- Una fecha es un **entero**: días desde el 01/01/1970 en el calendario gregoriano. No se usa `Date` de JavaScript (D-009).
- `calendar.ts` hace la aritmética: año, mes y día; día de la semana; meses; "n-ésimo domingo del mes"; Pascua.
- Los feriados y las fechas institucionales argentinas **no** están en el núcleo: son datos (`content/calendario/`) que interpreta el sistema `calendario`.

### 2.2 Reloj y procesos de frecuencia múltiple (D-001)
Cada sistema registra **procesos** con una frecuencia y una **fase**:

| Frecuencia | Ejemplo previsto |
|---|---|
| `diaria` | mercado cambiario, riesgo país, protestas en curso |
| `semanal` (día de la semana) | personajes que "piensan", avance de causas judiciales |
| `mensual` (día del mes, o último) | IPC, actividad, ejecución presupuestaria |
| `trimestral` | empleo, PBI |
| `anual` (mes y día) | aguinaldo, presupuesto |
| `condicion` (predicado sobre la fecha) | "4.º domingo de octubre de años impares" |

Un día de simulación corre en este orden:
1. Avanza la fecha.
2. Vencen los modificadores.
3. Se ejecuta lo agendado para hoy.
4. Corren los procesos que tocan hoy, **ordenados por fase** (ver §4).
5. Se despachan las señales.
6. Si quedó una **decisión pendiente** para un actor controlado por el jugador, el avance se detiene (pausa automática).

### 2.3 Estado
- Un único objeto `EstadoJuego` serializable: `meta` (fecha, semilla, versión) más una **porción por sistema** (`estado.economia`, `estado.congreso`…).
- Las entidades (provincias, personajes, bancas, países, causas, medios) viven en **tablas por id** dentro de la porción de su sistema dueño. Se referencian siempre por id, nunca por objeto anidado.
- **Dueño único (D-008):** cada porción la modifica solo su sistema dentro de sus procesos. Desde afuera se cambia únicamente con **Efectos**.

### 2.4 Registro de variables
Cada sistema **declara** las variables que expone: ruta, rango, unidad, descripción, dueño y si admite efectos externos. Por ejemplo:

```ts
{ ruta: 'economia.reservasBrutas', min: -50_000, max: 500_000, unidad: 'MUSD', dueño: 'economia', escribible: true }
{ ruta: 'provincias.*.alineamiento', min: -100, max: 100, dueño: 'provincias', escribible: true }
```

Con ese registro, el contenido se valida al compilar (un evento que modifica `economia.inflasion` falla con un error claro), los efectos se acotan a su rango y las herramientas de depuración saben qué mostrar.

### 2.5 Efectos (D-008)
Un efecto es **dato**, siempre con una **causa**:

```yaml
- { op: sumar, ruta: provincias.cordoba.alineamiento, valor: -15 }
- { op: fijar, ruta: ejecutivo.flags.cepo, valor: true }
- { op: multiplicar, ruta: economia.tipoCambio.blue, valor: 1.04 }
- { op: agendar, en_dias: 90, efectos: [ ... ] }      # consecuencia diferida
- { op: agendar, en_dias: 30, evento: rebote_precios }
- { op: modificador, id: precios_cuidados, clave: economia.presionInflacionaria, valor: -0.6, dias: 60 }
- { op: hecho, tipo: ajuste_fiscal, etiquetas: [economia, ajuste] }  # queda en la memoria histórica
- { op: senal, nombre: congreso.proyectoPresentado, datos: { ... } }
- { op: <tipo registrado por un sistema>, ... }        # ej. abrirCausa, que registra el sistema judicial
```

```ts
Causa = { tipo: 'accion' | 'decision' | 'proceso' | 'agendado' | 'senal' | 'escenario', id: string, actor?: string, origen?: Causa }
```

Una acción del jugador y una de la IA tienen la misma `tipo: 'accion'`; las distingue el actor.

El resolutor **primero verifica toda la lista** (rutas registradas, permisos de escritura, tipos, factores) y recién entonces la aplica: una lista de efectos se aplica entera o no se aplica. Después aplica cada cambio acotado y lo anota en el **libro de cambios** (`ruta, antes, después, causa, fecha`). La cadena `origen` permite responder "¿por qué pasó esto?": este paro vino de esta protesta, que vino de este ajuste, que vino de esta decisión.

### 2.6 Normas y políticas: estado vigente, no deltas sueltos
Una ley, un DNU o una resolución **no** aplican una suba única. Activan una **política** (un conjunto de modificadores y reglas) que existe **mientras la norma está vigente**. Si la Justicia declara nulo un DNU o el Congreso deroga una ley, la política se retira y el sistema vuelve a calcular sin ella. Esto evita "deshacer" efectos y es como funciona en la realidad.

### 2.7 Modificadores
Son factores con duración que los **modelos leen**: los modificadores no cambian variables directamente. Por ejemplo, el modelo de inflación suma `modificadores.total('economia.presionInflacionaria')`. Cada uno tiene origen (causa), clave, valor, inicio y fin opcional (indefinido si depende de una norma vigente).

### 2.8 Agenda (consecuencias diferidas)
Es una cola persistente de cosas que van a pasar en un día futuro: efectos, eventos o señales. Es **dato serializable**, nunca funciones, para que se pueda guardar. Es el mecanismo central de CON-01 y CON-02: la medida de hoy deja agendada su consecuencia de dentro de seis meses.

### 2.9 Memoria histórica (CON-03)
El historial guarda los **hechos** relevantes de la partida: tipo, fecha, actores, etiquetas, datos, causa e importancia. Tiene consultas del tipo "¿hubo un ajuste en los últimos 180 días?" o "¿cuántas veces este gobernador fue destratado?", que usan las condiciones de eventos, la IA de los personajes y los medios. El libro de cambios detallado se conserva por una ventana reciente; los hechos son permanentes.

### 2.10 Condiciones declarativas (D-011)
```yaml
condicion:
  todas:
    - { var: economia.inflacionMensual, mayor: 6 }
    - { var: exterior.paises.fmi.relacion, menor: 0 }
    - { no: { flag: ejecutivo.acuerdoFmiVigente } }
    - { historial: { tipo: ajuste_fiscal, ultimos_dias: 180, minimo: 1 } }
    - { fecha: { mes: [3, 4, 5] } }
    - { contar: { en: provincias, donde: { var: $.alineamiento, menor: -40 }, minimo: 6 } }
```
Las condiciones se evalúan sin `eval`, con el mismo evaluador para eventos, acciones, IA y finales.

### 2.11 Señales (bus)
Notificaciones internas tipadas, como `congreso.leySancionada`, `judicial.causaAbierta` o `calendario.fechaInstitucional`. Los sistemas se **suscriben** para reaccionar sin importarse entre sí. Las señales son efímeras; lo que importa recordar se guarda como hecho.

### 2.12 Actores y acciones (D-007)
- Un **actor** es una persona o una institución, con roles (`presidente`, `gobernador:cordoba`, `diputado`, `ministro:economia`…) y un controlador: `jugador` o `ia`.
- Una **acción** es una definición con: roles que pueden ejecutarla, parámetros, condiciones de disponibilidad, costos, **controles de legalidad** y ejecución (que devuelve efectos).
- Todas las acciones, del jugador o de la IA, pasan por el mismo circuito:

```
actuar(actor, accion, params)
  → ¿el actor tiene el rol?          (si no: imposible)
  → ¿está disponible?                 (condiciones: fecha, recursos, estado)
  → controles de legalidad            (los registra el sistema constitucional)
       → veredicto: legal | gris | inconstitucional, con los artículos citados
         (o sin_evaluar, si ningún control registrado aplica a esa acción)
       → si es gris o inconstitucional y no se aceptó el riesgo: se devuelve el veredicto sin ejecutar
  → ejecución → efectos con causa { tipo: 'accion', actor }   (los costos son parte de esos efectos)
  → hecho en la memoria histórica + señales nucleo.accionEjecutada / nucleo.accionIrregular
```

**Decisiones pendientes:** un efecto `decision` crea una decisión para un actor, con opciones (cada una con sus efectos), un vencimiento y una opción por defecto. Si el actor la controla el jugador, `avanzar` se detiene el día en que aparece. Si vence sin respuesta, se aplica la opción por defecto: no decidir también es decidir.

Lo ilegal **no se bloquea**: se advierte, se registra, y después reaccionan la Justicia, el Congreso, los medios y la sociedad (INS-08, INS-09).

**Mirar no cambia el juego:** el código de afuera de los sistemas (CLI, interfaz) recibe un contexto de **solo lectura** (`sim.contexto`), y sus evaluaciones de condiciones con `azar` usan un generador descartable, así que consultar el estado nunca altera el futuro de la partida (D-009). Para preparar escenarios, tests y herramientas existe `sim.inyectar(efectos, causa)`, que **no** es parte del juego.

### 2.13 Persistencia
- Una partida guardada es un JSON con: formato, versión del guardado, versión de cada sistema, hash del contenido y estado completo (incluidos los estados del RNG, la agenda, los modificadores y el historial).
- Cada sistema declara **migraciones** de su porción, así que actualizar el juego no rompe partidas en curso.
- El motor solo convierte la partida en texto y de vuelta (`serialize` / `deserialize`); no sabe dónde se guarda. Hoy la CLI escribe archivos. Una interfaz de almacenamiento con IndexedDB (web) y disco (Tauri) es **trabajo previsto** para las Etapas 10 y 12.
- **Garantía comprobada por tests:** guardar en el día N, cargar y seguir produce exactamente la misma partida que no haber guardado.

### 2.14 Aleatoriedad (D-009)
Usa un PRNG `sfc32` con semilla y **un flujo por sistema** (derivado de la semilla y el nombre del flujo). El estado de cada flujo se guarda con la partida.

---

## 3. Contrato de un sistema

```ts
interface Sistema<P> {
  id: string;                       // 'economia' → dueño de estado.economia
  version: number;                  // para migraciones de guardado
  dependeDe?: string[];             // sistemas que tienen que existir
  variables?: DefVariable[];        // lo que expone (§2.4)
  esquemasContenido?: DefContenido[]; // qué YAML lee y con qué esquema
  estadoInicial(escenario, contenido): P;
  procesos?: DefProceso<P>[];       // frecuencia + fase + función
  acciones?: DefAccion[];
  tiposEfecto?: DefTipoEfecto[];    // ej. 'abrirCausa'
  controlesLegalidad?: DefControl[];// solo lo usa el sistema constitucional
  suscripciones?: Record<Senal, Manejador>;
  migraciones?: Record<number, (viejo: unknown) => unknown>;
}
```

Agregar un sistema nuevo (por ejemplo, Fuerzas Armadas) es escribir un módulo con esta forma y registrarlo. El motor no cambia.

---

## 4. Orden de fases de un día

Las fases son una lista ordenada en configuración. Cada proceso declara en qué fase corre:

| # | Fase | Qué pasa (cuando sus sistemas existan) |
|---|---|---|
| 10 | `calendario` | feriados, fechas institucionales, inicio o fin de sesiones |
| 20 | `mundo` | mercados globales, política de otros países |
| 30 | `economia` | mercados → precios → actividad → empleo → fiscal |
| 40 | `provincias` | finanzas provinciales, decisiones de gobernadores |
| 50 | `sociedad` | condiciones de vida, demandas, protestas |
| 60 | `opinion` | opinión por segmento y provincia; popularidad, legitimidad, gobernabilidad |
| 70 | `actores` | personajes con IA que "piensan" hoy y actúan |
| 80 | `instituciones` | Congreso (sesiones, comisiones, votaciones), Justicia (causas, fallos) |
| 90 | `elecciones` | jornadas electorales, escrutinio, recambio de autoridades |
| 100 | `eventos` | evaluación de acontecimientos con sus condiciones |
| 110 | `medios` | hechos del día → noticias según cada medio |
| 120 | `cierre` | chequeo de finales, autoguardado |

---

## 5. Sistemas de dominio previstos

"Dueño" significa qué porción del estado escribe cada sistema. "Etapa" es cuándo se implementa (ver la hoja de ruta). **Existen hoy:**
- `calendario` (Etapa 0);
- `partidos`, `congreso`, `exterior` y `poblacion`, en su estructura (Etapa 2);
- `actores` (Etapa 2), con IA;
- `provincias` (Etapas 2 y 3), con autonomía e intervención;
- `constitucion` y `ejecutivo` (Etapa 3);
- `economia` (núcleo macroeconómico diario) e `informacion` (estadísticas oficiales con rezago), en la Etapa 4A;
- `fiscal` (Tesoro, coparticipación diaria, cuentas provinciales y ATN), en la Etapa 4B, con la deuda pública desde la 4C;
- `presupuesto` (ley vigente, proyecto, prórroga y modificaciones), en la Etapa 4C;
- `sectores` (sectores productivos, bancos, comercio por socio y empresas), en la Etapa 4E.

- `congreso` y `elecciones` completos (Etapa 5) y `justicia` (Etapa 6);
- `sociedad` (vida cotidiana y opinión) y `encuestas`, en la Etapa 7A, `conflictos` (grupos de interés), en la 7B, `medios`, en la 7C, y `provinciales` (elecciones de gobernador), en la 7D. En la 8A, `exterior` pasó a mover mercados, crisis y gobiernos extranjeros (fase `mundo`, antes de la economía), y la 8B agregó `diplomacia` (embajadas, visitas y conflictos; desde la 8C, también los tratados, y desde la 8D, sanciones, cumbres y créditos). En la 9A llegó `eventos` (acontecimientos) y en la 9B, `palabra` (discursos, promesas, conferencias y frases).

El resto de esta tabla todavía no existe.

| Sistema | Dueño de | Frecuencias principales | Etapa |
|---|---|---|---|
| `calendario` | fechas del juego, feriados, períodos (sesiones ordinarias, cosechas) | diaria | 0 |
| `actores` | personajes: personalidad, objetivos, relaciones, memoria, cargos | IA semanal + por señales | 2 |
| `partidos` | partidos, facciones, coaliciones, internas | mensual + por señales | 2 / 5 |
| `provincias` | 24 jurisdicciones: gobierno, legislatura, finanzas, recursos, calendario electoral propio | diaria (coparticipación) / mensual | 2 / 3 / 4 |
| `constitucion` | catálogo de reglas, controles de legalidad, contador de violaciones | por acción | 3 |
| `ejecutivo` | Presidencia, gabinete, decretos, políticas vigentes, capital político | por acción + semanal | 3 |
| `economia` | mercados, precios, salarios, sectores, empleo, BCRA, bancos, comercio exterior, deuda | diaria / mensual / trimestral | 4 |
| `presupuesto` | ley de presupuesto, partidas, ejecución, transferencias | anual + mensual | 4 |
| `congreso` | 329 bancas, bloques, comisiones, expedientes, sesiones, votaciones | según calendario legislativo | 5 |
| `elecciones` | cronograma, campañas, alianzas, escrutinio por distrito (D'Hondt), recambio | por fecha | 5 / 7 |
| `judicial` | tribunales, jueces, Corte, causas, amparos, control de constitucionalidad | semanal + por acción | 6 |
| `sociedad` | población por provincia y estrato, vida cotidiana, grupos de interés, protestas | mensual / diaria | 7 |
| `opinion` | opinión por segmento, encuestas, popularidad, legitimidad, gobernabilidad | semanal | 7 |
| `exterior` | países, organismos, embajadas, tratados, comercio, mercados globales | diaria / semanal / mensual | 8 |
| `eventos` | acontecimientos condicionados y cadenas | diaria | 9 |
| `medios` | medios, periodistas, líneas editoriales, noticias generadas | diaria | 7 / 9 |
| `informacion` | estadísticas publicadas (con rezago), encuestas con error (D-010) | según calendario estadístico | 4 / 7 |

---

## 6. Cómo se conectan (cadenas causales que la arquitectura debe sostener)

```mermaid
flowchart LR
  ACT[Actor: jugador o IA] -->|acción| LEG{Controles de<br/>legalidad}
  LEG -->|veredicto| ACT
  LEG -->|efectos con causa| RES[Resolutor de efectos]
  RES --> EST[(Estado)]
  RES --> HIS[(Memoria histórica)]
  RES --> AG[(Agenda)]
  AG -->|en N días| RES
  EXT[Exterior] --> ECO[Economía]
  ECO --> SOC[Sociedad]
  ECO --> PRE[Presupuesto]
  PRE --> PROV[Provincias]
  SOC --> OPI[Opinión]
  MED[Medios] --> OPI
  OPI --> ELE[Elecciones]
  ELE --> CON[Congreso]
  ELE --> PROV
  PROV -->|gobernadores mueven votos| CON
  CON -->|leyes → políticas| ECO
  CON -->|juicio político, interpelación| ACT
  LEG -->|violaciones| JUD[Judicial]
  JUD -->|nulidades, causas, fallos| RES
  HIS --> EVT[Eventos]
  HIS --> IA[IA de personajes]
  HIS --> MED
```

Ejemplos que el diseño tiene que poder producir sin código especial, solo con datos y modelos:

- **Populismo diferido:** un bono masivo sube la popularidad hoy, se financia con emisión y la emisión agenda presión inflacionaria. A los cuatro meses aparece la inflación publicada, los medios la amplifican, cae la opinión de la clase media y los aliados se alejan en el Congreso.
- **DNU tributario:** el control de legalidad lo marca como inconstitucional (art. 99 inc. 3). Si el jugador lo firma igual, la política entra en vigencia, se abre una causa por amparo, el juez la suspende y la política se retira. Queda el hecho histórico, baja la legitimidad y la oposición lo usa en la sesión.
- **Gobernador maltratado:** la memoria guarda el desaire, la IA del gobernador baja su opinión del presidente, sus diputados se abstienen y su provincia demanda a la Nación ante la Corte por fondos (art. 117).

---

## 7. Personajes autónomos (implementado en la Etapa 2: ver D-021 y D-023)

- **Rasgos:** ideología en 5 ejes (economía Estado↔mercado, social progresista↔conservador, institucional republicano↔decisionista, federal centralista↔federalista, internacional occidental↔multipolar), más rasgos de personalidad (lealtad, ambición, pragmatismo, honestidad, ego, competencia, carisma) e identidades (peronista, radical, libertario, etc.).
- **Objetivos:** ser reelecto, llegar a gobernador, conseguir fondos para su provincia, cuidar su imagen, enriquecerse, liderar su partido. Tienen pesos según su personalidad.
- **Relaciones:** una opinión dirigida entre pares, compuesta por **motivos con fecha que se desvanecen** ("me ayudaste con la obra +20, vence en 1 año"; "me humillaste en público −30").
- **Decisión:** utilidad. Cuando le toca pensar a un personaje (semanalmente o cuando una señal lo involucra), enumera las acciones que su rol le permite, estima cuánto aportan a sus objetivos (con información **percibida**, D-010), agrega ruido según su personalidad y actúa por la misma API que el jugador.
- **Negociación:** las propuestas son objetos ("te voto el presupuesto si me das la obra y un ministerio") que el otro evalúa con su utilidad, pueden aceptarse, rechazarse o contraofertarse, y su cumplimiento o incumplimiento queda en la memoria.

---

## 8. Rendimiento
- Objetivo: **≤ 5 ms por día simulado** con todos los sistemas, y un mandato completo sin interfaz en segundos.
- La IA no corre para todos todos los días: cada personaje piensa según su agenda o cuando una señal lo involucra.
- La población se modela por **estratos** (24 provincias × pocos estratos socioeconómicos), no por individuos.
- El motor corre en un Web Worker y la interfaz recibe un resumen por día (`packages/vista`, D-074): unos 0,5 ms cada uno.
- Hay una prueba de rendimiento en la suite de tests desde la Etapa 0.

---

## 9. Estructura del repositorio

```
CHORICHANTA/
├── README.md
├── package.json                 ← workspaces + scripts
├── tsconfig.base.json
├── vitest.config.ts
├── docs/
│   ├── 00-VISION.md
│   ├── 01-DECISIONES.md
│   ├── 02-ARQUITECTURA.md
│   ├── 03-HOJA-DE-RUTA.md
│   ├── 04-MARCO-CONSTITUCIONAL.md
│   └── 05-CALENDARIO.md
├── content/                     ← datos del juego (YAML)
│   ├── calendario/
│   └── escenarios/
├── packages/
│   └── motor/
│       ├── src/
│       │   ├── core/            ← motor genérico (inglés)
│       │   ├── contenido/       ← registro de esquemas y carga de contenido
│       │   ├── sistemas/        ← un directorio por sistema (español)
│       │   │   └── calendario/
│       │   └── index.ts         ← API pública
│       └── test/
├── tools/                       ← CLI: validar contenido, simular
├── packages/vista/              ← textos y resúmenes de solo lectura, comunes a la CLI y a la interfaz
└── apps/                        ← web (Etapa 10) y escritorio (Etapa 12)
```

## 10. Convenciones
- **Idioma:** según D-014.
- **Unidades explícitas** en nombres o en el registro de variables: montos en millones de USD (`MUSD`) o millones de pesos (`MARS`); tasas mensuales en % (`inflacionMensual`); índices de 0 a 100 o de −100 a 100.
- **Sin números mágicos:** los coeficientes de los modelos van en `content/` (calibración).
- **Toda regla institucional cita su norma** (`fuente: 'CN art. 99 inc. 3'`).
- **Tests:** cada pieza del núcleo, con casos límite; cada regla constitucional, con su caso permitido y su caso prohibido; integración, con partidas con semilla fija.
- **«A verificar»:** lo que no está confirmado contra la norma vigente se marca así en el dato y en [04-MARCO-CONSTITUCIONAL.md](04-MARCO-CONSTITUCIONAL.md).
