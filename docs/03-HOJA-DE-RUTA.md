# CHORICHANTA — Hoja de ruta y estado real

> **Fuente de verdad sobre qué existe y qué no (TRB-03).** Si algo no figura acá como ✅, no está implementado, aunque esté descrito en otros documentos.
>
> ✅ implementado y con tests · 🔨 en curso · 📐 especificado (solo documento) · 💭 idea o decisión pendiente

## Etapas

| Etapa | Nombre | Alcance | Estado |
|---|---|---|---|
| 0 | **Fundaciones técnicas** | Repositorio, motor genérico (tiempo, efectos, condiciones, agenda, memoria, actores y acciones, contenido, guardado), sistema `calendario` y CLI | ✅ |
| 1 | **Arquitectura general** | Documentos 00 a 05 | ✅ (se revisa al cierre de cada etapa) |
| 2 | **Simulación y variables** | Modelo de entidades completo y escenario inicial: 24 jurisdicciones con datos reales de base, 329 bancas, partidos (estructura, facciones), personajes (rasgos, objetivos, relaciones con memoria, IA de utilidad básica), países (estructura), estratos de población; registro completo de variables | ✅ |
| 3 | **Sistema institucional y constitucional** | Sistema `constitucion` (controles de legalidad del doc. 04), `ejecutivo` (gabinete, decretos, refrendo, políticas vigentes como modificadores), autonomía provincial y gobernadores con IA, acefalía, emergencias, legitimidad | ✅ (ver alcance e informe abajo) |
| 4 | **Economía y presupuesto** | Sectores productivos, mercados (cambiario, bonos, riesgo país), BCRA y bancos, precios y salarios, empleo, comercio exterior, fiscal y deuda, presupuesto (formulación, ley, ejecución, prórroga), coparticipación diaria y ATN, estadísticas publicadas con rezago | 📐 |
| 5 | **Congreso y negociaciones** | Ciclo completo de los proyectos (arts. 77–84), comisiones, sesiones y quórum, votación banca por banca, 20 legisladores clave, propuestas y negociación, DNU y Bicameral, veto e insistencia, interpelación y moción de censura, acusación en juicio político; partidos (internas, coaliciones); **elecciones nacionales** (D'Hondt, Senado, presidencial con doble vuelta, recambio el 10/12) | 📐 |
| 6 | **Poder Judicial** | Tribunales y jueces (personajes), Corte, Consejo de la Magistratura, causas (máquina de estados), amparos y cautelares, control de constitucionalidad, desacato, juicio político (Senado), demandas de provincias | 📐 |
| 7 | **Sociedad y opinión pública** | Estratos por provincia y vida cotidiana (vivienda, educación, salud, empleo, seguridad, desigualdad, consumo), grupos de interés con IA, protestas y huelgas, opinión por segmento, encuestas con error, popularidad, legitimidad y gobernabilidad; **medios** como actores (línea editorial, credibilidad, alcance); **elecciones provinciales** | 📐 |
| 8 | **Relaciones exteriores** | Países y organismos con intereses e IA, gobiernos extranjeros que cambian, embajadas y embajadores, visitas, tratados (con aprobación del Congreso), comercio bilateral, sanciones, mercados globales (commodities, tasas), crisis internacionales | 📐 |
| 9 | **Acontecimientos dinámicos** | Motor de eventos con condiciones, cadenas y enfriamientos; generación de **noticias** a partir de los hechos de la simulación; contenido satírico (escándalos, conferencias, discursos, frases) | 📐 |
| 10 | **Interfaz gráfica** | `apps/web` con React: tablero de gobierno profesional, control del tiempo, paneles por sistema, mapa, hemiciclo, diario; el motor corre en un Web Worker | 📐 |
| 11 | **Pruebas, balance y optimización** | Simulaciones masivas con bots, calibración de modelos, rendimiento | 📐 (la infraestructura arranca en la Etapa 0) |
| 12 | **Modos de juego y Steam** | Campaña electoral, gobernador, Congreso, crisis nacional, sandbox, historia alternativa; empaquetado Tauri | 📐 |

**Orden y dependencias:** 0 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12. Algunas piezas se adelantan cuando otra etapa las necesita (por ejemplo, la estructura de partidos está en la 2 y su dinámica en la 5).

**Decisiones pendientes:**
- 💭 **Elecciones municipales (ELE-01):** el país tiene más de 2.000 municipios. Propuesta: modelar los intendentes de los municipios más relevantes (capitales y grandes distritos del conurbano, unos 40) y el resto agregado por provincia. Se define en la Etapa 7.
- 💭 **Herramienta de inspección visual para desarrollo** antes de la Etapa 10 (no es la interfaz del juego). Se evalúa si la CLI no alcanza.

**Definición de "terminado" para cada etapa:**
1. Código con tests en verde.
2. Documentos actualizados (marco constitucional, decisiones, esta hoja).
3. Demostración reproducible en la CLI con semilla fija.
4. Un informe de cierre: **qué se terminó, qué falta y qué se encontró en el camino** (TRB-07).

---

## Etapa 0 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 0.1 | Repositorio | git, npm workspaces, TypeScript 7 estricto, Vitest 5, scripts (`test`, `typecheck`, `contenido`, `sim`, `verificar`) | ✅ |
| 0.2 | Calendario (núcleo) | `core/calendar.ts`: fechas enteras, día de la semana, meses, n-ésimo día, Pascua | ✅ |
| 0.3 | Aleatoriedad | `core/rng.ts`: sfc32 con semilla, flujos por sistema, estado serializable | ✅ |
| 0.4 | Rutas y variables | `core/paths.ts`, `core/variables.ts`: lectura y escritura por ruta, registro con rangos, comodines y dueño | ✅ |
| 0.5 | Efectos | `core/effects.ts`, `core/ledger.ts`, `core/cause.ts`: tipos base, resolutor con causa encadenada, acotado, libro de cambios, tipos registrables | ✅ |
| 0.6 | Condiciones | `core/conditions.ts`: todas, alguna, no, var (con referencias), flag, historial, fecha, contar, azar | ✅ |
| 0.7 | Modificadores | `core/modifiers.ts`: factores con duración y origen; total por clave; vencimiento | ✅ |
| 0.8 | Agenda | `core/scheduler.ts`: cola persistente de efectos, eventos y señales futuros, que conserva los permisos de quien agendó | ✅ |
| 0.9 | Señales | `core/bus.ts`: emisión en cola, suscripción por patrón, protección contra ciclos | ✅ |
| 0.10 | Memoria histórica | `core/history.ts`: hechos con etiquetas, actores, causa; consultas por tipo, etiqueta, actor y ventana | ✅ |
| 0.11 | Actores y acciones | `core/actors.ts`, `core/actions.ts`, `core/decisions.ts`: circuito único con controles de legalidad (vacíos hasta la Etapa 3) y decisiones pendientes con vencimiento | ✅ |
| 0.12 | Simulación | `core/simulation.ts`, `core/clock.ts`, `core/registry.ts`: sistemas con dependencias, procesos por frecuencia y fase, `advance` con pausa por decisión | ✅ |
| 0.13 | Contenido | `core/schemas.ts` (efectos y condiciones validados contra el registro), `tools/lib/cargar-contenido.ts`, `npm run contenido` | ✅ |
| 0.14 | Guardado | `core/persistence.ts`: serializar, cargar, migraciones; test "guardar y seguir = no guardar" | ✅ |
| 0.15 | Sistema `calendario` | feriados de la Ley 27.399, días hábiles, fechas institucionales y estacionales como señales, datos en YAML | ✅ |
| 0.16 | CLI | `npm run sim`: correr N días con semilla, ver lo que pasó, guardar y cargar | ✅ |
| 0.17 | Rendimiento | test de un mandato completo (1.461 días) por debajo de 5 ms/día | ✅ (medido: ≈ 0,01–0,06 ms/día con los sistemas actuales) |

**Fuera del alcance de la Etapa 0, a propósito:** economía, Congreso, Justicia, personajes, provincias y cualquier mecánica de juego. La Etapa 0 entrega el motor sobre el que se apoyan; no simula nada de política todavía.

### Informe de cierre de la Etapa 0

**Qué se terminó**
- El motor completo descrito en [02-ARQUITECTURA.md §2](02-ARQUITECTURA.md), con 52 tests en verde (6 de ellos agregados tras la revisión de código): aritmética de fechas, aleatoriedad, efectos, condiciones, modificadores, agenda, señales, memoria, acciones con legalidad, decisiones, simulación y guardado.
- Sistema `calendario` con datos reales: feriados de 2027 en adelante, trasladables, días hábiles, fechas electorales calculadas (28/10/2029 y 26/10/2031), PASO según el escenario, sesiones ordinarias, aguinaldos, cosechas, paritarias y picos energéticos.
- Escenario `asuncion_2027` con el actor del jugador (la Presidencia, como institución, hasta que la Etapa 2 traiga personajes).
- CLI de desarrollo (`npm run sim`) con guardado y carga.

**Qué falta (y no es de la Etapa 0)**
- Todos los sistemas de dominio salvo `calendario`. Hoy no hay ninguna acción de juego real registrada, ni controles de legalidad reales: solo existen en los tests, como ejemplos.
- La CLI todavía no permite ejecutar acciones ni responder decisiones de forma interactiva; se suma cuando haya acciones reales (Etapa 2 o 3).

**Qué se encontró en el camino**
- Quedaron marcados **⚠ a verificar**: la regla especial del 17 de junio (Güemes), las normas de las fechas del aguinaldo, el artículo del Código Electoral sobre el cuarto domingo de octubre y la vigencia de las PASO (en el escenario son un parámetro, hoy apagado).
- `npm` avisa que el script de instalación de `esbuild` (dependencia de Vitest) no está aprobado; las herramientas igual funcionan porque usan el binario precompilado. No requiere acción por ahora.

---

## Ajustes entre la Etapa 0 y la 2 (tras la revisión)

| # | Ajuste | Estado |
|---|---|---|
| A.1 | Matemática determinista entre plataformas (`core/dmath.ts`, test guardián y huella fija), D-019 | ✅ |
| A.2 | Los tipos de efecto propios de cada sistema se verifican antes de aplicar la lista (`verificar`), así que las listas siguen siendo atómicas | ✅ |

## Etapa 2 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 2.1 | Verificar los datos reales | Censo 2022, superficies, legislaturas, renovación de Diputados por distrito (2023/2025) y grupos del Senado, con las fuentes citadas en el YAML | ✅ |
| 2.2 | Núcleo para la etapa | Escenarios por carpeta con datos por sistema (D-020), `actoresIniciales`, API de la IA (`previsualizar`, `actuar`, `decidir`), aportes en las opciones de decisión | ✅ |
| 2.3 | Ideología y reparto electoral | `sistemas/comun/ideologia.ts` (5 ejes) y `electoral.ts` (D'Hondt, 2+1, mayorías) | ✅ |
| 2.4 | Sistema `partidos` | 8 partidos ficticios con facciones, cohesión y coaliciones | ✅ |
| 2.5 | Sistema `actores` | 46 personajes por arquetipo, relaciones con motivos que se desvanecen, efecto `relacion`, memoria semanal e IA de utilidad (D-023) | ✅ |
| 2.6 | Sistema `provincias` | 24 jurisdicciones con datos reales y gobiernos del escenario; alineamiento con la Nación | ✅ |
| 2.7 | Sistema `congreso` | 329 bancas calculadas con reglas reales (D-022), bloques, interbloques, legisladores clave, oficialismo y mayorías | ✅ |
| 2.8 | Sistemas `exterior` y `poblacion` | 12 países y 6 organismos con conducción ficticia; 5 estratos por jurisdicción que suman exacto el censo | ✅ |
| 2.9 | Escenario `asuncion_2027` | Carpeta completa con los seis sistemas | ✅ |
| 2.10 | CLI de inspección | `npm run inspeccionar -- [congreso\|provincias\|partidos\|personajes\|exterior\|poblacion\|todo]` | ✅ |
| 2.11 | Tests y documentación | 86 tests (5 agregados tras la revisión de código); D-019 a D-023; este informe | ✅ |

### Informe de cierre de la Etapa 2

**Qué se terminó**
- **El país existe como modelo de entidades conectado:** partidos → personajes → gobiernos provinciales → Congreso, más el exterior y la población. Todo se crea desde datos, se valida y se guarda.
- **Datos reales verificados** con fuentes citadas: población del Censo 2022 (total 45.892.285), superficies, las 24 legislaturas (tipo, bancas y renovación), los 257 diputados con su renovación por bienio y los tres grupos del Senado. La verificación corrigió un dato que yo había reconstruido de memoria (la legislatura de Corrientes tiene 30 diputados, no 26) y **confirmó** los grupos del Senado.
- **Situación de partida del escenario 2027:**
  - El oficialismo (ARC + CRE) tiene **66 de 257 diputados** y **19 de 72 senadores**.
  - La oposición está fragmentada: MNP 94, FL 68 e Interbloque Federal 26.
  - Hay 7 gobernadores propios de 24.
  - La vicepresidenta tiene una relación tibia con el presidente (+11).
- **La IA de utilidad funciona por el mismo circuito que el jugador**, y está probada con acciones de test: los caudillos piden fondos; los honestos evitan atajos ilegales; las decisiones se resuelven según los objetivos de cada personaje.

**Qué falta (y no es de la Etapa 2)**
- **Ninguna acción real de juego todavía.** La IA está lista, pero hoy no tiene qué hacer, salvo resolver decisiones; las primeras acciones reales llegan con el Ejecutivo y la Constitución (Etapa 3).
- **Nada se mueve solo todavía:** el alineamiento provincial, la cohesión partidaria y las relaciones exteriores no tienen dinámica hasta las Etapas 3, 5 y 8. Lo único que evoluciona es la memoria de los personajes.
- Los **coeficientes del modelo de opinión** están en el código (`OPINION`, en `actores/modelo.ts`); según D-011 pasan a contenido de calibración en la Etapa 11.

**Qué se encontró en el camino**
- La primera calibración de la opinión hacía que toda la oposición viera bien al presidente: la distancia ideológica pesaba demasiado y no había rivalidad partidaria. Se corrigió (D-021) y ahora el rango es creíble: de +57 (su propia facción) a −33 (la izquierda).
- El validador de contenido detectó comas sin comillas en mapas YAML en línea que partían textos en claves falsas. Ya están corregidas.
- **⚠ Pendientes de verificación nuevos:**
  - La superficie de la CABA (203 km²).
  - El estado de la incorporación plena de Bolivia al Mercosur.
  - El umbral de D'Hondt medido sobre el padrón y no sobre los votos válidos (Etapa 5).

---

## Etapa 3 — Tareas

**Criterio de alcance:** la economía, el Congreso y la Justicia todavía no existen, y no hay botones sin lógica (TRB-04). Por eso entraron solo mecánicas con consecuencias reales sobre lo que ya existe (personajes, provincias, partidos, calendario, exterior). Además dejan **hechos y señales** que las Etapas 4 a 7 van a consumir: convocatorias al Congreso, violaciones para la Justicia, decretos para los medios.

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 3.1 | Núcleo | Encuadre jurídico de las acciones y nivel `ilegal` (D-024); efecto `roles`; servicios que leen su propio estado | ✅ |
| 3.2 | Sistema `constitucion` | 9 reglas en el catálogo, 6 controles de legalidad, registro de violaciones, obligaciones con fecha (apertura de sesiones, informe del JGM), estado de sitio, emergencias y legitimidad (D-025) | ✅ |
| 3.3 | Sistema `ejecutivo` | Gabinete (JGM y 8 ministerios), agenda presidencial semanal, registro de decretos numerados, refrendo por ministros con IA (D-027), gobernabilidad (D-026), acefalía (D-028) | ✅ |
| 3.4 | Acciones del presidente | Ofrecer cargo (la persona decide), remover, días no laborables, intervención federal (y su fin), estado de sitio (y su levantamiento), DNU de Ley de Ministerios, invitar a un gobernador, discurso de apertura | ✅ |
| 3.5 | Provincias con autonomía | Gobernadores con IA que reclaman o apoyan según su relación; el alineamiento sigue a la opinión cada mes; intervención federal como estado | ✅ |
| 3.6 | Escenario | Gabinete con 9 personajes, 3 figuras sin cargo para nombrar, emergencia vigente, autoridades del Congreso en la línea sucesoria | ✅ |
| 3.7 | Tests | 28 tests de la etapa (7 agregados tras la revisión de código): cada regla con su caso permitido y su caso prohibido; refrendo, intervención, estado de sitio, obligaciones, acefalía y migraciones. Total del proyecto: 114 | ✅ |
| 3.8 | CLI para jugar | `npm run jugar`: estado, acciones, previa de legalidad, hacer, decisiones, avanzar con narración, gabinete, normas, guardar | ✅ |

### Informe de cierre de la Etapa 3

**Qué se terminó**
- **La Constitución funciona como reglas verificables (INS-10).** Cada acción institucional declara su encuadre y recibe un veredicto con artículos citados: DNU en materia vedada, DNU sin excepcionalidad, intervención federal y estado de sitio según el Congreso sesione o no, expropiación, cupo de días no laborables. Lo ilegal no se bloquea: se registra y baja la legitimidad.
- **Primeras acciones de gobierno reales** (nueve del presidente, una del Jefe de Gabinete y dos de los gobernadores), todas con consecuencias en sistemas existentes.
- **Los actores reaccionan solos.** Los nombrados aceptan o rechazan según sus objetivos. Los gobernadores van a la Casa Rosada o desairan la invitación, y reclaman o apoyan por iniciativa propia. Los ministros se niegan a firmar lo que su honestidad no tolera. El Jefe de Gabinete cumple su informe mensual.
- **Popularidad, legitimidad y gobernabilidad son medidas separadas (SOC-04).** Legitimidad y gobernabilidad ya se calculan; la popularidad llega con la sociedad (Etapa 7).
- Existe una **CLI para jugar** desde la terminal.

**Qué falta, y dónde entra**
- **Facultades que dependen de otros poderes:** las que necesitan al Senado (embajadores, jueces) y el veto, la promulgación y las sesiones extraordinarias llegan con el Congreso (Etapa 5); el indulto, con la Justicia (Etapa 6).
- **La renuncia presidencial** necesita que el Congreso la acepte (CN art. 75 inc. 21): llega en la Etapa 5. El mecanismo de acefalía ya funciona y está probado (D-028).
- **Los DNU con efectos económicos** (impuestos, tarifas, retenciones) llegan con la economía (Etapa 4); los controles que los juzgan ya existen.
- **Los legisladores no pueden ser nombrados ministros** hasta que exista el consentimiento de su Cámara (CN art. 72, Etapa 5).
- **La gobernabilidad todavía no incluye** los recursos fiscales ni la paz social (D-026).

**Qué se encontró en el camino**
- La primera versión de la IA de los gobernadores los hacía actuar en ráfagas sincronizadas y alternar reclamo y apoyo sin motivo. Se corrigió: un plazo común de 45 días entre gestos, reclamo solo si están enojados y apoyo solo si tienen buena relación.
- La simulación mostró una consecuencia no programada a mano: si el jugador no abre las sesiones el 1.º de marzo, el incumplimiento le baja la legitimidad sin que ningún evento lo "decida".
- **Lo que corrigió la revisión de código:**
  - Una decisión vieja cuyos efectos ya no aplican no rompe la simulación: se registra y el día sigue.
  - Las obligaciones se juzgan al día siguiente del vencimiento, así que cumplir el último día cuenta.
  - La ventana del discurso sale de la misma regla que la obligación (fallaba en años bisiestos).
  - No se puede actuar antes del primer día de la partida.
  - En PowerShell hay que usar `npm.cmd` (README).
- **⚠ A verificar:**
  - El alcance de la doctrina "Verrocchi".
  - El requisito de lunes o viernes del art. 7 de la Ley 27.399.
  - La práctica del informe del JGM en los meses de receso.
