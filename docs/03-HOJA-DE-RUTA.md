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
| 4 | **Economía y presupuesto** | Sectores productivos, mercados (cambiario, bonos, riesgo país), BCRA y bancos, precios y salarios, empleo, comercio exterior, fiscal y deuda, presupuesto (formulación, ley, ejecución, prórroga), coparticipación diaria y ATN, estadísticas publicadas con rezago | ✅ (cinco sub-etapas: 4A a 4E; ver plan e informes abajo) |
| 5 | **Congreso y negociaciones** | Ciclo completo de los proyectos (arts. 77–84), comisiones, sesiones y quórum, votación banca por banca, 20 legisladores clave, propuestas y negociación, DNU y Bicameral, veto e insistencia, interpelación y moción de censura, acusación en juicio político; partidos (internas, coaliciones); **elecciones nacionales** (D'Hondt, Senado, presidencial con doble vuelta, recambio el 10/12) | ✅ |
| 6 | **Poder Judicial** | Tribunales y jueces (personajes), Corte, Consejo de la Magistratura, causas (máquina de estados), amparos y cautelares, control de constitucionalidad, desacato, juicio político (Senado), demandas de provincias | ✅ (ver plan e informes abajo) |
| 7 | **Sociedad y opinión pública** | Estratos por provincia y vida cotidiana (vivienda, educación, salud, empleo, seguridad, desigualdad, consumo), grupos de interés con IA, protestas y huelgas, opinión por segmento, encuestas con error, popularidad, legitimidad y gobernabilidad; **medios** como actores (línea editorial, credibilidad, alcance); **elecciones provinciales** | ✅ (ver plan e informes abajo) |
| 8 | **Relaciones exteriores** | Países y organismos con intereses e IA, gobiernos extranjeros que cambian, embajadas y embajadores, visitas, tratados (con aprobación del Congreso), comercio bilateral, sanciones, mercados globales (commodities, tasas), crisis internacionales | ✅ (ver plan e informes abajo) |
| 9 | **Acontecimientos dinámicos** | Motor de eventos con condiciones, cadenas y enfriamientos; generación de **noticias** a partir de los hechos de la simulación; contenido satírico (escándalos, conferencias, discursos, frases) | ✅ (ver plan e informes abajo) |
| 10 | **Interfaz gráfica** | `apps/web` con React: tablero de gobierno profesional, control del tiempo, paneles por sistema, mapa, hemiciclo, diario; el motor corre en un Web Worker | ✅ (ver plan e informes abajo) |
| 11 | **Pruebas, balance y optimización** | Simulaciones masivas con bots, calibración de modelos, rendimiento | 🔨 11A a 11D hechas (ver plan e informes abajo) |
| 12 | **Modos de juego y Steam** | Campaña electoral, gobernador, Congreso, crisis nacional, sandbox, historia alternativa; empaquetado Electron | ✅ 12A a 12E hechas (ver plan e informes abajo) |
| 13 | **La Argentina de 1835 a 2026** | Cronología verificada, fichas ideológicas, escenarios históricos jugables con las instituciones de cada época, gobiernos de facto, historia alternativa, ideología como mecánica, archivo y libro de la partida | 🔨 13A y 13B hechas; los 66 mandatos ya se juegan como historia alternativa (D-103) |
| 14 | **El país vivo** (plan integral coordinado, puntos 1 a 30) | Compromisos y credibilidad, agenda con pedidos de audiencia, crisis de gabinete, críticas fundamentadas y acusaciones, burocracia (leyes que se reglamentan y ejecutan), legado por áreas y sectores, dificultad que cambia comportamientos, doctrinas de los 66 gobiernos, medios por época y escenarios históricos diseñados | ✅ en la rama `claude/pais-vivo` (puntos 1–34; ver informe abajo y `docs/INFORME-CLAUDE-PARA-CHATGPT.md`) |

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

---

## Etapa 4 — Plan

**Criterio de división (TRB-06):** la economía es el sistema más grande del juego, así que la etapa se parte en cinco sub-etapas (eran cuatro: al empezar la 4B, la parte fiscal se partió en dos para que cada sub-etapa entre en una sesión de trabajo), cada una con su informe de cierre. Cada sub-etapa deja la anterior funcionando y probada; ninguna agrega botones sin modelo (TRB-04): las acciones de política económica llegan recién en la 4C, cuando ya existe el modelo que reacciona a ellas.

| Sub-etapa | Qué entra | Depende de |
|---|---|---|
| **4A** | Núcleo macroeconómico diario (sistema `economia`) y estadísticas oficiales publicadas con rezago (sistema `informacion`, D-010) | Etapas 0–3 |
| **4B** | Tesoro nacional (recaudación por tributo, gasto por partida, resultado primario y financiero, financiamiento), coparticipación diaria (Ley 23.548) y cuentas provinciales, ATN con control de legalidad, componente fiscal de la gobernabilidad (D-026) | 4A |
| **4C** | Deuda pública con perfil de vencimientos (pesos, dólares, FMI) y riesgo país conectado; presupuesto: proyecto antes del 15/9, ejecución por partida, prórroga automática (Ley 24.156) | 4B |
| **4D** | Acciones de política económica con encuadre jurídico (retenciones, DNU tributario, emisión para el Tesoro, cepo, tasa y tipo de cambio desde el BCRA, acuerdo con el FMI, expropiación) y los controles nuevos (CN-075-1, L-27612, Carta Orgánica del BCRA) | 4A–4C |
| **4E** | Economía sectorial (ECO-04): sectores productivos, sistema bancario (depósitos, crédito, corrida), comercio exterior por socio conectado con `exterior` | 4A–4D |

### 4A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 4A.1 | Calibración como contenido | `content/economia/calibracion.yaml`: todos los coeficientes del modelo, validados con esquema y marcados ⚠ a calibrar (D-011) | ✅ |
| 4A.2 | Datos iniciales del escenario | `escenarios/asuncion_2027/economia.yaml`: punto de partida verosímil y ficticio (D-012) | ✅ |
| 4A.3 | Modelo diario | `economia/modelo.ts`: términos de intercambio, confianza, brecha y tipo de cambio, inflación y expectativas, dinero, comercio exterior, flujos financieros e inversión extranjera, reservas, demanda (consumo, inversión, gasto), actividad y producto potencial, industria, salarios, desempleo, pobreza e indigencia, riesgo país y PBI | ✅ |
| 4A.4 | Sistema `economia` | Variables registradas, factores (modificadores) para eventos y sub-etapas siguientes, estacionalidad desde el calendario (cosechas, invierno), aguinaldo, lectura de la legitimidad y la gobernabilidad | ✅ |
| 4A.5 | Sistema `informacion` | Indicadores del INDEC (IPC, EMAE, IPI, ICA, salarios, desocupación, PBI, pobreza) medidos por período y publicados en su día hábil; señal y hecho en la memoria; las expectativas usan el IPC **publicado** | ✅ |
| 4A.6 | CLI | `npm run inspeccionar -- economia` (real contra publicado); `npm run jugar` muestra solo lo publicado y los mercados diarios | ✅ |
| 4A.7 | Tests y documentación | 19 tests de la sub-etapa (1 agregado tras la revisión de código): relaciones entre variables (ECO-02), rezago de publicación, determinismo, guardado y carga de partidas anteriores; D-029 y D-030; este informe. Total del proyecto: 133 | ✅ |

**Fuera del alcance de la 4A, a propósito:** el resultado fiscal llega en la 4B y la deuda pública en la 4C; el gasto público es por ahora un índice que solo mueven los modificadores. La política económica (tasa, ritmo de devaluación, cepo) es estado del modelo fijado por el escenario: las acciones que la cambian llegan en la 4D.

### Informe de cierre de la sub-etapa 4A

**Qué se terminó**
- **La economía corre sola, todos los días, y cada variable depende de otras (ECO-01, ECO-02).** Hay inflación y expectativas, tipo de cambio oficial y paralelo con su brecha, tipo de cambio real, tasa real, base monetaria y excedente de pesos, reservas, exportaciones e importaciones, servicios y rentas, flujos de capitales, inversión extranjera, consumo, inversión nacional, actividad (EMAE) con producto potencial, industria, salarios nominales y reales, desempleo, pobreza, indigencia, confianza, riesgo país y PBI en pesos y en dólares.
- **Política y economía están conectadas en los dos sentidos que ya existen:**
  - Una caída de la legitimidad o de la gobernabilidad baja la confianza, abre la brecha, sube el riesgo país y frena la inversión.
  - Más adelante (4B y 4C) la economía va a pesar en la gobernabilidad.
- **El calendario mueve la economía:** la cosecha gruesa trae dólares, el invierno se los lleva en energía, las paritarias recuperan salario real y el aguinaldo empuja el consumo.
- **El jugador ve la economía como la ve un presidente (D-010):** los mercados al día y las estadísticas del INDEC con su rezago real. El IPC de un mes se conoce a mitad del siguiente, la desocupación unos 80 días después del trimestre y la pobreza a fin de marzo y de septiembre. Las expectativas se forman con el dato oficial.
- Todos los coeficientes están en contenido, marcados ⚠ a calibrar (D-011).
- **Para verlo:**
  - `npm run inspeccionar -- economia` muestra lo real contra lo publicado.
  - `npm run jugar -- --semilla demo --comandos "estado; avanzar 60"` narra las publicaciones del INDEC.

**Qué falta, y dónde entra**
- **Deuda pública y resultado fiscal** (ECO-01): llegan en la 4B. Mientras tanto, las reservas tienden a subir porque no se pagan vencimientos, y el gasto público es un índice que solo mueven los modificadores.
- **Presupuesto, coparticipación, ATN y el componente fiscal de la gobernabilidad**: 4B.
- **Ninguna acción cambia todavía la política económica.** Tasa, crawl y cepo vienen del escenario; las acciones con encuadre jurídico llegan en la 4C. Esto incluye la demanda de dólares reprimida que se libera al salir del cepo: hoy el modelo no tiene ese stock, así que salir del cepo con confianza alta no produce fuga.
- **Economía sectorial, bancos y comercio por socio** (ECO-04): 4D.
- **Mercados globales** (términos de intercambio): hoy son un paseo aleatorio que vuelve a su media; los reemplaza la Etapa 8.

**Qué se encontró en el camino**
- La primera calibración tenía un **círculo virtuoso explosivo**: reservas → confianza → menos riesgo país → más inversión extranjera → más reservas. En cuatro años llegaba a 110.000 MUSD y 78 pb. Se agregaron topes como datos de calibración (D-029).
- **El modelo dio una consecuencia no programada que es realista:** duplicar el ritmo de devaluación con la tasa nominal fija mejora la competitividad unos meses, pero en un año la inflación alcanza al crawl, la tasa real se vuelve negativa y la brecha sube. El test que suponía lo contrario estaba mal y se reescribió (ECO-03).
- **Las fechas del INDEC se verificaron** contra sus calendarios de difusión del 2.º semestre de 2026 y el 1.er semestre de 2027. La regla de día hábil reproduce las fechas del IPC; las demás son aproximadas (⚠).
- **Lo que corrigió la revisión de código:**
  - Una partida guardada en la Etapa 3 no cargaba porque su escenario no tenía datos de economía; ahora los toma del contenido actual.
  - Si la carga se hacía a mitad de partida, el primer IPC salía sin variación.
  - Un rezago de cero meses habría publicado datos sin demora.
  - No se rechazaban publicaciones iniciales repetidas.
  - En la CLI faltaba el signo $.

### 4B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 4B.1 | Datos reales verificados | `content/fiscal/coparticipacion.yaml`: distribución primaria y secundaria de la Ley 23.548 (arts. 3 y 4, texto oficial), transferencia diaria (art. 6); CABA y Tierra del Fuego ⚠ a verificar | ✅ |
| 4B.2 | Calibración y escenario | `content/fiscal/calibracion.yaml` (tributos, indexación del gasto, efecto Olivera-Tanzi, gobernabilidad fiscal; ⚠ a calibrar) y `escenarios/asuncion_2027/fiscal.yaml` (ficticio) | ✅ |
| 4B.3 | Tesoro | Sistema `fiscal`: recaudación diaria por tributo atada a la economía, gasto por partida con su indexación, intereses, resultado primario y financiero, financiamiento (emisión o deuda en pesos) | ✅ |
| 4B.4 | Coparticipación y provincias | Masa coparticipable diaria, distribución automática, cuentas provinciales (recursos propios, gasto, resultado), Fondo ATN | ✅ |
| 4B.5 | ATN | Acción del presidente (asigna el Ministerio del Interior) y control L-23548-5: legal ante emergencia o desequilibrio, gris si no lo hay | ✅ |
| 4B.6 | Economía ↔ fiscal | El gasto real mueve la demanda, la emisión el excedente de pesos, los intereses en dólares las reservas, el resultado el riesgo país | ✅ |
| 4B.7 | Gobernabilidad | Componente fiscal y redistribución de pesos (revisión de D-026) | ✅ |
| 4B.8 | Estadísticas, CLI, tests y documentación | Recaudación (ARCA) y resultado fiscal publicados con rezago; `inspeccionar fiscal` y Tesoro en `jugar`; 13 tests de la sub-etapa; D-031 y D-032; este informe. Total del proyecto: 146 | ✅ |

### Informe de cierre de la sub-etapa 4B

**Qué se terminó**
- **El Tesoro existe y vive de la economía:**
  - la recaudación de siete tributos sigue a precios, consumo, actividad, salarios y comercio exterior, y la inflación la licúa (Olivera-Tanzi);
  - el gasto de siete partidas se actualiza con su regla real (las jubilaciones por el IPC **publicado**);
  - hay resultado primario y financiero, y financiamiento con emisión o deuda en pesos.
- **Coparticipación automática y diaria con los porcentajes reales de la Ley 23.548**, verificados en el texto oficial: el reparto cierra exacto y lo prueba un test.
- **Las 24 jurisdicciones tienen cuentas** (coparticipación, recursos propios, gasto y caja), y las que quedan en desequilibrio presionan más a la Nación por medio de la IA de sus gobernadores.
- **ATN como herramienta de negociación**, con un control de legalidad con caso permitido (provincia en desequilibrio: legal) y caso prohibido (sin desequilibrio: gris, que queda como violación).
- **Ida y vuelta con la economía:** el gasto mueve la demanda, la emisión el excedente de pesos, los intereses en dólares las reservas y el resultado fiscal el riesgo país. La **gobernabilidad suma la capacidad fiscal** (revisión de D-026).
- **Estadísticas nuevas:** la recaudación de ARCA (primer día hábil del mes siguiente, verificado con julio de 2026) y el resultado fiscal de Hacienda (⚠ fecha aproximada).
- **Para verlo:**
  - `npm run inspeccionar -- fiscal`
  - `npm run jugar -- --comandos "avanzar 30; hacer fiscal.asignar_atn provincia=chaco monto=200000"`

**Qué falta, y dónde entra**
- **Deuda pública con stock y vencimientos, y el presupuesto** (proyecto antes del 15/9, ejecución, prórroga): 4C. Sin presupuesto, el gasto real queda constante y el superávit primario crece con la economía.
- **Cambiar la política fiscal** (retenciones, aranceles, emitir para el Tesoro): son acciones de la 4D. Hoy la fija el escenario.
- **Finanzas provinciales completas** (deuda provincial, cuasimonedas, regalías por recurso): por ahora son cuentas simples; se profundizan cuando las provincias lo necesiten (Etapas 7 y 8).

**Qué se encontró en el camino**
- **El texto oficial de la ley confirmó los porcentajes y corrigió uno que yo tenía de memoria:** en el art. 4 está Santa Cruz con 1,38 %, que me faltaba. Infoleg no respondió, y el texto salió de la Biblioteca de AFIP.
- La CABA y Tierra del Fuego no están en la ley original; sus coeficientes quedan **⚠ a verificar** (el de la CABA está en litigio).
- El validador volvió a atrapar comas sin comillas en mapas YAML en línea.
- **Lo que corrigió la revisión de código:**
  - Una partida de la 4A cargada a mitad de juego arrancaba con jubilaciones de 2027 y un superávit inventado; ahora el Tesoro se ancla el primer día.
  - La elasticidad de Ganancias inflaba la presión tributaria con el crecimiento de tendencia.
  - Sin sistema fiscal, se habrían publicado recaudaciones en cero.
  - El inspector mostraba presión cero antes del primer día.
- **⚠ A verificar:**
  - los coeficientes de la CABA y de Tierra del Fuego;
  - la fracción coparticipable de cada tributo;
  - la fecha de publicación del resultado fiscal;
  - el uso y los controles actuales de los ATN.

### 4C — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 4C.1 | Datos reales verificados | Ley 24.156 arts. 26, 27, 29, 37 y 60 (texto vigente) como reglas del catálogo | ✅ |
| 4C.2 | Deuda pública | Instrumentos del escenario (bonos en dólares, FMI, organismos, letras en pesos, intra sector público) con tasas y cronograma de pagos; intereses en pesos que se capitalizan; vencimientos en dólares que se pagan con reservas o se refinancian según el riesgo país, dentro de la autorización de la ley de presupuesto (art. 60); default si no alcanzan las reservas | ✅ |
| 4C.3 | Presupuesto | Sistema `presupuesto`: ley vigente con créditos por partida; proyecto antes del 15/9 como obligación (art. 26); prórroga automática el 1/1 si no hay ley (art. 27; el Congreso llega en la Etapa 5) | ✅ |
| 4C.4 | Ejecución | El crédito es el límite del gasto (art. 29): lo que no tiene crédito no se paga y se acumula como deuda flotante; la economía lo siente | ✅ |
| 4C.5 | Modificaciones | Reestructuración del Jefe de Gabinete dentro del total, con tope del 5 % (art. 37, control nuevo); ampliación del total por DNU, juzgada por los controles de la Etapa 3 y con refrendo de todo el Gabinete | ✅ |
| 4C.6 | Conexiones | Riesgo país con deuda/PBI y default; reservas con los pagos y las colocaciones; presupuesto y deuda en la CLI | ✅ |
| 4C.7 | Tests y documentación | 15 tests de la sub-etapa: caso permitido y prohibido para L-24156-26, 29, 37 y 60; deuda (cronograma, capitalización, refinanciación, default); guardado y migraciones; D-033 y D-034; este informe. Total del proyecto: 161 | ✅ |

### Informe de cierre de la sub-etapa 4C

**Qué se terminó**
- **La deuda pública existe y tiene consecuencias:**
  - cinco instrumentos (bonos en dólares, FMI, organismos, letras en pesos, intra sector público) con su cronograma;
  - en pesos, los intereses se capitalizan y las letras siguen a la tasa del BCRA;
  - en dólares, los vencimientos salen de las reservas el día que vencen;
  - los privados refinancian según el riesgo país y dentro de lo que autoriza la ley de presupuesto (art. 60);
  - si no alcanzan las reservas, hay default, con su golpe a la confianza y al riesgo país.
- **El presupuesto funciona como en la ley** (Ley 24.156, verificada):
  - el proyecto antes del 15/9 es una obligación;
  - sin ley, el 1/1 se prorroga el anterior con los créditos de continuidad ajustados;
  - el crédito es el límite del gasto, y lo que no tiene crédito queda impago como deuda flotante;
  - el Jefe de Gabinete reestructura hasta el 5 %;
  - ampliar el total es del Congreso, y por DNU pasa por el refrendo y los controles de la Etapa 3.
- **El escenario arranca con tensión real:** el gobierno saliente envió el presupuesto 2028, el Congreso no lo trató y el 1/1/2028 se prorroga el de 2027. Hacia septiembre de 2028 se agotan subsidios, transferencias, obra pública y otros gastos. El jugador tiene que decidir: ampliar por DNU, reestructurar o dejar que se acumule la deuda flotante.
- **Para verlo:**
  - `npm run inspeccionar -- fiscal` muestra la deuda, el presupuesto y la ejecución;
  - `npm run jugar -- --comandos "avanzar 330; estado"` narra la prórroga, los vencimientos y los créditos agotados.

**Qué falta, y dónde entra**
- **Que el Congreso apruebe el presupuesto o autorice deuda:** Etapa 5. Hasta entonces, todos los años se prorrogan.
- **Acciones de deuda:** colocar, canjear, reestructurar después de un default, acordar con el FMI (con ley, L-27612). Llegan en la 4D, junto con las de política monetaria y cambiaria.
- **Tope del art. 60 para la deuda en pesos, tope del 15 % por finalidad del art. 37 y los ajustes de detalle del art. 27:** no modelados (⚠).

**Qué se encontró en el camino**
- **Sin nadie que gobierne, la deuda en dólares lleva al default hacia 2030:** las reservas caen, el riesgo país sube, se refinancia menos y el círculo se cierra. No es un error: es la herencia del escenario. Con la prórroga, la licuadora del gasto discrecional genera superávit y lo evita, pero a costa de deuda flotante.
  - **⚠ Corrección (cierre de la Etapa 4, D-037):** esa corrida es anterior al suavizado de los indicadores fiscales. Con el modelo final, sin intervención **no hay default** en las semillas probadas: el superávit "por no pagar" hace subir las reservas, y el problema es la deuda flotante.
- **Dos absurdos que la simulación hizo visibles y que se corrigieron con la ley en la mano:**
  - con la prórroga, el Estado dejaba de pagar jubilaciones; ahora el art. 27 manda incluir los créditos de continuidad;
  - pagar de golpe la deuda flotante disparaba el riesgo país, porque el resultado se anualizaba con un solo día; ahora los indicadores fiscales son promedios móviles.
- **La revisión de código encontró cinco problemas y se corrigieron:**
  - deuda vencida con capital que nunca se cancelaba;
  - un proyecto sin sistema fiscal que salía doce veces más grande;
  - el límite del art. 60 en pesos, que no estaba documentado;
  - un test que aceptaba cualquier resultado;
  - una reestructuración que podía bajar el crédito por debajo de lo ya pagado.
- Además, el presupuesto y el Tesoro se acomodan solos al cargar una partida guardada antes de la 4C.

### 4D — Tareas

**Criterio:** cada acción le da al jugador una herramienta real frente a la herencia del escenario (inflación, brecha, reservas que se agotan, presupuesto prorrogado), y cada una pasa por los controles de legalidad. El BCRA es autárquico (Ley 24.144 art. 4): sus autoridades llegan como personajes en una etapa posterior, y hasta entonces las acciones monetarias representan **lo que el Gobierno acuerda con un Directorio alineado** (⚠ supuesto explícito).

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 4D.1 | Datos verificados | Carta Orgánica del BCRA art. 4 (autarquía); Ley 27.833 (sin adelantos transitorios, ⚠ texto oficial no leído); Ley 27.612 art. 2; fallo "Camaronera Patagónica" (2014) | ✅ |
| 4D.2 | Política monetaria y cambiaria | Fijar la tasa, el ritmo de devaluación, devaluar de un salto, poner o levantar el cepo; al levantarlo se libera la demanda de dólares reprimida | ✅ |
| 4D.3 | Política tributaria | Retenciones por decreto (con refrendo; control CN-075-1: gris con delegación de emergencia, inconstitucional sin ella); cambiar un tributo por DNU (inconstitucional por el control de la Etapa 3); las retenciones frenan las exportaciones | ✅ |
| 4D.4 | Financiamiento | Pedir emisión para el Tesoro (control L-27833: ilegal) | ✅ |
| 4D.5 | Deuda | Acuerdo con el FMI (control L-27612: sin ley, ilegal; con ley, cuando exista el Congreso) con desembolso a las reservas; reestructuración de la deuda en default | ✅ |
| 4D.6 | Tests, CLI y documentación | 11 tests de la sub-etapa: caso permitido y prohibido para CN-075-1, L-27833 y L-27612 (y CN-099-3 en materia tributaria); efectos de cada acción; refrendo; migraciones; D-035; este informe. Total del proyecto: 172 | ✅ |

**Fuera del alcance de la 4D, a propósito:** la expropiación (CN-017) llega con los sectores productivos (4E), porque necesita empresas que expropiar.

### Informe de cierre de la sub-etapa 4D

**Qué se terminó**
- **El jugador puede gobernar la economía con nueve herramientas reales:**
  - tasa, ritmo de devaluación, devaluación de un salto y cepo;
  - retenciones, impuestos por DNU y emisión para el Tesoro;
  - acuerdo con el FMI y reestructuración de la deuda en default.
- **Ninguna tiene resultado automático (ECO-03):**
  - levantar el cepo cierra la brecha pero libera la demanda reprimida, y las reservas caen en el primer semestre;
  - devaluar gana competitividad hasta que los precios la alcanzan;
  - las retenciones recaudan pero frenan las exportaciones;
  - la tasa alta estabiliza pero sube el desempleo.
- **Tres controles de legalidad nuevos**, con fuentes verificadas (salvo el texto oficial de la Ley 27.833, ⚠): retenciones (CN-075-1), emisión para el Tesoro (Ley 27.833) y FMI (Ley 27.612). El BCRA es autárquico, y el veredicto lo recuerda.
- **Las instituciones de la Etapa 3 muerden:** con el Gabinete del escenario, el DNU del FMI y el DNU tributario no consiguen las firmas. Las retenciones con emergencia vigente sí; sin emergencia, el ministro de Economía se niega.
- **Una partida de prueba muestra que hay salida:** acuerdo con el FMI, devaluación del 15 %, fin del cepo y tasa del 55 % en enero de 2028 evitan el default que llega en 2030 si nadie hace nada, con más desempleo y menos legitimidad.
  - **⚠ Corrección (D-037):** sin intervención tampoco hay default con el modelo final. Lo que la partida de prueba muestra es que se puede salir del cepo sin quedarse sin reservas, si se acompaña con el FMI y una tasa alta.
- **Para probarlo:**
  - `npm run jugar -- --comandos "previa economia.cepo activo=false; hacer economia.cepo activo=false; avanzar 90"`
  - `hacer fiscal.acuerdo_fmi monto=10000 instrumento=dnu --riesgo`

**Qué falta, y dónde entra**
- **Las autoridades del BCRA como personajes**, que puedan negarse (con acuerdo del Senado, según la Ley 27.833): Etapas 5 y 6.
- **Las vías por ley** (FMI, impuestos, retenciones): llegan con el Congreso (Etapa 5).
- **Expropiación, sectores productivos y bancos:** 4E.
- **La IA no usa estas herramientas** porque no tienen candidatos de IA: las decide el presidente. Cuando el presidente lo maneje la IA (otros modos de juego), hará falta darle criterio.

**Qué se encontró en el camino**
- **Una novedad legal cambió el diseño:** la Ley 27.833, publicada dos días antes de esta sesión en el calendario real, prohibió los adelantos transitorios. "Imprimir para el Tesoro" pasó de ser una herramienta discutible a una ilegal.
- **El modelo mostró algo esperable:** si la devaluación de un salto supera la brecha, el oficial pasa al paralelo; la brecha queda en cero y el paralelo sube.
- **La revisión de código encontró cuatro problemas y se corrigieron:**
  - el acuerdo con el FMI ignoraba el instrumento elegido;
  - la demanda reprimida no tenía techo; ahora tiene un tope de cuatro meses de importaciones normales, sin estacionalidad, que salió de un test que falló por las estaciones;
  - unas retenciones iniciales del 100 % dividían por cero;
  - el supuesto del BCRA alineado no aparecía en el veredicto.

### 4E — Tareas

**Criterio:** un sistema nuevo, `sectores`, desagrega y conecta, sin duplicar el modelo macro. Los índices sectoriales se normalizan para que su promedio ponderado sea el EMAE, así que los sectores explican la actividad pero no la contradicen. Los bancos y el comercio por socio sí devuelven efectos a la economía: el crédito mueve la demanda, los retiros de depósitos en dólares mueven las reservas y las relaciones exteriores mueven las exportaciones.

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 4E.1 | Sectores productivos | Agro, energía y minería, industria, construcción, comercio y servicios, cada uno con sus motores (ciclo, tipo de cambio real, términos de intercambio, tasa, crédito, cepo); empleo por sector; las provincias cobran sus recursos propios según su mezcla sectorial | ✅ |
| 4E.2 | Sistema bancario | Depósitos en pesos y en dólares, crédito al sector privado; el crédito empuja consumo e inversión; con confianza baja, retiro de depósitos en dólares que se lleva reservas; corrida bancaria como hecho | ✅ |
| 4E.3 | Comercio por socio | Exportaciones e importaciones por país; la relación con cada socio (sistema `exterior`) mueve lo que le vendemos | ✅ |
| 4E.4 | Empresas y expropiación | Empresas estratégicas ficticias; expropiar por decreto es inconstitucional (CN-017, control de la Etapa 3) y cuesta confianza y relaciones con el país del accionista; por ley, con el Congreso | ✅ |
| 4E.5 | Tests, CLI, revisión y cierre de la Etapa 4 | 12 tests de la sub-etapa (sectores, bancos y corrida, socios, CN-017 permitido y prohibido, Tesoro regional, migración); `inspeccionar sectores`; D-036 y D-037; informes. Total del proyecto: 184 | ✅ |

### Informe de cierre de la sub-etapa 4E

**Qué se terminó**
- **Seis sectores productivos** que explican la actividad sin contradecirla:
  - el agro y la energía siguen al tipo de cambio real y a los precios internacionales;
  - la construcción, a la tasa y al crédito;
  - la industria y el comercio, al ciclo;
  - el empleo se reparte entre ellos.
- **Las provincias cobran según su economía:** la Patagonia y Cuyo sienten el petróleo y la minería (regalías), el centro el agro.
- **Un sistema bancario** con depósitos en pesos y dólares, crédito y **corrida bancaria**. Un retiro de depósitos en dólares se lleva reservas y el crédito empuja la demanda.
- **Comercio por socio conectado con las relaciones exteriores:** mejorar la relación con Brasil vende más a Brasil.
- **Empresas estratégicas ficticias** y la **expropiación**:
  - por decreto es inconstitucional, y el ministro de Economía no la firma;
  - sin ministro, el Jefe de Gabinete sí, y entonces cae la confianza y se enfría la relación con el país del accionista.
- **Para verlo:**
  - `npm run inspeccionar -- sectores`
  - `npm run jugar -- --comandos "previa sectores.expropiar empresa=petrolera_austral instrumento=decreto"`

**Qué falta, y dónde entra**
- **La indemnización y los juicios** por expropiación: Etapa 6.
- **La gestión de las empresas estatizadas**, el crédito en dólares y los bancos uno por uno: cuando un sistema lo necesite.
- **Que el resto del mundo mueva sus relaciones con la Argentina:** Etapa 8.

**Qué se encontró en el camino**
- **Al cerrar la etapa se detectó un error en dos informes anteriores:** la 4C y la 4D afirmaban que sin intervención había default. Con el modelo final, no lo hay. Se corrigió con una nota explícita y con D-037, sin borrar lo escrito.
- **Dos tests de sectores estaban mal planteados:** creaban la economía ya modificada como punto de partida y, por eso, no medían nada.
- **La revisión de código encontró tres problemas y se corrigieron:**
  - la expropiación ignoraba el instrumento elegido;
  - la falta de indemnización no estaba documentada;
  - un test tenía una rama condicional.

---

### Informe de cierre de la Etapa 4 — Economía y presupuesto

**Qué se terminó (cinco sub-etapas, 70 tests nuevos, 184 en total)**
- **ECO-01 completo:** inflación, PBI, desempleo, pobreza e indigencia, salarios, reservas, deuda pública, resultado fiscal, tipo de cambio, consumo, inversión nacional y extranjera, industria, exportaciones e importaciones.
- **ECO-02 (las variables se relacionan entre sí):** cada variable se mueve por su relación con otras, y los tests lo prueban relación por relación.
- **ECO-03 (ninguna política tiene resultado automático):** cada herramienta tiene costos y efectos secundarios que dependen del contexto (4D).
- **ECO-04 (economía sectorial):** sectores, bancos y comercio por socio (4E).
- **ECO-05 (presupuesto):** proyecto, prórroga, ejecución con límite de crédito y modificaciones, con la Ley 24.156 verificada (4C).
- **Estadísticas con rezago real (D-010):** INDEC, ARCA y Hacienda. Las expectativas y las jubilaciones se mueven con los datos **publicados**.
- **Federalismo fiscal real:** coparticipación diaria con los porcentajes verificados de la Ley 23.548, cuentas provinciales y ATN como herramienta de negociación con su control de legalidad.
- **Ocho reglas nuevas con controles de legalidad** (casos permitido y prohibido): L-23548-5, L-24156-26, -29, -37 y -60, CN-075-1, L-27833 y L-27612. Además, la regla CN-017 de la Etapa 3 tuvo su primera acción real.
- **Política e instituciones conectadas en los dos sentidos:** la legitimidad y la gobernabilidad mueven la confianza, y la capacidad fiscal entra en la gobernabilidad. El refrendo ministerial frena las medidas ilegales.

**Qué falta (no es de la Etapa 4)**
- **El Congreso** (Etapa 5): aprobar el presupuesto, autorizar deuda, leyes tributarias, acuerdos con el FMI y expropiaciones por ley. Hasta entonces, el presupuesto se prorroga cada año.
- **La Justicia** (Etapa 6): amparos contra decretos, juicios por expropiación, demandas de provincias por fondos.
- **La sociedad** (Etapa 7): que la pobreza, los salarios y las cuentas impagas produzcan protestas y paros y muevan la opinión.
- **La calibración de todos los coeficientes** (Etapa 11), hoy ⚠ a calibrar.

**Qué se encontró en el camino (lo más importante)**
- **La simulación mostró dinámicas que nadie programó a mano:**
  - el círculo virtuoso explosivo de reservas y confianza;
  - la competitividad transitoria de devaluar;
  - la licuadora de la prórroga;
  - un Gabinete que no firma lo ilegal.
- **Cuatro normas cambiaron el diseño al verificarlas:**
  - el art. 27 de la Ley 24.156 obligó a garantizar la continuidad de los servicios;
  - el art. 37 fijó el tope del 5 % para reestructurar;
  - la Ley 27.833 volvió ilegal la emisión para el Tesoro;
  - el fallo "Camaronera Patagónica" distinguió las retenciones con delegación de emergencia de las que no la tienen.
- **⚠ A verificar:**
  - los coeficientes de la CABA y de Tierra del Fuego;
  - el texto oficial de la Ley 27.833;
  - la fecha de publicación del resultado fiscal;
  - el tope del 15 % del art. 37 y los ajustes del art. 27;
  - la jurisprudencia posterior sobre retenciones.

---

## Etapa 5 — Plan

**Criterio de división (TRB-06):** el Congreso es el segundo sistema más grande del juego. La etapa se parte en cinco sub-etapas, cada una con su informe de cierre, y cada una deja la anterior funcionando. Ninguna agrega votaciones "de cartón" (TRB-04): desde la 5A cada proyecto tiene un contenido real (una medida que ya existe en el juego) y lo votan bancas que deciden por sus intereses, con la IA existente (D-023) y por el mismo circuito que el jugador (D-007).

| Sub-etapa | Qué entra | Depende de |
|---|---|---|
| **5A** | Ciclo de un proyecto de ley: presentación por el Ejecutivo, giro a comisión y dictamen, Orden del Día, sesión con quórum (CN-064), votación banca por banca, mayorías (simple y absoluta del total, CN-077), cámara de origen y revisora (CN-078, CN-052), rechazo sin repetición en el año (art. 81), sanción y promulgación expresa o tácita (art. 80), sesiones extraordinarias (CN art. 99 inc. 9). Se conectan las leyes que dejó esperando la Etapa 4: FMI, retenciones, impuestos, expropiación y presupuesto (con la autorización de deuda del art. 60) | Etapas 2–4 |
| **5B** | Veto total e insistencia por dos tercios (CN-083, art. 80), tratamiento sobre tablas, DNU y Comisión Bicameral (Ley 26.122), aprobación o suspensión del estado de sitio y revocación de la intervención federal decretados en el receso (CN art. 75 incs. 29 y 31) | 5A |
| **5C** | Legisladores clave y negociación de apoyos (INS-04, LEG-02): proyectos propios de los legisladores, **modificaciones de la revisora y su vuelta a origen (art. 81) y veto parcial (art. 80)** —los dos necesitan proyectos que se puedan enmendar, que llegan con la negociación—, apoyos a cambio de ATN, cargos u obras, ruptura y fusión de bloques, internas y coaliciones (PAR-01), consentimiento de la Cámara para nombrar legisladores (CN-072), acuerdos del Senado, coparticipación como ley-convenio (CN-075-2) | 5A–5B |
| **5D** | Control del Ejecutivo (INS-06): interpelación (CN-071), moción de censura y remoción del Jefe de Gabinete (CN-101), acusación en juicio político (CN-053), renuncia presidencial aceptada por el Congreso como disparador de la acefalía (D-028) y Asamblea Legislativa | 5A–5C |
| **5E** | Elecciones nacionales (ELE-01, ELE-02): legislativas de 2029 y presidencial de 2031 con doble vuelta (CN-094), padrón y umbral del 3 % (E-DHONDT), Senado 2+1 (E-SEN), recambio de bancas y autoridades el 10/12 | 5A–5D |

### 5A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5A.1 | Datos verificados | CN arts. 52, 57, 64, 75 inc. 2, 77 a 84 leídos en el texto oficial (Infoleg); 10 reglas nuevas en el catálogo. Reglamentos de las Cámaras: ⚠ no se pudieron leer; sus datos (mayoría de los votos emitidos, abstenciones, plazo de observaciones, dictamen, voto del presidente de Diputados, días de sesión, miembros de las comisiones) se cargan como **a verificar** (regla REG-CAMARAS) | ✅ |
| 5A.2 | Calibración | `content/congreso/calibracion.yaml`: comisiones, plazos, pesos del voto, orientación ideológica de cada medida (⚠ a calibrar) | ✅ |
| 5A.3 | Ciclo del proyecto | Proyectos en el sistema `congreso` (`legislativo.ts`, `tramite.ts`): comisión, dictamen, Orden del Día, sesiones semanales, quórum, votación banca por banca, mayorías, origen y revisora, rechazo, sanción, promulgación expresa y tácita; sesiones extraordinarias (D-038, D-040) | ✅ |
| 5A.4 | Quién vota y por qué | Posición de cada bloque por ideología, relación con el autor y pertenencia al oficialismo; cada banca con variación según la cohesión del partido; los legisladores clave votan con la acción `congreso.votar` decidida por su IA; los bloques muy en contra niegan el quórum (D-039) | ✅ |
| 5A.5 | Leyes de la Etapa 4 | FMI (L-27612), retenciones (CN-075-1), impuestos (acción nueva `fiscal.ley_tributaria`, CN-052), expropiación (CN-017) y presupuesto con autorización de deuda (CN-075-8, L-24156-60) por el camino real; ya no queda ningún "el Congreso todavía no trata proyectos" | ✅ |
| 5A.6 | Tests, CLI, migraciones, revisión y cierre | 21 tests de la sub-etapa (caso permitido y prohibido de CN-052, CN-064, CN-077, CN-081, CN-099-9; ciclo completo; promulgación expresa y tácita; leyes de la Etapa 4; guardar y seguir = no guardar; migraciones de `congreso` y `presupuesto`) y 3 tests de la Etapa 4 actualizados. Total del proyecto: 205. `inspeccionar congreso` muestra los proyectos y `jugar` narra el trámite | ✅ |

**Fuera del alcance de la 5A, a propósito:** el veto, las modificaciones de la revisora y el tratamiento sobre tablas (5B); los proyectos de los legisladores, la negociación y la coparticipación (5C).

### Informe de cierre de la sub-etapa 5A

**Qué se terminó**
- **El Congreso legisla.** Un proyecto recorre el camino real:
  - presentación y giro a comisión;
  - dictamen y Orden del Día;
  - sesión semanal con quórum y votación banca por banca;
  - revisora y sanción;
  - promulgación expresa, o tácita a los diez días útiles.
  En el receso solo se tratan los proyectos que el presidente incluye en las **extraordinarias**.
- **Las mayorías y las cámaras de origen se respetan (INS-05, LEG-03):** mayoría simple o absoluta del total según la materia; tributos y presupuesto por Diputados; un proyecto desechado no vuelve en el año. Son restricciones con caso permitido y prohibido.
- **Nadie vota por el jugador (INS-04, D-007):** cada bloque decide por ideología, por su opinión del autor y por su campo político. Las bancas varían según la cohesión del partido. Los bloques muy en contra niegan el quórum. Los 20 legisladores clave votan con la misma acción que usaría un jugador.
- **Las leyes de la Etapa 4 tienen su camino:** FMI, retenciones, impuestos, expropiación y presupuesto (con su autorización de deuda). El jugador elige entre el decreto, rápido e irregular, y la ley, lenta, legal y sin costo de legitimidad.
- **Para probarlo:**
  - `npm run jugar -- --comandos "hacer sectores.expropiar empresa=petrolera_austral instrumento=ley; hacer congreso.convocar_extraordinarias hasta=2028-02-28 proyectos[]=PE-1-2027; avanzar 75"`
  - `npm run inspeccionar -- congreso`

**Qué falta, y dónde entra**
- **Veto, insistencia, modificaciones de la revisora, sobre tablas, DNU y Bicameral:** 5B.
- **Negociar apoyos** y proyectos propios de los legisladores: 5C. Hoy un gobierno en minoría no tiene herramientas para destrabar una comisión.
- **El proyecto de presupuesto 2028 heredado** del escenario no está en el Congreso: es anterior a la partida. El primero que se trata es el que envía el jugador.
- **Las bancas no vencen** hasta que lleguen las elecciones (5E).

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas)**
- **El Senado es el cuello de botella.** El acuerdo con el FMI por ley pasa Diputados en las cinco semillas, entre 125 y 140 votos a favor y entre 101 y 114 en contra. En el Senado, tres veces se rechaza por 33 a 34 y dos veces queda trabado en comisión, empatado 8 a 8. Con 19 senadores propios sobre 72, nadie lo programó: sale de la composición del escenario.
- **El presupuesto 2029** enviado en septiembre no se aprueba antes del 1/1 en ninguna de las cinco semillas, así que hay prórroga.
- **La expropiación de la petrolera** se aprueba con los votos del peronismo ficticio y del oficialismo, contra los libertarios. La disciplina del oficialismo pesa más que su ideología.
- **Rendimiento:** ≈ 0,3 ms por día con el Congreso trabajando, contra el objetivo de 5 ms.
- **Datos que no se pudieron verificar:** el sitio de la HCDN no respondió y el texto de los reglamentos no se pudo leer. Todo lo que viene de ellos está marcado ⚠ (REG-CAMARAS).
- **Lo que corrigió la revisión de código:**
  - las bancas se filtraban por fecha de mandato: desde el 10/12/2029, sin las elecciones de la 5E, Diputados habría votado con 127 bancas;
  - un test de que la ley del FMI no es un acto excepcional contaba hechos de un tipo inexistente y no medía nada;
  - la suscripción del sistema fiscal a las leyes promulgadas no había quedado escrita: la detectaron los tests;
  - una edición desde PowerShell había dañado las tildes de `congreso/index.ts`.

### 5B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5B.1 | Datos verificados | CN arts. 75 incs. 29 y 31, 80 y 83 (Infoleg) y Ley 26.122 completa (texto de la Biblioteca AFIP). La reforma de 2025 a la 26.122 no consta como sancionada: ⚠ se carga el texto de 2006 | ✅ |
| 5B.2 | Veto e insistencia | Acción `congreso.vetar` dentro de los diez días útiles; vuelta a la Cámara de origen; insistencia por dos tercios en votación nominal por sí o por no en las dos Cámaras; si difieren, no se repite en el año (CN-083) | ✅ |
| 5B.3 | Sobre tablas | Acción `congreso.pedir_sobre_tablas` para los legisladores de la Cámara; moción por dos tercios (⚠ reglamento) y, si pasa, votación inmediata sin dictamen | ✅ |
| 5B.4 | DNU y Bicameral | Cada DNU eficaz pasa a la Comisión Bicameral Permanente (8 + 8, proporcional; dictamen con mayoría absoluta de sus miembros; diez días hábiles; trabaja en el receso) y después a cada Cámara, que lo aprueba o rechaza por mayoría absoluta de los presentes sin enmiendas. Solo el rechazo de las dos lo deroga, con los derechos adquiridos a salvo | ✅ |
| 5B.5 | Sitio e intervención en el receso | El estado de sitio y la intervención decretados en el receso pasan al Congreso, que puede suspenderlos o revocarlos; la intervención convoca a extraordinarias (CN art. 99 inc. 20) | ✅ |
| 5B.6 | Tests, CLI, migraciones, revisión y cierre | 15 tests de la sub-etapa (`etapa5b.test.ts`): caso permitido y prohibido de CN-083, de la mayoría de dos tercios y de la absoluta de los presentes, de sobre tablas, de L-26122, de CN-006 y de CN-023; guardar y seguir = no guardar; migración de `congreso` desde la 5A. Total del proyecto: 220. `jugar` narra vetos, insistencias y controles; `inspeccionar congreso` los muestra | ✅ |

**Fuera del alcance de la 5B, a propósito:** el veto parcial y las modificaciones de la revisora pasan a la 5C, porque hoy cada proyecto es una sola medida indivisible. Los decretos delegados (CN art. 76) esperan a que exista alguna delegación legislativa en el juego.

### Informe de cierre de la sub-etapa 5B

**Qué se terminó**
- **Veto e insistencia (CN art. 83):** el presidente veta con `congreso.vetar` dentro de los diez días útiles. El proyecto vuelve a la Cámara de origen, que necesita dos tercios para insistir, y después la revisora también. Se vota por sí o por no. Si una Cámara no llega, el proyecto no vuelve en el año; si las dos insisten, no hay segundo veto.
- **Sobre tablas:** un legislador pide tratar sin dictamen un proyecto en comisión; la Cámara vota la moción por dos tercios (⚠ reglamentos) y, si pasa, vota el proyecto en el acto.
- **Control de los DNU (Ley 26.122, texto verificado):**
  - cada DNU con eficacia pasa a la Comisión Bicameral Permanente (8 + 8), que dictamina aun en el receso;
  - después pasa a cada Cámara, que lo aprueba o lo rechaza por mayoría absoluta de los presentes;
  - una aprobación lo ratifica y solo el rechazo de las dos lo deroga, con los derechos adquiridos a salvo.
- **Estado de sitio e intervención del receso (CN art. 75 incs. 29 y 31):** pasan por el mismo control. La intervención convoca sola a extraordinarias (art. 99 inc. 20), y si el Congreso la revoca, la provincia recupera sus autoridades.
- **Todo por el mismo circuito (D-007, D-023):** los bloques votan el rechazo de un decreto por su opinión del firmante, su campo político y la orientación de la medida. Los legisladores clave votan con `congreso.votar`, también sobre los decretos.
- **Para probarlo:**
  - `npm run jugar -- --comandos "avanzar 6; hacer ejecutivo.intervencion_federal provincia=formosa causal=garantizar_forma_republicana interventor=ramiro_aguirre_lanus; avanzar 90"`
  - `npm run inspeccionar -- congreso`

**Qué falta, y dónde entra**
- **Veto parcial y modificaciones de la revisora (art. 81):** pasan a la 5C, porque necesitan proyectos que se puedan enmendar y hoy cada proyecto es una sola medida. Se cambió el plan de la etapa.
- **Un presidente controlado por la IA** no veta todavía: la IA del Ejecutivo llega con la negociación (5C).
- **Costo político de una derogación:** hoy queda registrada como hecho, sin efecto sobre relaciones ni legitimidad; entra con la 5C.
- **Decretos delegados y de promulgación parcial (Ley 26.122):** esperan a que exista una delegación legislativa o el veto parcial.

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas)**
- **La insistencia no alcanza:** vetado el acuerdo con el FMI, Diputados vota la insistencia entre 131 y 141 a favor y entre 111 y 115 en contra. Nunca llega a los dos tercios, y el proyecto queda desechado en las cinco semillas.
- **El DNU de rutina se ratifica:** el que crea un ministerio en el receso recibe dictamen de validez en las cinco semillas. En marzo Diputados lo aprueba con entre 186 y 201 votos contra el rechazo.
- **La intervención federal divide:**
  - la intervención a Formosa del receso nunca se revoca;
  - en tres semillas queda ratificada: dos veces la aprueba Diputados (en una, después de que el Senado la rechazara) y una vez el Senado;
  - en las otras dos sigue pendiente después de tres meses: en una el Senado la rechazó y Diputados no reúne mayoría, y en la otra no la reúne ninguna Cámara.
  El silencio la deja vigente: en Diputados, con unas 20 a 40 abstenciones, ninguna postura junta la mayoría absoluta de los presentes que exige la Ley 26.122.
- **Un proyecto de la oposición** (la suba de Ganancias de la líder del peronismo ficticio, inyectado en la prueba) queda trabado en comisión en cuatro semillas y se rechaza en el recinto en una.
- **Lo que corrigió la revisión de código y la prueba en `jugar`:**
  - cuando una Cámara no reunía mayoría sobre un decreto, lo reintentaba todas las semanas, y después la espera de 30 días también frenaba a la otra Cámara: ahora cada Cámara espera por su cuenta;
  - un pedido de tratamiento sobre tablas quedaba marcado si la comisión dictaminaba antes de la sesión;
  - el test de la insistencia exitosa aceptaba dos resultados y podía no probar la prohibición del segundo veto.

### 5C — Plan

**La 5C se parte en cinco (TRB-06)**, porque es la más grande de la etapa. Al cerrar la 5C1 eran tres; la 5C2 resultó grande y las enmiendas pasaron a una sub-etapa propia:

| Sub-etapa | Qué entra |
|---|---|
| **5C1** | Negociación de apoyos: los gobernadores pesan sobre los legisladores de su provincia y su partido; el presidente pide apoyo para un proyecto a un gobernador (con ATN o sin ellos) o a un legislador clave, que decide con su IA (D-023) y, si acepta, se compromete |
| **5C2** | Proyectos de los legisladores (también los de la IA), un Ejecutivo controlado por la IA que veta, y costo político de los decretos derogados |
| **5C3** | Enmiendas: modificaciones de la revisora y vuelta a origen (art. 81) y veto parcial (art. 80), con medidas que declaren qué parámetro se puede enmendar |
| **5C4** | Coparticipación como ley-convenio (CN-075-2) y consentimiento de la Cámara para nombrar legisladores (CN-072) |
| **5C5** | Partidos: ruptura y fusión de bloques, internas y coaliciones (PAR-01) |

**Los acuerdos del Senado** pasan a la Etapa 6: hoy no hay en el juego ningún cargo que los necesite, y llegan con los jueces (CN-099-4).

### 5C1 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5C1.1 | Línea provincial | En el recinto, cada banca del partido del gobernador de su provincia suma la opinión del gobernador sobre el autor del proyecto (⚠ a calibrar). Los ATN y las reuniones, que ya existen, mueven votos | ✅ |
| 5C1.2 | Pedir apoyo | Acción `ejecutivo.pedir_apoyo` (un turno de agenda): a un gobernador, con ATN opcionales para su provincia (mismo control de L-23548-5), o a un legislador clave. Decide con su IA o el jugador; si acepta, el gobernador compromete a sus legisladores y el legislador anuncia su voto | ✅ |
| 5C1.3 | Tests, CLI, migraciones, revisión y cierre | 7 tests (`etapa5c1.test.ts`): restricciones de `ejecutivo.pedir_apoyo`, control L-23548-5 de los ATN ofrecidos, el gobernador que acepta o rechaza, el legislador de la IA que decide solo, la línea provincial sin compromiso, guardar y seguir, migración de `congreso` desde la 5B. Total del proyecto: 227. `jugar` narra los compromisos e `inspeccionar congreso` los muestra | ✅ |

### Informe de cierre de la sub-etapa 5C1

**Qué se terminó**
- **Los gobernadores pesan en el Congreso (D-043):** los legisladores del partido del gobernador de cada provincia suman la opinión del gobernador sobre el autor del proyecto, en el recinto y, en promedio por bloque, en las comisiones. Los ATN y las reuniones, que ya existían, ahora mueven votos.
- **Negociar es una acción con costo y con respuesta:** `ejecutivo.pedir_apoyo` gasta un turno de agenda y puede ofrecer ATN, que pasan el control de legalidad. El gobernador o el legislador decide con su IA o como jugador. El gobernador que acepta compromete a sus legisladores, también para el quórum, y el legislador anuncia su voto.
- **Además, fuera de la etapa:** el lanzador de la demo, `CHORICHANTA-demo.cmd` (doble clic), a pedido del usuario.
- **Para probarlo:**
  - `npm run jugar -- --comandos "avanzar 82; hacer fiscal.acuerdo_fmi monto=10000 instrumento=ley; hacer ejecutivo.pedir_apoyo proyecto=PE-1-2028 a=gaston_iturrieta atn=12000 --riesgo; avanzar 10"`

**Qué falta, y dónde entra**
- **Proyectos de los legisladores, IA del Ejecutivo que veta y costo político de las derogaciones:** 5C2. **Enmiendas y veto parcial:** 5C3.
- **Bloques, internas, CN-072, acuerdos del Senado y coparticipación:** 5C4.
- **Incumplir un compromiso, y negociar con obras o cargos:** no está modelado (D-043).

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas)**
- **Sin negociar, el FMI por ley no sale en ninguna semilla:** queda trabado en la comisión del Senado en cuatro y se rechaza por 33 a 34 en la otra.
- **Con negociación sale en tres de cinco.** La prueba pide apoyo a 17 gobernadores, con 12.000 MARS de ATN para cada provincia si aceptan:
  - aceptan entre 0 y 3 gobernadores; los que más aceptan son los de Santa Cruz, Córdoba y Neuquén, con mucho interés en fondos para su provincia;
  - de las dos semillas en las que no sale, en una se rechaza por 32 a 33 y en la otra no acepta ningún gobernador.
- **Con 3.000 MARS casi nadie acepta.** El costo de apoyar a un gobierno de otro partido pesa más que una transferencia chica frente a la coparticipación de la provincia (⚠ a calibrar).
- **Lo que corrigió la revisión y la prueba:**
  - el compromiso de un gobernador no alcanzaba a las comisiones, que son donde se traba el Senado;
  - en el quórum, los legisladores comprometidos seguían a su bloque cuando este lo negaba.

### 5C2 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5C2.1 | Proyectos de los legisladores | Un diputado o un senador presenta por ley, en su propia Cámara, las medidas que ya existen: impuestos y retenciones (solo diputados, CN-052) y expropiaciones. Nunca por decreto. El FMI y el presupuesto siguen siendo del Ejecutivo | ✅ |
| 5C2.2 | Iniciativa de la IA | Los legisladores clave de la IA presentan proyectos propios acordes a sus ideas (D-023), como mucho `iniciativa.proyectos_por_anio` por año (⚠ 1, a calibrar) | ✅ |
| 5C2.3 | Presidente de la IA | Si el presidente no es el jugador, su IA evalúa cada ley sancionada y puede vetarla con `congreso.vetar` | ✅ |
| 5C2.4 | Costo de las derogaciones | El decreto que derogan las dos Cámaras es un acto excepcional que baja la legitimidad (⚠ peso 3) | ✅ |
| 5C2.5 | Tests, CLI, revisión y cierre | 8 tests (`etapa5c2.test.ts`): permitido y prohibido de los proyectos de los legisladores, la iniciativa de la IA y su interruptor, el veto de la IA y su contracara, el costo de la derogación, guardar y seguir. Los tests de las etapas 4E a 5C1 prueban el trámite con la iniciativa apagada (`sin-iniciativa.ts`). Total del proyecto: 235 | ✅ |

### Informe de cierre de la sub-etapa 5C2

**Qué se terminó**
- **El Congreso tiene iniciativa propia (D-044):**
  - un legislador, jugador o de la IA, presenta proyectos con las medidas que ya existen, en su propia Cámara y por las mismas acciones que el presidente (D-007);
  - los impuestos solo los inicia Diputados (CN-052);
  - los legisladores de la IA proponen lo que comparten: los peronistas, expropiaciones y subas de impuestos; los liberales y los oficialistas, bajas.
- **Un presidente de la IA veta:** pesa su ideología contra la de la ley, si el autor es de su campo y el conflicto que abre con el Congreso.
- **Derogar un decreto tiene costo:** el rechazo de las dos Cámaras baja la legitimidad del Gobierno.
- **Para probarlo:** jugar como una diputada opositora, `npm run jugar -- --comandos "avanzar 90; hacer fiscal.ley_tributaria tributo=ganancias variacion=15; avanzar 60"`. Antes hay que poner `"jugador": "romina_spadaro"` en los parámetros del escenario: el lanzador juega siempre como presidente.

**Qué falta, y dónde entra**
- **Enmiendas y veto parcial:** 5C3. **Partidos, CN-072, acuerdos del Senado y coparticipación:** 5C4.
- **Un presidente de la IA no envía proyectos propios ni negocia:** sigue siendo el papel del jugador; la agenda de la IA del Ejecutivo queda para cuando se calibre el juego.

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas, dos años con el presidente en manos de la IA)**
- **Los legisladores clave presentan entre 15 y 16 proyectos en dos años y no se promulga ninguno:**
  - entre 6 y 8 se desechan;
  - el resto sigue trabado, casi siempre en comisión;
  - el presidente de la IA vetó expropiaciones de la oposición en dos semillas (en una de ellas, dos veces), y ninguna insistencia llegó a los dos tercios.
  El Congreso fragmentado del escenario no deja pasar proyectos sin negociación.
- **Rendimiento:** entre 0,5 y 0,7 ms por día con veinte legisladores que piensan cada semana.
- **Lo que corrigió la prueba:**
  - un senador libertario proponía expropiar, porque era lo único que podía iniciar y el ruido de su IA a veces lo elegía: ahora nadie propone lo contrario a sus ideas;
  - el test de la IA de los gobernadores dependía del ruido exacto de uno de ellos; ahora verifica el comportamiento.

### 5C3 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5C3.1 | Datos verificados | CN arts. 80, 81, 83 y 100 inc. 13, leídos en Infoleg | ✅ |
| 5C3.2 | Ley ómnibus | Un proyecto es una lista de medidas; `congreso.presentar_omnibus` junta de 2 a 6, cada una con los mismos controles que si fuera sola | ✅ |
| 5C3.3 | Enmiendas | La comisión sin mayoría propone cambios: saca medidas de una ómnibus o modera la medida. Los de la revisora vuelven a origen, que elige el texto (CN-081) | ✅ |
| 5C3.4 | Veto parcial | `ejecutivo.vetar_parcial` promulga el resto, devuelve lo observado para la insistencia y pasa por la Bicameral (CN-080) | ✅ |
| 5C3.5 | Tests, CLI, migración, revisión y cierre | 14 tests (`etapa5c3.test.ts`); migración de `congreso` a la versión 5. Total del proyecto: 249 | ✅ |

### Informe de cierre de la sub-etapa 5C3

**Qué se terminó (D-045)**
- **Leyes ómnibus:** varias medidas en un proyecto que se vota entero y se promulga con un solo número de ley.
- **El Congreso cambia los textos:** las comisiones de las dos Cámaras sacan o moderan medidas cuando el texto no junta mayoría. Si los cambios son de la revisora, la Cámara de origen insiste en su texto o los acepta, pero no puede desechar el proyecto.
- **Veto parcial,** solo en leyes de varias medidas, porque lo que se promulga necesita autonomía normativa.
- **Para probarlo:** `npm run jugar` y después
  - `avanzar 84`
  - `hacer congreso.presentar_omnibus {"partes":[{"accion":"fiscal.acuerdo_fmi","params":{"monto":10000,"instrumento":"ley"}},{"accion":"fiscal.ley_tributaria","params":{"tributo":"ganancias","variacion":-20}}]}`

**Qué falta, y dónde entra**
- **Partidos, CN-072, acuerdos del Senado y coparticipación:** 5C4.
- **El presupuesto no se enmienda:** se aprueba o se rechaza entero.
- **Nadie de la IA presenta ómnibus ni veta en parte.**

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas, sin negociar ni proyectos de otros)**
- **Empaquetar sirve:** el FMI solo sale por ley en 2 de 5 semillas; junto con la expropiación de la petrolera, en 4 de 5. Si además se suma una baja de Ganancias, no sale en ninguna.
- **Las enmiendas destraban algo:** en una de las dos semillas en las que sale el FMI solo, sale por la mitad del monto. En los dos casos en que un proyecto volvió a origen, Diputados insistió en su texto.
- **Veto parcial de la expropiación:** la insistencia junta entre 128 y 145 votos en Diputados y nunca llega a los dos tercios. La promulgación parcial se ratifica en las cinco.
- **Con la iniciativa de los legisladores activa,** en dos años hay entre 22 y 27 proyectos y entre 3 y 8 dictámenes con cambios; se promulga uno en una sola semilla.
- **Rendimiento:** entre 0,8 y 0,9 ms por día.
- **Lo que corrigió la revisión:**
  - (de la 5C2) el proyecto de un legislador, aunque llevara años en comisión, le impedía al presidente presentar una medida igual. Ahora solo se bloquea repetir el propio;
  - (de la 5A) una suba de un impuesto rechazada bloqueaba también su baja;
  - rechazar una ómnibus bloqueaba por el año cada una de sus medidas. El art. 81 prohíbe repetir el proyecto.

### 5C4 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5C4.1 | Datos verificados | CN arts. 72, 75 inc. 2 y 105, leídos en Infoleg | ✅ |
| 5C4.2 | Ley-convenio | `ejecutivo.convocar_acuerdo_federal`, `ejecutivo.enviar_ley_convenio` y `ejecutivo.pedir_adhesion`; el régimen nuevo cambia las transferencias diarias | ✅ |
| 5C4.3 | Consentimiento | `congreso.pedir_consentimiento`; el legislador que asume deja la banca | ✅ |
| 5C4.4 | Tests, CLI, migraciones, revisión y cierre | 12 tests (`etapa5c4.test.ts`); migraciones de `fiscal` (4) y `congreso` (6). Total del proyecto: 261 | ✅ |

### Informe de cierre de la sub-etapa 5C4

**Qué se terminó (D-046)**
- **Cambiar la coparticipación es posible, y difícil:** acuerdo con los gobernadores, Senado primero, mayoría absoluta del total en las dos Cámaras y aprobación de las 23 provincias.
- **El presidente puede llevarse legisladores al Gabinete,** con permiso de su Cámara. Si son de otro partido, su líder se lo cobra.
- **Para probarlo:** `npm run jugar -- --semilla e5 --comandos "avanzar 84; hacer ejecutivo.convocar_acuerdo_federal nacion=38; avanzar 11; hacer ejecutivo.enviar_ley_convenio; avanzar 90"`

**Qué falta, y dónde entra**
- **Partidos (internas, bloques que se rompen o se unen, coaliciones):** 5C5.
- **Acuerdos del Senado:** Etapa 6, con los jueces.

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas)**
- **Si la Nación cede, sale:** con 38 % o 35 % para la Nación firman 22 o 23 provincias, y la ley rige en unos tres meses.
- **Si hay perdedores, se traba:** pasar el 30 % del reparto a la población, aun con la Nación en 35 %, junta entre 12 y 15 firmas. Se vota y se promulga en las cinco semillas, pero entre 4 y 8 provincias chicas no la aprueban en más de un año de pedidos semanales. Es lo que pasa con el régimen real desde 1988.
- **Cuánto cuesta:** bajar la parte de la Nación de 42,34 % a 38 % empeora el resultado primario unos 0,5 puntos del PBI; a 35 %, unos 0,9. A cambio, casi ninguna provincia queda en desequilibrio financiero.
- **El consentimiento se da siempre** en las pruebas, con más de 200 votos en Diputados. Lo difícil es que el legislador acepte el cargo.
- **Rendimiento:** 1 ms por día a lo largo de un mandato.
- **Lo que corrigió la revisión:**
  - una ley promulgada que alguna provincia no aprobaba nunca impedía convocar otro acuerdo;
  - el test de rendimiento se cortaba a los 5 s, menos que el objetivo que comprueba (7,3 s).

### 5C5 — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5C5.1 | Cohesión | Se mueve cada mes según la relación de las facciones con el líder | ✅ |
| 5C5.2 | Internas | `partidos.disputar_conduccion`; cambian el líder, la línea del partido y el peso de las facciones | ✅ |
| 5C5.3 | Bloques | `congreso.romper_bloque` y `congreso.reunificar_bloque`; el bloque disidente vota por su jefe | ✅ |
| 5C5.4 | Coaliciones | `partidos.salir_de_coalicion` y `partidos.invitar_a_coalicion`; el oficialismo deja de ser fijo | ✅ |
| 5C5.5 | Tests, CLI, migraciones, revisión y cierre | 14 tests (`etapa5c5.test.ts`); migraciones de `partidos` (2) y `congreso` (7). Total del proyecto: 275 | ✅ |

### Informe de cierre de la sub-etapa 5C5 y de la 5C

**Qué se terminó (D-047)**
- **Los partidos tienen vida propia:** internas, facciones que rompen el bloque y vuelven, socios que se van de la coalición. Todo lo puede hacer un jugador o la IA, con las mismas acciones.
- **Le pasa también al presidente:** le pueden disputar el partido, romper el bloque oficialista o irse la CRE. También puede sumar otro partido al Gobierno.
- **Con esto se cierra la 5C:** negociación de apoyos, proyectos de los legisladores, enmiendas y veto parcial, coparticipación y partidos.
- **Para probarlo:** `npm run jugar -- --semilla d4 --comandos "avanzar 250"` muestra dos internas que cambian la conducción.

**Qué falta, y dónde entra**
- **Control del Ejecutivo** (interpelación, moción de censura, juicio político): 5D. **Elecciones y PASO:** 5E.
- **Cambiar de partido y partidos nuevos:** no están modelados (D-047).

**Qué se encontró en el camino (verificado con el modelo final)**
- **Ocho mandatos de casi cuatro años:** la conducción libertaria cambia en siete; la peronista, en cuatro. En uno, la facción que perdió la interna peronista rompió el bloque a los tres días y volvió casi dos años después. Al presidente nadie lo desafió y la CRE no se fue: arrancan con buena relación.
- **Quién conduce el peronismo cambia el recorrido de las leyes, no tanto el resultado** (FMI por ley, cinco semillas). Con Malvido se traba en la comisión del Senado en tres; con Ledesma llega siempre al recinto. En los dos casos se aprueba en una sola.
- **Que se vaya la CRE pesa poco en votos** (3 diputados): la gobernabilidad legislativa baja alrededor de medio punto.
- **Rendimiento:** entre 0,8 y 1 ms por día.
- **Lo que corrigió la prueba:** los libertarios convocaban su interna al día siguiente de la asunción en todas las partidas, porque el escenario no decía cuándo había sido la última.

### 5D — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5D.1 | Datos verificados | CN arts. 53, 59, 60, 71, 75 inc. 21, 88 y 101; Ley 20.972 actualizada por la Ley 25.716 | ✅ |
| 5D.2 | Interpelación y censura | `congreso.interpelacion` y `congreso.censura` | ✅ |
| 5D.3 | Juicio político | `congreso.juicio_politico`: comisión, acusación, fallo y destitución | ✅ |
| 5D.4 | Renuncia y Asamblea Legislativa | `congreso.renunciar` y `congreso.votar_en_asamblea`; la Asamblea designa presidente | ✅ |
| 5D.5 | Tests, CLI, migración, revisión y cierre | 15 tests (`etapa5d.test.ts`); migración de `congreso` (8). Total del proyecto: 290 | ✅ |

### Informe de cierre de la sub-etapa 5D

**Qué se terminó (D-048)**
- **El Congreso puede llamar, censurar y destituir.** Gobernar fuera de la ley ahora tiene consecuencias políticas: cada acto irregular queda como motivo.
- **Un presidente puede caer** por juicio político o por renuncia aceptada. Si también falta el vice, la Asamblea Legislativa elige a otro, como en 2001.
- **Para probarlo:** `npm run jugar -- --comandos "avanzar 90; hacer congreso.renunciar; avanzar 4"`

**Qué falta, y dónde entra**
- **La Corte:** juicio político a sus jueces y su presidente en la línea sucesoria, Etapa 6.
- **Si el jugador es el presidente y lo destituyen,** la partida sigue, pero se queda sin cargo. Qué pasa con el jugador se define con la interfaz (Etapa 10).

**Qué se encontró en el camino (verificado con el modelo final, cinco semillas, dos años)**
- **Gobierno dentro de la ley:** la oposición pide interpelaciones y casi ninguna junta votos. No hay censuras ni juicios políticos.
- **Gobierno con actos inconstitucionales repetidos** (impuestos por DNU, expropiación por decreto, estado de sitio en sesiones): se aprueban casi todas las interpelaciones y en cuatro de cinco semillas el Congreso remueve al Jefe de Gabinete. El juicio político al presidente se intenta en las cinco, llega al recinto en tres y nunca a los dos tercios.
- **Renuncias:** se aceptan por amplia mayoría, con unos 80 votos en contra de los propios.
- **La Asamblea elige en las cinco semillas a Alberto Cáceres Romero,** gobernador del partido del presidente saliente, siempre en segunda vuelta.
- **Rendimiento:** 1 ms por día.
- **Lo que corrigió la revisión:**
  - en las interpelaciones, que van por mayoría simple, las abstenciones contaban como votos en contra;
  - la IA armaba el título completo de cada proyecto posible solo para compararlo: era lo más lento del juego.

### 5E — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 5E.1 | Datos verificados | CN arts. 50, 54 a 56 y 89 a 98; Código Electoral (Ley 19.945) arts. 53, 60, 151, 157, 160 y 161. Se resuelven dos "a verificar" de las Etapas 0 y 2: la fecha y el umbral | ✅ |
| 5E.2 | Modelo de voto | Sistema `elecciones`: voto por distrito y desempeño del Gobierno (`content/elecciones/calibracion.yaml`, ⚠ a calibrar) | ✅ |
| 5E.3 | Legislativas y presidencial | Votación de 24 distritos, `elecciones.postularse`, fórmulas y doble vuelta | ✅ |
| 5E.4 | Recambio | Bancas, autoridades de las Cámaras, presidente, vice y Gabinete el 10/12 | ✅ |
| 5E.5 | Tests, CLI, migraciones, revisión y cierre | 16 tests (`etapa5e.test.ts`); migración de `constitucion` (2); las partidas viejas incorporan el sistema nuevo al cargar. Total del proyecto: 306 | ✅ |

### Informe de cierre de la sub-etapa 5E

**Qué se terminó (D-049)**
- **Se vota:** legislativas en 2029, presidencial con doble vuelta en 2031, y el ciclo sigue. El resultado sale de cada provincia y de cómo le fue al Gobierno.
- **El poder cambia de manos:** el 10 de diciembre asumen legisladores, presidente, vice y Gabinete nuevos, y el oficialismo pasa a ser otro.
- **El presidente puede ser reelecto una vez** (CN art. 90), si se postula antes del cierre de listas.
- **Para probarlo:** `npm run jugar -- --semilla b2 --comandos "avanzar 1400; hacer elecciones.postularse; avanzar 70"`

**Qué falta, y dónde entra**
- **Elecciones provinciales, encuestas, campañas y opinión por sector social:** Etapa 7.

**Qué se encontró en el camino (verificado con el modelo final, ocho semillas)**
- **Un Gobierno que no hace nada se desgasta:** su frente saca entre el 23 % y el 31 % en 2029.
- **Reelección de un presidente de la IA:** gana en cuatro de ocho, siempre en balotaje y con entre el 51 % y el 56 %. En la semilla d4 pierde con 49,7 %.
- **Si el país está claramente mejor que al asumir,** el presidente es reelecto en las ocho.
- **Hay balotaje** en cinco o seis de cada ocho elecciones.
- **Rendimiento:** 1 ms por día.
- **Lo que corrigió la prueba:** la vice, de un partido con el 2 % de los votos, le ganaba al presidente la interna de la coalición. Ahora el peso interno depende de los votos que aporta cada partido.

### Informe de cierre de la Etapa 5 — Congreso y negociaciones

**Qué se terminó.** El Congreso dejó de ser un número y es el centro del juego:
- **5A y 5B:** las leyes recorren el camino real, con quórum, mayorías, veto, insistencia y control de los DNU.
- **5C:** se negocia con gobernadores y legisladores; el Congreso tiene iniciativa, cambia los proyectos y se cambia la coparticipación; los partidos tienen internas, rupturas y alianzas.
- **5D:** el Congreso interpela, censura, destituye y elige presidente.
- **5E:** se vota y cambia el Gobierno.

**En números:** 306 tests (eran 184 al empezar la etapa), 12 decisiones (D-038 a D-049) y 20 reglas constitucionales y legales nuevas en el catálogo, cada una con su fuente.

**Qué falta, y dónde entra**
- **Justicia:** la Corte, los jueces, los acuerdos del Senado y la revisión de los actos inconstitucionales, Etapa 6.
- **Sociedad, medios, encuestas y elecciones provinciales:** Etapa 7.
- **Calibración:** casi todos los pesos políticos son ⚠ a calibrar, Etapa 11.

**Datos sin verificar que quedan de la etapa**
- Los reglamentos de las Cámaras (REG-CAMARAS): abstenciones, plazos, comisiones, mayorías de las interpelaciones y del consentimiento.
- Si se sancionó la reforma de 2025 a la Ley 26.122.
- Electores, participación y votos válidos del modelo electoral.

## Etapa 6 — Plan

| Sub-etapa | Qué entra | Depende de |
|---|---|---|
| **6A** | Causas contra los decretos: demanda, cautelar, sentencias, Corte Suprema con sus cinco jueces, acatar o desacatar, y deshacer la medida (INS-07 a INS-09) | Etapa 5 |
| **6B** | Los jueces: Consejo de la Magistratura y ternas (CN-114), acuerdos del Senado (CN-099-4), límite de 75 años, nombramientos en comisión (CN-099-19), número de miembros de la Corte por ley (L-26183) y juicio político a sus jueces (CN-053) | 6A |
| **6C** | Causas penales contra funcionarios (corrupción, desobediencia), fueros y desafuero (CN-070), indulto (CN-099-5), indemnización por expropiaciones (CN-017) y demandas de las provincias por plata | 6A–6B |

### 6A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 6A.1 | Datos verificados | CN arts. 43, 99 inc. 4, 108 a 117; Leyes 16.986, 26.183 y 26.854 | ✅ |
| 6A.2 | La Corte | Cinco jueces ficticios, con arquetipo propio; `justicia.votar` | ✅ |
| 6A.3 | Causas | Sistema `justicia`: demanda, cautelar, tres instancias, `justicia.demandar` para los gobernadores (`content/justicia/calibracion.yaml`) | ✅ |
| 6A.4 | Cumplimiento | Acatar o desacatar, con consecuencias; cada decreto se deshace o vuelve a regir | ✅ |
| 6A.5 | Tests, CLI, migraciones, revisión y cierre | 17 tests (`etapa6a.test.ts`); migración de `ejecutivo` (3). Total del proyecto: 323 | ✅ |

### Informe de cierre de la sub-etapa 6A

**Qué se terminó (D-050)**
- **Gobernar por decreto tiene un límite real:** un decreto irregular va a juicio, un juez lo puede suspender en semanas y la Corte lo puede anular. La medida se deshace: vuelven la alícuota, el impuesto o la empresa.
- **El presidente elige:** cumple el fallo, o lo desobedece y paga con legitimidad, con la economía y con un motivo más para el juicio político.
- **Para probarlo:** `npm run jugar -- --semilla e5 --comandos "avanzar 86; hacer fiscal.fijar_retenciones alicuota=15 --riesgo; avanzar 400; avanzar 100"`

**Qué falta, y dónde entra**
- **Nombrar jueces, ampliar la Corte y juzgar a sus miembros:** 6B. **Causas penales, fueros, indulto e indemnizaciones:** 6C.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas)**
- **El primer control es el Gabinete:** los ministros iniciales casi nunca firman un decreto claramente inconstitucional, y sin firma no hay qué demandar. Con un Gabinete que firma todo, la Justicia es el freno.
- **Decretos dudosos** (retenciones por decreto en emergencia): ocho de diez van a juicio y ninguno se suspende. Tres terminan anulados y cinco quedan firmes. La Corte se divide 3 a 2.
- **Decretos inconstitucionales** (un impuesto por DNU, una expropiación): se suspenden entre 19 y 35 días después y terminan anulados en las diez semillas.
- **Impuesto por DNU:** hasta doce provincias se suman a la demanda de la primera.
- **Rendimiento:** 1 ms por día.
- **Lo que corrigió la prueba:**
  - cada provincia abría su propio juicio contra el mismo decreto, y demandaba hasta por el acuerdo con el FMI;
  - derogar un DNU dejaba en pie lo que había creado.
- **Lo que corrigió la revisión de código (hecha después del primer commit):**
  - si el presidente cumplía la cautelar y desobedecía el fallo final, el decreto quedaba suspendido para siempre;
  - al caer dos decretos seguidos sobre la misma alícuota, volvía el valor de uno ya anulado;
  - una ampliación del Presupuesto por DNU no se deshacía.

### 6B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 6B.1 | Datos verificados | CN arts. 53, 99 incs. 4 y 19, 110 a 115; Leyes 24.937 y 26.183; Decretos 222/2003 y 467/2026 | ✅ |
| 6B.2 | La Corte | Cinco juristas para proponer; `justicia.proponer_juez`, `justicia.retirar_pliego`, `justicia.designar_en_comision`, `justicia.ley_corte`; límite de 75 años; juicio político a jueces | ✅ |
| 6B.3 | Juzgados federales | Ternas del Consejo, acuerdo del Senado, vacantes que demoran las causas | ✅ |
| 6B.4 | Tests, CLI, migraciones, revisión y cierre | 19 tests (`etapa6b.test.ts`), comando `corte`; migración de `justicia` (2). Total del proyecto: 342 | ✅ |

### Informe de cierre de la sub-etapa 6B

**Qué se terminó (D-051)**
- **La Corte cambia con el tiempo:** Fulgencio Arrieta cumple 75 años en julio de 2028 y Elvira Montiel Ruda, que la preside, en julio de 2031. El presidente decide si pide que sigan o propone a otro.
- **Hay atajos, y se pagan:** designar en comisión o ampliar la Corte por ley.
- **Los juzgados federales importan:** vacíos, demoran las causas; con jueces cercanos, favorecen a quien los nombró.
- **Para probarlo:** `npm run jugar -- --semilla a1 --comandos "corte; avanzar 100; hacer justicia.proponer_juez personaje=fulgencio_arrieta; avanzar 40; corte"`

**Qué falta, y dónde entra**
- **Causas penales, fueros, indulto e indemnizaciones:** 6C.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas de cuatro años)**
- **Con un presidente que maneja la IA:** el Senado votó 27 pliegos para la Corte, aprobó 20 y rechazó 7. A Arrieta lo renueva siempre. A Montiel Ruda, en cinco de diez partidas; en las otras cinco entra un jurista nuevo.
- **Un pliego rechazado suele quedar cerca:** entre 34 y 40 votos a favor, cuando hacían falta entre 40 y 43.
- **Rendimiento:** entre 5 % y 20 % más lento que la 6A, medidas las dos en la misma máquina (unos 1,7 a 2 ms por día).
- **Juzgados federales:** el Senado aprobó 101 de 119 grupos. Las vacantes bajan del 30 % a entre el 12 % y el 22 % en cuatro años.
- **Si el jugador no hace nada**, la Corte llega a 2031 con tres jueces y necesita los tres votos iguales para fallar.
- **Lo que corrigió la revisión de código:**
  - un fallo contra el decreto en comisión sacaba a un juez que ya tenía el acuerdo del Senado;
  - vencida la comisión, se podía volver a designar a la misma persona en cada receso;
  - un pliego sin quórum bloqueaba el cargo para siempre, también para el presidente siguiente.

### 6C — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 6C.1 | Datos verificados | CN arts. 17, 36, 68 a 70 y 99 inc. 5; Leyes 21.499 y 25.320; Código Penal arts. 239, 248, 256 y 261 | ✅ |
| 6C.2 | Causas penales | `justicia.cobrar_retorno`; investigación, juicio, Casación y Corte; inhabilitación | ✅ |
| 6C.3 | Fueros e indulto | Desafuero por dos tercios, ministros condenados, `justicia.indultar` | ✅ |
| 6C.4 | Lo que debe el Estado | Indemnización por expropiar; `justicia.reclamar_fondos` para los gobernadores | ✅ |
| 6C.5 | Tests, CLI, migraciones, revisión y cierre | 23 tests (`etapa6c.test.ts`), comando `causas`; migración de `justicia` (3). Total del proyecto: 365 | ✅ |

### Informe de cierre de la sub-etapa 6C y de la Etapa 6

**Qué se terminó (D-052 y D-053)**
- **La corrupción tiene consecuencias lentas:** el retorno se cobra hoy y la causa aparece años después, muchas veces cuando el poder ya se fue.
- **Los fueros protegen del cumplimiento, no del juicio:** un condenado puede seguir en su banca si su Cámara no lo entrega.
- **Expropiar y no pagar dejó de ser gratis:** las dos cosas terminan en un juicio, y el juicio en deuda.
- **La Etapa 6 queda cerrada:** causas contra los decretos (6A), jueces (6B) y causas penales y por plata (6C).
- **Para probarlo:** `npm run jugar -- --semilla a1 --comandos "avanzar 90; hacer justicia.cobrar_retorno tamano=grande --riesgo; avanzar 300; avanzar 300; avanzar 300; avanzar 300; avanzar 300; causas"`

**Qué falta, y dónde entra**
- **El costo en la opinión pública** de un escándalo: Etapa 7. **Usar la plata de un retorno en campañas:** sin etapa asignada.
- **⚠ Elecciones de gobernador:** llegan en la Etapa 7. Un gobernador condenado solo se va si lo saca su provincia, y el cargo queda vacío.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas, con la IA como presidente)**
- **Corrupción:** entre 6 y 17 retornos por partida en cuatro años, de dos a siete funcionarios. Salen a la luz pocos: 12 causas en total en las diez partidas.
- **Las condenas tardan:** ninguna queda firme en el primer mandato. En ocho años hay 50 causas, 9 sobreseimientos, 11 absoluciones, 6 condenas firmes y 2 indultos.
- **Transferencias:** las provincias demandan casi todos los años, porque las partidas se quedan sin crédito. En cuatro años la Corte falló 28 veces a favor de ellas y 2 en contra.
- **Expropiaciones (ocho años):** 16; 12 terminaron en acuerdo y 3 en sentencia.
- **No apareció ningún desafuero** en esas partidas: los que cobran son ministros y gobernadores. Está probado en los tests.
- **Rendimiento:** unos 2 ms por día.
- **Lo que corrigió la revisión de código:**
  - un condenado con cargo podía ser reelecto;
  - si el Estado acordaba el precio y después la Corte anulaba el decreto, los dueños se quedaban con los bonos y con la empresa;
  - los corruptos cobraban siempre, cada seis meses, y cada hecho abría una causa aparte;
  - un gobernador condenado seguía en el cargo para siempre.

## Etapa 7 — Plan

| Sub-etapa | Qué entra | Depende de |
|---|---|---|
| **7A** | Vida cotidiana por estrato y provincia, opinión por segmento, popularidad y encuestas con error (SOC-04, SOC-05) | Etapa 6 |
| **7B** | Grupos de interés con IA (sindicatos, empresarios, movimientos sociales, jubilados, estudiantes…), demandas, paros y protestas, y la paz social en la gobernabilidad (SOC-01 a SOC-03) | 7A |
| **7C** | Medios: línea editorial, credibilidad y alcance; qué noticia da cada uno y cómo mueve la opinión (MED-01, MED-02) | 7A–7B |
| **7D** | Elecciones provinciales, con el calendario de cada provincia, y recambio de gobernadores (ELE-01) | 7A |

### 7A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 7A.1 | Dato verificado | Veda de encuestas: Ley 26.215 art. 44 quáter (texto de la Ley 26.571) | ✅ |
| 7A.2 | Vida cotidiana | Sistema `sociedad`: ingreso por estrato, servicios por provincia, desigualdad; movilidad entre estratos en `poblacion` | ✅ |
| 7A.3 | Opinión | Aprobación en 120 segmentos, con referencia, luna de miel, desgaste y memoria | ✅ |
| 7A.4 | Encuestas | Sistema `encuestas`: tres encuestadoras, `encuestas.encargar`, veda | ✅ |
| 7A.5 | Consecuencias | Voto por distrito y votos en el Congreso según la popularidad | ✅ |
| 7A.6 | Tests, CLI, migraciones, revisión y cierre | 17 tests (`etapa7a.test.ts`), comando `encuestas`; migraciones de `poblacion` (2) y `elecciones` (2). Total del proyecto: 382 | ✅ |

### Informe de cierre de la sub-etapa 7A

**Qué se terminó (D-054 y D-055)**
- **El Gobierno tiene popularidad, y sale de cómo vive la gente,** no de un botón. Cada estrato y cada provincia la sienten distinto.
- **El jugador nunca ve el número real:** ve encuestas que se equivocan.
- **Para probarlo:** `npm run jugar -- --semilla a1 --comandos "avanzar 60; hacer encuestas.encargar; avanzar 40; avanzar 40; encuestas"`

**Qué falta, y dónde entra**
- **Que el malestar salga a la calle:** 7B. **Que alguien lo cuente, y a su manera:** 7C. **Que las provincias voten:** 7D.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas, con la IA como presidente)**
- **Un mandato sin grandes decisiones se gasta:** 63 % de aprobación al mes de asumir, 52 % al año, 44 % en la legislativa de 2029 y 29 % al final, con mucha diferencia entre partidas (de 6 % a 38 %).
- **Reelección del espacio:** el frente oficialista gana en cinco de diez, siempre en balotaje y con 35 % de aprobación o más.
- **Financiar todo el déficit con emisión** desde fines de 2028 deja la aprobación en 7 % al final, y el oficialismo pierde las diez.
- **Al final del mandato, los sectores acomodados aprueban 15 puntos más** que los pobres.
- **Las encuestas aciertan:** el promedio suele quedar a uno o dos puntos del valor real.
- **Rendimiento:** prácticamente igual que la Etapa 6, medidas las dos en la misma máquina.
- **Lo que corrigió la revisión:**
  - un presidente nuevo arrancaba con la impopularidad del anterior;
  - al cargar una partida vieja empezaba otra luna de miel;
  - el sistema nuevo hacía el motor un 50 % más lento; ahora calcula una sola vez por semana lo que comparten todos los segmentos.

### 7B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 7B.1 | Datos verificados | CN arts. 14, 14 bis y 23; Leyes 14.786, 25.877 (art. 24) y 27.802 | ✅ |
| 7B.2 | Grupos y malestar | Sistema `conflictos`: siete grupos con sus dirigentes (`content/conflictos/grupos.yaml`) | ✅ |
| 7B.3 | Medidas de fuerza | `conflictos.convocar`, con aviso, adhesión, guardia mínima y escalada; producción y exportaciones que se frenan | ✅ |
| 7B.4 | Respuestas | `conflictos.negociar`, `conflictos.dictar_conciliacion` y `conflictos.desalojar` | ✅ |
| 7B.5 | Paz social | Componente de la gobernabilidad | ✅ |
| 7B.6 | Tests, CLI, migraciones, revisión y cierre | 20 tests (`etapa7b.test.ts`), comando `grupos`; migración de `ejecutivo` (4). Total del proyecto: 402 | ✅ |

### Informe de cierre de la sub-etapa 7B

**Qué se terminó (D-056 y D-057)**
- **El malestar sale a la calle:** cada grupo protesta por lo suyo y con lo que tiene a mano.
- **Todas las respuestas cuestan algo:** negociar, plata; conciliar, solo da tiempo; desalojar, riesgo; esperar, actividad y opinión.
- **Para probarlo:** `npm run jugar -- --semilla i9`, avanzar hasta 2031 y usar `grupos`.

**Qué falta, y dónde entra**
- **Que los medios lo cuenten, cada uno a su manera:** 7C. **Que las provincias voten:** 7D.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas de cuatro años)**
- **El paro general es cosa de Gobiernos impopulares:** en tres de diez partidas hay paros generales, entre tres y siete, siempre desde el segundo año y medio y con la aprobación en baja. En las otras siete no hay ninguno.
- **Con un presidente que maneja la IA:** por partida, 25 marchas, 1,4 paros generales, 0,4 paros estatales, un corte y 1,8 acuerdos, casi todos con los estatales.
- **Si nadie negocia:** 34 marchas, 2,6 paros generales, 4,1 paros estatales y 2,1 cortes.
- **Las universidades son las que más marchan:** las transferencias se quedan sin crédito casi todos los años.
- **Rendimiento:** alrededor de un 13 % más lento que la 7A, medidas las dos en la misma máquina (unos 3,7 ms por día, con la máquina cargada).
- **Lo que corrigió la revisión:**
  - los paros de un día no le hacían nada a la economía, que ya había corrido cuando empezaban;
  - un gremio que paraba fuera de la ley le bajaba la legitimidad al Gobierno;
  - aumentar una partida sin crédito solo adelantaba el día en que se dejaba de pagar;
  - los dirigentes repetían siempre la medida más suave.

### 7C — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 7C.1 | Datos verificados | Ley 26.522 art. 75; fallos "Editorial Río Negro" y "Editorial Perfil" | ✅ |
| 7C.2 | Medios y noticias | Sistema `medios`: seis medios, 29 clases de noticia con titulares según el enfoque (`content/medios/medios.yaml`) | ✅ |
| 7C.3 | Efecto en la opinión | Clima por estrato, que suma o resta y amplifica lo que pasa | ✅ |
| 7C.4 | Herramientas | `medios.distribuir_pauta`, `medios.cadena_nacional`, `medios.conferencia_de_prensa` | ✅ |
| 7C.5 | Periodistas | Tres personajes y `medios.investigar` | ✅ |
| 7C.6 | Tests, CLI, revisión y cierre | 17 tests (`etapa7c.test.ts`), comandos `medios` y `noticias`. Total del proyecto: 419 | ✅ |

### Informe de cierre de la sub-etapa 7C

**Qué se terminó (D-058 y D-059)**
- **La misma noticia, seis versiones:** y la que escucha cada estrato cambia lo que piensa.
- **Callar a la prensa tiene un costo:** va a juicio y casi no rinde.
- **Para probarlo:** `npm run jugar -- --semilla a1`, avanzar y usar `medios` y `noticias`.

**Qué falta, y dónde entra**
- **Que las provincias voten:** 7D, que cierra la Etapa 7.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas de cuatro años)**
- **Repartir la pauta solo entre los afines no sirve:** con el triple de plata desde el segundo año, la aprobación final es de 24 %, contra 25 % si se reparte según el alcance y 23 % si se suspende. En nueve de diez partidas la Justicia anula el decreto.
- **Los medios acompañan la caída:** con un presidente impopular, casi todos se vuelven críticos, aunque compartan sus ideas.
- **Periodismo:** 24 investigaciones por partida, de las que una o dos destapan algo. Son más cuando el Gabinete es más corrupto.
- **Rendimiento:** muy cerca de la 7B. La IA de los legisladores volvía a calcular para cada uno lo que todos esperan de una moción; ahora se calcula una vez por día.
- **Lo que corrigió la prueba:** con la primera calibración casi todos los medios eran oficialistas; ahora hay de los dos lados.

### 7D — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 7D.1 | Datos por provincia | Año, mandatos, balotaje y fecha habitual (`content/elecciones/provinciales.yaml`), según la prensa; ⚠ a verificar en cada constitución | ✅ |
| 7D.2 | Elecciones | Sistema `provinciales`: convocatoria, candidatos, voto, balotaje y asunción | ✅ |
| 7D.3 | Acciones | `provinciales.convocar`, `provinciales.postularse` y `provinciales.respaldar` | ✅ |
| 7D.4 | Sucesión | El vice completa el mandato; personajes nuevos | ✅ |
| 7D.5 | Tests, CLI, revisión y cierre | 18 tests (`etapa7d.test.ts`), comando `gobernadores`. Total del proyecto: 437 | ✅ |

### Informe de cierre de la sub-etapa 7D y de la Etapa 7

**Qué se terminó (D-060 y D-061)**
- **El mapa cambia:** los gobernadores se renuevan, y con ellos cambian los aliados y los rivales del presidente.
- **La Etapa 7 queda cerrada:** vida cotidiana, opinión y encuestas (7A), conflictos (7B), medios (7C) y elecciones provinciales (7D).
- **Para probarlo:** `npm run jugar -- --semilla a1`, avanzar hasta 2029 o 2031 y usar `gobernadores`.

**Qué falta, y dónde entra**
- **Legislaturas provinciales y municipios (ELE-01):** sin etapa asignada.
- **Fuerzas de seguridad como grupo, redes sociales y medios provinciales:** sin etapa asignada.

**Qué se encontró en el camino (verificado con el modelo final, diez semillas, con la IA como presidente)**
- **En el primer turno completo (2029 y 2031)** cambian de partido unas 6 de 24 provincias. Los gobernadores que pueden seguir suelen ganar: 14 de 24 continúan.
- **En el segundo (2033 y 2035)** cambian unas 9, porque muchos llegan al límite de mandatos.
- **La mayoría vota el mismo día que la Nación** cuando el presidente es impopular: los rivales lo aprovechan y los aliados se adelantan.
- **El presidente pierde más provincias de las que gana:** 2,3 contra 0,7 en el primer turno.
- **Un tercio de los que asumen** eran desconocidos hasta ese día. La partida suma unos 8 personajes en cuatro años.
- **Rendimiento:** entre un 15 % más lento y lo mismo que la 7C, según la medición (entre 3,5 y 4 ms por día). El sistema nuevo casi no pesa: son los personajes que suma.
- **Lo que corrigió la prueba:**
  - después de asumir, las provincias volvían a convocar a elecciones ese mismo año;
  - la coalición del presidente competía dividida en cada provincia;
  - un gobernador que se iba antes de tiempo dejaba la provincia sin nadie.

## Etapa 8 — Plan

| Sub-etapa | Contenido | Estado |
|---|---|---|
| 8A | El mundo: mercados, crisis, gobiernos extranjeros con intereses y elecciones | ✅ |
| 8B | Diplomacia: embajadores con acuerdo del Senado, visitas, conflictos y posiciones ante las crisis | ✅ |
| 8C | Tratados con aprobación del Congreso y comercio bilateral | ✅ |
| 8D | Sanciones, organismos internacionales y cierre | ✅ |

### 8A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 8A.1 | Mercados y crisis | `exterior/mundo.ts` y `content/exterior/mundo.yaml` | ✅ |
| 8A.2 | Gobiernos extranjeros | Elecciones, asunciones, relevos e intereses de 18 países y organismos | ✅ |
| 8A.3 | Conexión con la economía | Precios, riesgo, capitales, deuda y compras de cada socio | ✅ |
| 8A.4 | Reservas | El BCRA no vende lo que no tiene; la IA devalúa si se queda sin dólares | ✅ |
| 8A.5 | Tests, CLI, revisión y cierre | 17 tests (`etapa8a.test.ts`), comando `mundo`. Total del proyecto: 454 | ✅ |

### Informe de cierre de la sub-etapa 8A

**Qué se terminó (D-062 y D-063)**
- El mundo tiene vida propia y la Argentina la siente. Todavía no hay acciones diplomáticas para el jugador: llegan en la 8B.

**Qué se encontró en el camino**
- **Un error viejo de la economía (Etapa 4):** en un default, las reservas bajaban a −50.000 millones de dólares, porque la fuga crecía sin tope y el Banco Central seguía vendiendo. Corregido.
- **La primera calibración era demasiado dura:** una de cada cinco partidas con la IA terminaba en default. Se suavizó.
- **Un test de la 4D comparaba dos fechas distintas** (2028 y 2031). Ahora compara el mismo día.

**Mediciones (modelo final, cuatro años, con la IA como presidente)**
- **Por partida (diez semillas):** 2,8 crisis y 9 elecciones extranjeras, de las que 5 cambian de signo.
- **Default (sesenta semillas):** 7 partidas. Con un presidente que no hace nada, 11.
- **Rendimiento:** igual que la 7D (unos 3 ms por día).

**Qué falta**
- Las relaciones se mueven poco por sí solas: lo que las mueve de verdad son las decisiones, que llegan en la 8B.
- ⚠ A verificar: días de asunción, límites de reelección y mandatos de los organismos.

### 8B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 8B.1 | Embajadores | `diplomacia.proponer_embajador`, con acuerdo del Senado | ✅ |
| 8B.2 | Visitas y permiso | `diplomacia.visitar`, `diplomacia.invitar`, `diplomacia.permiso_de_salida` y el control CN-099-18 | ✅ |
| 8B.3 | Conflictos | Doce motivos, cinco respuestas, escalada y `diplomacia.responder` | ✅ |
| 8B.4 | Posiciones | Decisiones ante tres crisis (`content/diplomacia/diplomacia.yaml`) | ✅ |
| 8B.5 | Tests, CLI, revisión y cierre | 22 tests (`etapa8b.test.ts`), comando `embajadas`. Total del proyecto: 476 | ✅ |

### Informe de cierre de la sub-etapa 8B

**Qué se terminó (D-064 y D-065)**
- El jugador ya puede hacer política exterior, y la IA también la hace.

**Qué se encontró en el camino**
- **La IA negociaba siempre** y los conflictos no duraban nada. Ahora según el tema protesta o negocia, y negociar lleva más tiempo.
- **Llegaban demasiadas visitas** (16 por partida), hasta de la Santa Sede y la ONU. Ahora a esas hay que invitarlas.

**Mediciones (modelo final, cuatro años, diez semillas, con la IA como presidente)**
- **Por partida:** 8 viajes, 7 visitas recibidas y unos 8 embajadores nuevos, la mitad políticos.
- **Conflictos:** 6 o 7 por partida. La mayoría se cierra negociando.
- **Relaciones con Estados Unidos:** de 30 a 48 en promedio. Con el Reino Unido, de −25 a −28.
- **Defaults:** ninguno en diez partidas.
- **Rendimiento:** un 3 a 4 % más lento que la 8A.

**Qué falta**
- Nombramientos en comisión de embajadores y el vice a cargo durante los viajes: sin etapa asignada.
- Los acuerdos concretos con cada país llegan en la 8C, y las sanciones, en la 8D.

### 8C — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 8C.1 | Tratados | Doce, con sus datos (`content/diplomacia/tratados.yaml`), y `diplomacia/tratados.ts` | ✅ |
| 8C.2 | Acciones | Negociar, firmar, enviar al Congreso, abandonar y denunciar | ✅ |
| 8C.3 | Congreso | Mayorías de CN-075-22 y CN-075-24; comisiones de Relaciones Exteriores | ✅ |
| 8C.4 | Comercio | Compras de cada socio, importaciones, confianza e inversión | ✅ |
| 8C.5 | Tests, CLI, revisión y cierre | 15 tests (`etapa8c.test.ts`), comando `tratados`. Total del proyecto: 491 | ✅ |

### Informe de cierre de la sub-etapa 8C

**Qué se terminó (D-066 y D-067)**
- Los acuerdos con otros países existen de punta a punta: negociación, firma, Congreso, vigencia y salida.

**Qué se encontró en el camino**
- **La IA dejaba vencer un veto** por ocuparse de los tratados. Ahora atiende primero lo que tiene plazo.

**Mediciones (modelo final, cuatro años, diez semillas, con la IA como presidente)**
- **Por partida:** se firman 7 tratados y 4 entran en vigor.
- **Los regionales salen siempre** (Brasil, Chile y la hidrovía). España, en 4 de 10 partidas.
- **El de Estados Unidos no sale en ninguna:** el oficialismo está en minoría y el tema divide.
- **El tribunal con la Unión Europea, tampoco:** exige dos votaciones con mayorías altas.
- **Defaults:** ninguno. **Rendimiento:** igual que la 8B.

**Qué falta**
- Que el jugador pueda canjear apoyos por un tratado ya funciona con `ejecutivo.pedir_apoyo`; falta que la IA lo use para esto.
- Sanciones, organismos y cierre de la etapa: 8D.

### 8D — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 8D.1 | Sanciones | Las que recibimos y las que ponemos (`diplomacia/multilateral.ts`) | ✅ |
| 8D.2 | Cumbres | Cinco por año, con decisiones (`content/diplomacia/multilateral.yaml`) | ✅ |
| 8D.3 | Crédito | `diplomacia.pedir_credito` al Banco Mundial y al BID | ✅ |
| 8D.4 | Clubes | Ingreso a la OCDE y a los BRICS | ✅ |
| 8D.5 | Tests, CLI, revisión y cierre | 15 tests (`etapa8d.test.ts`). Total del proyecto: 506 | ✅ |

### Informe de cierre de la sub-etapa 8D y de la Etapa 8

**Qué se terminó (D-068 y D-069)**
- **La Etapa 8 queda cerrada:** mundo y crisis (8A), diplomacia (8B), tratados (8C) y sanciones, cumbres y organismos (8D).
- **Para probarlo:** comandos `mundo`, `embajadas` y `tratados`.

**Qué se encontró en el camino**
- **Un presidente cercano al Sur global criticaba al Mercosur:** ir a una cumbre contaba como no tomar posición. Corregido.
- **El ingreso a la OCDE se caía al cambiar el presidente.** Ahora sigue: el proceso es del Estado.

**Mediciones (modelo final, cuatro años, diez semillas por caso, con la IA como presidente)**

| | Presidente del escenario (occidental) | El mismo, con ideas del Sur global |
|---|---|---|
| Relación con Estados Unidos | 55 | 25 |
| Relación con China | 28 | 50 |
| Relación con Rusia | −2 | 25 |
| Tratados en vigor por partida | 5 | 2 |
| Ingreso a los BRICS | Nunca | Siempre |
| Ingreso a la OCDE | 2 de 10 | Nunca |

- **La IA casi no llega a las sanciones:** negocia antes. Aparecen cuando un jugador deja crecer un conflicto o las busca.
- **Créditos:** unos 7 por partida; la IA los pide casi siempre que puede.
- **Defaults:** ninguno. **Rendimiento:** entre 4,3 y 4,7 ms por día, casi igual que la 8C.

**Qué falta, y dónde entra**
- Sanciones votadas por organismos, embajadores en comisión, el vice a cargo durante los viajes y los convenios de las provincias con el exterior: sin etapa asignada.
- Que la IA busque votos para un tratado: sin etapa asignada.

## Etapa 9 — Plan

| Sub-etapa | Contenido | Estado |
|---|---|---|
| 9A | Motor de acontecimientos y los primeros 35, con cadenas | ✅ |
| 9B | Discursos, conferencias, frases, más acontecimientos y cierre | ✅ |

### 9A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 9A.1 | Motor | Sistema `eventos`: condiciones, reparto, opciones, continuaciones, descansos y ritmo | ✅ |
| 9A.2 | Contenido | `content/eventos/`: economía y servicios, gobierno, provincias y calle | ✅ |
| 9A.3 | Medios | Cada acontecimiento trae sus titulares | ✅ |
| 9A.4 | Tests, CLI, revisión y cierre | 13 tests (`etapa9a.test.ts`); uno prueba todos los acontecimientos y todas sus opciones. Total del proyecto: 519 | ✅ |

### Informe de cierre de la sub-etapa 9A

**Qué se terminó (D-070 y D-071)**
- El país tiene imprevistos que dependen de cómo va la partida, y lo que se decide vuelve más tarde.

**Qué se encontró en el camino**
- **Un presidente que no hacía nada se hundía de más** con los primeros valores. Se suavizaron las opciones por defecto.
- **Algunos casi no salían** (remarcación de precios, trámites): sus umbrales estaban lejos de lo que pasa en una partida normal.

**Mediciones (modelo final, cuatro años, diez semillas, con la IA como presidente)**
- **Por partida:** unos 33 acontecimientos, ocho por año.
- **Los de crisis no salen en partidas sanas:** el salto del dólar y los saqueos necesitan una economía muy golpeada.
- **Rendimiento:** igual que la 8D (unos 4,5 ms por día).

**Qué falta**
- Más variedad: los de ministros se repiten dos o tres veces por partida.

### 9B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 9B.1 | Discursos y promesas | Sistema `palabra`, acción `palabra.discurso` | ✅ |
| 9B.2 | Conferencias | Preguntas según el estado de la partida, con tres respuestas | ✅ |
| 9B.3 | Frases | Catorce grupos de frases, según la clase de político | ✅ |
| 9B.4 | Más acontecimientos | 17 nuevos (`content/eventos/papelones.yaml`); 52 en total | ✅ |
| 9B.5 | Tests, CLI, revisión y cierre | 13 tests (`etapa9b.test.ts`), comando `frases`. Total del proyecto: 532 | ✅ |

### Informe de cierre de la sub-etapa 9B y de la Etapa 9

**Qué se terminó (D-072 y D-073)**
- **La Etapa 9 queda cerrada:** acontecimientos con cadenas (9A) y discursos, promesas, conferencias y frases (9B).
- **Con esto, el motor del juego está completo.** Lo que sigue es ponerle pantallas (Etapa 10).

**Qué se encontró en el camino**
- **La IA esquivaba todas las preguntas** porque vencían a los dos días y ella piensa una vez por semana. Ahora hay ocho días para contestar.
- **Se repetían aperturas, frases y acontecimientos.** Se sumaron textos, descansos más largos y memoria de lo último que se dijo.

**Mediciones (modelo final, cuatro años, diez semillas, con la IA como presidente)**
- **Por partida:** 47 acontecimientos, 43 frases y 14 discursos.
- **Promesas:** unas 6 por partida; de las que vencen, se cumple la mitad. Las de no devaluar casi siempre; las de inflación y pobreza, nunca.
- **Repetición:** menos de dos acontecimientos por partida salen más de dos veces.
- **Defaults:** ninguno. **Rendimiento:** unos 4 ms por día, como antes.

**Qué falta**
- Más textos: es lo que más variedad da, y se puede sumar en cualquier momento sin tocar el código.

---

## Etapa 10 — Plan

| Sub-etapa | Contenido | Estado |
|---|---|---|
| 10A | Base: motor en un Worker, despacho, reloj, decisiones, novedades y partidas guardadas | ✅ |
| 10B | Gobernar: todas las acciones con sus opciones y su legalidad, gabinete y agenda | ✅ |
| 10C | Congreso: hemiciclo, bloques, proyectos, votaciones | ✅ |
| 10D | Mapa de las provincias, gobernadores y fondos | ✅ |
| 10E | Economía, presupuesto, sociedad y grupos, con gráficos | ✅ |
| 10F | Diario, Justicia, mundo, noche de elecciones y cierre | ✅ |

### 10A — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 10A.1 | Vista común | `packages/vista`: la narración salió de la CLI; áreas, cifras y resumen | ✅ |
| 10A.2 | Motor en el navegador | `apps/web/src/motor`: Worker, `Mesa`, contenido incluido, IndexedDB | ✅ |
| 10A.3 | Pantallas | Inicio y despacho (indicadores, expedientes, novedades, medios, regla del mandato), también en celular | ✅ |
| 10A.4 | Tests, revisión y cierre | 17 tests (`vista.test.ts`, `mesa.test.ts`). Total del proyecto: 549 | ✅ |

### Informe de cierre de la sub-etapa 10A

**Qué se terminó (D-074 y D-075)**
- Se puede jugar en el navegador: empezar, correr el tiempo, contestar decisiones, guardar y seguir. Abre con doble clic en `CHORICHANTA.cmd`.
- La misma semilla da lo mismo en la pantalla y en la consola (hay un test).

**Qué se encontró en el camino**
- **El guardado automático pisaba el de otra partida.** Ahora hay uno por semilla.
- **Si el navegador no dejaba guardar, no se podía salir.** Ahora avisa una vez y se sigue.

**Mediciones:** un día cuesta 2,7 ms y su resumen 0,5 ms. Una partida de cuatro años pesa 2,6 MB y se guarda en 15 ms.

**Qué falta**
- Todavía no se puede gobernar por iniciativa propia desde la pantalla: es la 10B.
- Al cargar una partida, la lista de novedades empieza vacía.
- Pasar partidas de la consola a la pantalla y al revés.

### 10B — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 10B.1 | Catálogo | `fichas.ts` y `gobernar.ts`: 86 acciones (71 del presidente) con sus campos, opciones, unidades y legalidad | ✅ |
| 10B.2 | Pantalla de gobernar | Buscador, áreas, formularios, ley ómnibus y doble confirmación | ✅ |
| 10B.3 | Gabinete y retratos | Fichas de los ministros, cambiarlos desde ahí, imágenes opcionales | ✅ |
| 10B.4 | Tests, revisión y cierre | 16 tests nuevos (`gobernar.test.ts`, `mesa.test.ts`). Total del proyecto: 565 | ✅ |

### Informe de cierre de la sub-etapa 10B

**Qué se terminó (D-076 y D-077)**
- El presidente puede hacer desde la pantalla todo lo que podía hacer desde la consola.

**Qué se encontró en el camino**
- **Se veían códigos internos** ("L-27833", "Baja de iva"). Ahora se citan la norma y el impuesto por su nombre, también en la consola.

**Mediciones:** la lista de acciones tarda unos 12 ms y cada formulario, entre 1 y 10 ms.

**Qué falta**
- Mostrar un estimado del efecto antes de decidir: hoy se explica en palabras.
- Los nombres de normas y causas para los modos gobernador y juez (Etapa 12).

### 10C — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 10C.1 | Poroteo | Función `poroteo` en el motor, de solo lectura | ✅ |
| 10C.2 | Vista del Congreso | `packages/vista/src/congreso.ts`: cámaras, bloques, proyectos y votaciones | ✅ |
| 10C.3 | Pantallas | Hemiciclo de las dos Cámaras, lista de proyectos, ficha con poroteo y votaciones, y lo que puede hacer el presidente | ✅ |
| 10C.4 | Tests, revisión y cierre | 13 tests nuevos (`congreso.test.ts`, `hemiciclo.test.ts`). Total del proyecto: 578 | ✅ |

### Informe de cierre de la sub-etapa 10C

**Qué se terminó (D-078)**
- Se ve quién se sienta dónde, en qué anda cada proyecto y cómo viene la cuenta. Desde la ficha se pide apoyo, se promulga o se veta.

**Qué falta**
- Ver en vivo una sesión importante, banca por banca (se evalúa con la noche de elecciones, 10F).
- Emblemas de los partidos, si el usuario los genera.
- Los proyectos de otros que no consiguen firmas se vuelven a tratar todos los meses: conviene que caduquen (Ley 13.640, ⚠ a verificar), en la Etapa 11.

### 10D — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 10D.1 | Mapa | `mapa.ts`: las 24 jurisdicciones, con control de superficies | ✅ |
| 10D.2 | Vista de las provincias | `packages/vista/src/provincias.ts` | ✅ |
| 10D.3 | Pantalla | Mapa con cuatro miradas, ficha con acciones y tabla | ✅ |
| 10D.4 | Tests, revisión y cierre | 10 tests nuevos (`provincias.test.ts`, `mapa.test.ts`). Total del proyecto: 588 | ✅ |

### Informe de cierre de la sub-etapa 10D

**Qué se terminó (D-079)**
- Se ve de un vistazo con qué gobernadores se cuenta. Desde la ficha se los invita, se les pide apoyo, se les manda plata o se interviene la provincia.

**Qué falta**
- Elegir qué se prometió a cada gobernador y si se cumplió: hoy está en las novedades.
- Los resultados de las elecciones provinciales, con la noche de elecciones (10F).

### 10E — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 10E.1 | Historia de los mercados | Sistema `archivo` | ✅ |
| 10E.2 | Vista | `packages/vista/src/economia.ts`: economía, presupuesto y sociedad | ✅ |
| 10E.3 | Pantallas | Economía (perillas y siete gráficos), presupuesto y deuda, sociedad y grupos | ✅ |
| 10E.4 | Tests, revisión y cierre | 18 tests nuevos (`economia.test.ts`, `escala.test.ts`). Total del proyecto: 606 | ✅ |

### Informe de cierre de la sub-etapa 10E

**Qué se terminó (D-080)**
- Se ve cómo viene la economía, en qué se va la plata, cuánto se debe y quién está por cortar una ruta, y se actúa desde ahí.

**Qué se encontró en el camino**
- **Con el Presupuesto prorrogado, los subsidios y la obra pública se quedan sin crédito entre septiembre y octubre** (en la partida de prueba) si no se reasigna. Es la regla (Ley 24.156), pero antes no se veía venir.

**Qué falta**
- Marcar en los gráficos las decisiones propias (una devaluación, el cepo) para ver qué pasó después.

### 10F — Tareas

| # | Tarea | Entregable | Estado |
|---|---|---|---|
| 10F.1 | Votos por distrito | `elecciones` los guarda, con las fórmulas | ✅ |
| 10F.2 | Vistas | `diario.ts`, `elecciones.ts` y `balance.ts` en `packages/vista` | ✅ |
| 10F.3 | Pantallas | Medios, Justicia, mundo, elecciones con su noche, y fin del gobierno | ✅ |
| 10F.4 | Tests, revisión y cierre | 9 tests nuevos (`mirar.test.ts`, `noche.test.ts`). Total del proyecto: 615 | ✅ |

### Informe de cierre de la sub-etapa 10F y de la Etapa 10

**Qué se terminó (D-081)**
- **La Etapa 10 queda cerrada:** todo lo que hace el motor se puede ver y manejar desde las pantallas, en computadora y en celular, para jugar como presidente.

**Qué se encontró en el camino**
- **La IA presidente firma todas las semanas el mismo DNU** para salir del país cuando falta un ministro que lo refrende, y ninguno tiene efecto. No afecta al jugador; se corrige en la Etapa 11.

**Qué falta**
- **Imágenes:** los retratos, las escenas y los emblemas, que genera el usuario. Hoy se ven iniciales; las escenas y los emblemas todavía no tienen lugar asignado.
- **Al cargar una partida,** la lista «Qué pasó» empieza vacía.
- **Sonido, opciones y una introducción para quien juega por primera vez:** no estaban en el plan; conviene decidirlos antes de la Etapa 12.
- **Balance:** es la Etapa 11.

---

## Etapa 11 — Plan

| Sub-etapa | Contenido | Estado |
|---|---|---|
| 11A | Jugadores automáticos y medición de muchas partidas | ✅ |
| 11B | Economía: corrida cambiaria, salarios y depresiones | ✅ |
| 11C | Política: desgaste, núcleo duro, calle y créditos | ✅ |
| 11D | Rarezas de la computadora | ✅ |
| 11E | Lo que encuentre el usuario jugando; niveles de dificultad, si los quiere; rendimiento | 📐 |

### Informe de las sub-etapas 11A a 11D

**Qué se encontró, midiendo (D-082 a D-085)**
- **Atrasar el dólar era una trampa perfecta:** el estilo de ajuste terminaba con 0,3 % de inflación mensual, en default en todas las partidas, y reelecto en todas. Ahora no gana nunca.
- **Emitir no generaba inflación.** Ahora termina cerca del 23 % mensual.
- **La diplomacia sola decidía la partida,** por los créditos de los organismos.
- **La IA presidente nunca mandaba el Presupuesto ni cubría ministerios.**
- **La pantalla de Presupuesto** decía que el proyecto del año próximo ya estaba en el Congreso cuando era el del año anterior.

**Mediciones (modelo final, 25 partidas de cuatro años por estilo)**

| Estilo | Termina el mandato | Reelecto | Aprobación final | Inflación mensual, último año | Pobreza |
|---|---|---|---|---|---|
| No hace nada | 100 % | 0 % | 17 | 4,2 | 40 |
| Contesta al azar | 100 % | 4 % | 16 | 5,2 | 41 |
| Cumple lo básico | 100 % | 24 % | 22 | 5,8 | 40 |
| Prudente | 100 % | 44 % | 25 | 6,3 | 40 |
| La computadora | 100 % | 52 % | 35 | 3,3 | 36 |
| Popular (emite y reparte) | 56 % | 0 % | 15 | 22,7 | 49 |
| Ajuste | 100 % | 0 % | 15 | 3,0 | 40 |
| Mano dura (por decreto) | 16 % | 0 % | 17 | 5,4 | 43 |
| Viajero | 76 % | 0 % | 15 | 5,6 | 42 |

**Tests:** 13 nuevos (`etapa11.test.ts`). Total del proyecto: 628.

**Qué falta**
- **Casi nadie termina con buena aprobación:** falta medir si un jugador humano bueno puede llegar a 50.
- **El default es frecuente** entre los que no cuidan las reservas (del 30 al 60 %). Puede ser mucho.
- Los proyectos que no consiguen firmas se siguen tratando todos los meses.

---

## Etapa 12 — Plan

| Sub-etapa | Contenido | Estado |
|---|---|---|
| 12A | Modos como contenido, con objetivos: Presidencia, Crisis nacional y Ganó la tele (historia alternativa) | ✅ |
| 12B | Gobernación y Congreso: acciones, decisiones y despacho propios | ✅ |
| 12C | Campaña 2031: recorrer, debatir, prometer | ✅ |
| 12D | Modo libre (elegir cómo arranca el país) e introducción para quien juega por primera vez | ✅ |
| 12E | Versión de escritorio: el `.exe`, con guardado en archivos | ✅ |

### Informe de cierre de la sub-etapa 12A

**Qué se terminó (D-086 y D-087)**
- Se elige cómo jugar, cada modo tiene sus objetivos y se ven en el escritorio. Los retratos que hizo el usuario ya están en el juego.

**Qué se encontró en el camino**
- **Gobernador, legislador y candidato casi no tienen qué hacer:** entre 9 y 15 acciones, contra 71 del presidente, y ninguna decisión en ocho meses.
- **En la crisis gana otro estilo:** el ajuste duro, que en la Presidencia común pierde siempre, es reelecto en 11 de 12 partidas; el prudente, en ninguna.

**Tests:** 9 nuevos (`etapa12a.test.ts`, `mesa.test.ts`). Total del proyecto: 637.

**Qué falta**
- Los objetivos no premian ni cierran la partida: falta un final más festejado.

### Informe de cierre de la sub-etapa 12B

**Qué se terminó (D-088)**
- Se puede jugar como cualquiera de los 24 gobernadores o de los 20 legisladores conocidos, con siete acciones nuevas, nueve acontecimientos propios y un despacho que muestra su provincia o su carrera.

**Mediciones (cinco partidas por caso, con un jugador automático)**
- **Gobernador que gasta y recorre:** su partido retiene la provincia en todas, pero suele terminar endeudado. **El que no hace nada:** cuentas al día y la pierde la mitad de las veces.
- **Legislador:** unas 57 votaciones y 1,4 decisiones por mes. **Gobernador:** 0,5 por mes, todavía poco.

**Tests:** 11 nuevos (`etapa12b.test.ts`). Total del proyecto: 648.

**Qué falta**
- Más acontecimientos para el gobernador: es lo que más variedad daría.
- Llegar a la Presidencia desde estos modos no se midió con un jugador que lo busque: en las pruebas, nadie llegó.

### Informe de cierre de la sub-etapa 12C

**Qué se terminó (D-089)**
- Modo "Campaña 2031": el país se juega solo hasta marzo de 2031 (unos 3 segundos) y ahí empezás vos. Se puede ser cualquier dirigente del MNP, la ARC, la CRE o la FL, con cargo o sin él.
- Cinco acciones nuevas, tres debates posibles, ocho acontecimientos, encuestas semanales por fórmula y la pelea a la vista en la pestaña Elecciones. Los tres modos de "otro cargo" y la Presidencia usan la misma campaña.

**Mediciones (tres a cinco países por candidato, jugador automático que hace campaña o no hace nada)**
- **Sin hacer nada,** ninguno ganó, y casi ninguno llegó a encabezar su lista.
- **Con campaña (calibración definitiva, tres países por candidato),** ganaron 2 de 3 el gobernador de Buenos Aires, una diputada del mismo partido y la gobernadora de Santa Fe. En la Fuerza Libertaria es muy difícil: 0 de 5, porque son pocos para apoyar (medido antes de bajar el peso de los apoyos).
- **Un dirigente sin cargo:** 0 de 3, y solo una vez encabezó su lista. Con los apoyos pesando el doble ganaba 3 de 5.
- **Presidencia (16 partidas por estilo):** al haber rivales en campaña, la reelección baja un poco: prudente 31 % (antes 44 %), computadora 44 % (antes 52 %). Son pocas partidas: la diferencia puede ser azar.

**Tests:** 13 nuevos (`etapa12c.test.ts`). Total del proyecto: 661.

**Qué falta**
- Que la IA también junte apoyos adentro de su espacio.
- Quien pierde la interna no puede irse a armar su propio frente: hoy, ahí se le termina la carrera.

### Informe de cierre de la sub-etapa 12D

**Qué se terminó (D-090)**
- **Modo libre:** se elige cómo están la economía, la deuda, el Congreso y las provincias, y desde qué cargo se juega. También hay un botón para que decida el azar.
- **Guía de la primera partida:** cuatro o cinco pasos según el cargo, que se tildan solos, y nueve palabras explicadas (cepo, DNU, quórum…).

**Mediciones (tres partidas por opción, dos años, la computadora en la Presidencia)**
- **Economía:** ordenada, 0,7 % de inflación mensual; la de siempre, 2 %; incendio, 15,6 % y en default.
- **Deuda:** con la mitad, el riesgo país baja a 250; con una vez y media, default en las tres partidas.
- **Congreso:** "arrasó" da 130 diputados y 37 senadores, mayoría justa en las dos Cámaras; "no tiene a nadie", 46 y 9. Con mayoría propia, 23 provincias terminaron con la caja en rojo: ⚠ falta ver qué ley lo causa.
- **Provincias:** si arrancan fundidas, a los dos años 23 tienen la caja en rojo.

**Tests:** 9 nuevos (`etapa12d.test.ts`, `guia.test.ts`), incluidas las 81 combinaciones. Total del proyecto: 670.

**Qué falta**
- 12E: la versión de escritorio.

### Informe de cierre de la sub-etapa 12E

**Qué se terminó (D-091)**
- `npm run escritorio:armar` deja el instalador en `apps/escritorio/armado` (115 MB; instalado, unos 310 MB). `npm run escritorio` abre el juego en su ventana sin armar nada.
- Partidas en archivos, guardado al cerrar la ventana, F11 para pantalla completa y una sola copia abierta a la vez.

**Probado con el programa armado:** empezar, avanzar, cerrar la ventana y volver a abrir (la partida seguía), guardar con nombre, y que no pueda salir a Internet.

**Tests:** 7 nuevos (`apps/escritorio/test`). Total del proyecto: 677.

**Qué falta**
- Probar el instalador en una computadora, incluida una que no sea esta.
- Las partidas del navegador no pasan solas al programa.
- Para Steam: cuenta de desarrollador, página de la tienda y su integración.

### Después de la Etapa 12 (17/12/2026)

- Música y clicks (D-092); partidos, cuatro espacios y colores (D-093, D-095); introducción guiada e interfaz nueva (D-094, D-096); retratos (D-097).
- Todo el elenco tiene retrato, y los acontecimientos, medios y partidos, su imagen (D-098): versión 1.0.0.

## Etapa 13 — Plan: la Argentina de 1835 a 2026

Pedido del usuario del 17/12/2026: dos documentos (el «documento maestro» y el de ideologías). No se reconstruye nada: se amplía lo que existe.

### Qué hay y qué se reutiliza (inspección del 18/12/2026)
- **Ya existe, para 2027:** gabinete con nombramientos, remociones y renuncias; Congreso banca por banca, comisiones, veto total y parcial, insistencia y DNU; presupuesto por partidas, déficit y deuda; economía con indicadores que se influyen entre sí; provincias con caja, servicios, coparticipación y ATN; partidos con facciones, internas y rupturas; grupos de presión y protestas; medios con línea editorial; Justicia y juicio político; diplomacia; acontecimientos en cadena; elecciones y sucesión por acefalía; memoria de relaciones; 81 personajes con IA.
- **Se reutiliza tal cual:** el modelo de ideología de cinco ejes (D-021), que ya usan personajes, partidos, medios y legisladores para votar.
- **No existe todavía:** reforma constitucional con Convención; leyes con artículos redactados por el jugador; escenarios de otra época; instituciones que aparecen y desaparecen con el tiempo; régimen de facto; fichas ideológicas con discurso y hechos por separado; libro de la partida.
- **El límite más grande:** todo el motor supone las instituciones de 2027 (Banco Central, Congreso moderno, coparticipación, encuestas, INDEC). Un escenario de 1835 necesita que cada sistema sepa si existe en esa época. Eso es una reforma de la arquitectura, no un agregado.

### Sub-etapas
| | Qué | Estado |
|---|---|---|
| 13A | **Cronología verificada 1835–2026** con cargo, régimen, fechas y cómo terminó cada autoridad; **fichas ideológicas** (lo que decía, lo que hizo y el contexto); partidos e instituciones con sus fechas; **pantalla de historia** con selector de año. Es para consultar: todavía no se juega en otra época | ✅ |
| 13B | **Ideología como mecánica en el juego actual:** perfil ideológico de cada gobernante (declarado frente a efectivo, medido por lo que hace); críticas de medios y aliados por contradicciones; propuestas de leyes del gabinete según la orientación | ✅ |
| 13C | **Instituciones por época** en el motor: cada sistema se enciende o se apaga según el escenario (sin Banco Central antes de 1935, sin encuestas, Congreso con las reglas de su tiempo) | 📐 |
| 13D | **Primeros escenarios históricos jugables**, los más cercanos a las instituciones actuales: 1983, 1989, 2001, 2015, 2023. Con datos económicos verificados de cada año | 🔨 se juega cualquier mandato como historia alternativa (D-103); faltan los datos de cada año |
| 13E | **Reforma constitucional** (art. 30: dos tercios para declarar la necesidad y Convención) y **proyectos de ley propios** armados con artículos | 🔨 reforma y Convención simuladas (D-107); faltan los proyectos propios por artículos |
| 13F | **Gobiernos de facto:** Junta, Congreso disuelto, proscripción, censura y legitimidad; el terrorismo de Estado como crimen con consecuencias, nunca como herramienta | 🔨 Congreso clausurado y Consejo de transición (D-103) |
| 13G | **Siglo XX temprano y XIX:** 1916, 1946, 1862 y, por último, 1835, con las instituciones y la economía de cada época (cuando no haya medición, se dice) | 📐 |
| 13H | **Historia alternativa y archivo:** los hechos históricos llegan solo si sus causas siguen en pie; buscador del archivo; libro de la partida; legado por sectores | 📐 |
| 13I | **Dificultad** normal, realista e histórica, que cambie el comportamiento y no solo los números | 📐 |

**Por qué en este orden:** cada paso se apoya en el anterior y se puede probar solo. Primero la información verificada (sin ella, todo lo demás inventa); después la ideología, que mejora el juego que ya existe; recién entonces las épocas, de la más parecida a la más distinta.

**Imágenes:** el documento maestro pide no generarlas todavía (§32). Cuando los escenarios históricos estén definidos (13D en adelante), se escribe el pedido para Gemini, con nombre de archivo, formato y aspecto de cada una.

### Informe de cierre de la sub-etapa 13A

**Qué se terminó (D-099)**
- **Cronología de 66 registros de autoridades,** de Rosas (1835) a Milei, con cargo, jurisdicción, régimen, tipo de gobierno, fechas, partido y cómo terminó. Incluye a la Confederación y al Estado de Buenos Aires por separado, las autoridades de facto y las cinco de diciembre de 2001.
- **Una ficha ideológica por autoridad:** lo que decía, lo que hizo, el contexto, quiénes lo sostenían, quiénes estaban enfrente y sus contradicciones.
- **23 partidos y 14 instituciones con sus años, y 35 hechos.**
- **Pantalla nueva en el inicio,** «La Argentina de 1835 a hoy»: se elige un año y se ve quién gobernaba, con qué ideas, qué instituciones y partidos existían y qué pasó.

**Verificado:** las fechas de los gobernantes, contra fuentes. Siete diferencias entre fuentes quedaron anotadas.

**No verificado todavía:** los años de partidos, instituciones y hechos; algunas fechas puntuales (inicio de Rosas en 1835, del Directorio de Urquiza y el fin del primer mandato de Kirchner en la tabla de la fuente).

**Tests:** 10 nuevos (`etapa13a.test.ts`): continuidad sin huecos sin explicar, jurisdicciones separadas, instituciones según el año. Total: 701.

**Qué falta:** todo lo demás de la Etapa 13. Lo próximo es 13B: la ideología como mecánica dentro del juego actual.

### Informe de cierre de la sub-etapa 13B

**Qué se terminó (D-100)**
- **Ideología efectiva:** cada medida de un presidente o un gobernador marca su rumbo en cinco ejes. Hay 26 medidas sin ley con su orientación, además de todas las leyes.
- **Contradicciones con consecuencias:** quienes comparten la idea traicionada toman nota (opinión, cohesión, votos), y los medios lo publican con nombre, idea y medidas.
- **«Tu rumbo»,** en el Escritorio, y **«Te proponen los tuyos»,** en Gobernar.

**Probado:** en el navegador se ven las propuestas y el perfil. Las propuestas de una partida nueva también se comprobaron fuera del navegador.

**Tests:** 8 nuevos (`etapa13b.test.ts`). Total: 709.

**Qué falta:** que la IA de los ministros también proponga leyes según sus ideas (hoy lo hacen los legisladores clave); y conectar las fichas históricas de la 13A con la ideología declarada cuando haya escenarios de otras épocas (13D).

## Etapa 14 — El país vivo (plan integral coordinado, puntos 1 a 30)

Trabajo de Claude, en la rama `claude/pais-vivo`, sobre `interfaz-centro-de-gobierno` (ChatGPT). La decisión es D-101; los puntos 31 a 34 (pruebas largas, prioridades, informe formal) van por separado.

**Lo que ya existía y se reusó:**
- **Personajes:** IA de utilidad con memoria de relaciones que vence (D-023).
- **Partidos:** internas, rupturas de bloque y coaliciones (D-047).
- **Grupos de presión:** sindicatos y otros grupos que protestan y negocian.
- **Medios:** los medios y sus periodistas investigadores.
- **Justicia:** causas penales y control de constitucionalidad.
- **Otros sistemas:** diplomacia, encuestas con margen de error, elecciones con internas y eventos con cadenas.
- **Hechos:** el registro de hechos.

**Lo nuevo:**
- **Sistemas:** `compromisos`, `audiencias`, `gabinete`, `criticas`, `gestion`, `legado` y `dificultad`.
- **Historia:** doctrinas de las 23 corrientes, medios por época y 13 escenarios históricos diseñados.
- **Pantalla:**
  - «Tu palabra», con credibilidad y compromisos abiertos;
  - selector de dificultad;
  - la corriente de cada gobierno en la historia;
  - los escenarios de cada año.

**Probado:**
- 24 tests nuevos (`etapa14.test.ts`): casos permitidos y prohibidos, guardar y seguir, partidas viejas y un año sin jugador.
- Corridas de 400 a 730 días con el presidente en manos de la computadora: pide y recibe audiencias, cumple dos de cada tres compromisos y recibe unas 15 críticas por año.

**Pendiente o en coordinación:**
- **Escenarios históricos jugables:** necesitan instituciones por época (ChatGPT, regímenes).
- **Efectos económicos de una ley:** que crezcan con su ejecución (`avanceDe`).
- **Pantalla del legado** en el archivo.
- **Rol de «expresidente»:** con acciones propias.
- **Cambios de afiliación individuales:** tocan los bloques del Congreso.
- **Catálogo de imágenes para Gemini:** espera la decisión sobre retratos de personas reales.

### Puntos 31 a 34 (D-102)

`npm run largo`: 20 años, tres semillas, sin jugador. No hubo valores absurdos, y guardar y seguir dio lo mismo en los 12 cortes. En 20 años hubo 19 elecciones y entre 3 y 4 presidentes, con una sucesión institucional. El evento más repetido apareció como mucho 16 veces, y la memoria de más de 3 años sigue viva.

**Pendiente de ChatGPT:** el rendimiento del Congreso y del registro de hechos después del año 10. El informe formal, con los 21 puntos y la clasificación de cada funcionalidad, está en `docs/INFORME-CLAUDE-PARA-CHATGPT.md`.

### Gobernar la historia (D-103)

Código de ChatGPT, integrado y corregido por Claude. Se puede jugar cualquiera de los 66 mandatos como historia alternativa. El nombre, el cargo, la corriente y las instituciones son de la época; el resto del país sigue siendo el contemporáneo ficticio.

**Qué se corrigió al integrarlo**
- **Fechas:** todas las pantallas y los textos del motor usan el calendario histórico, no solo el reloj de arriba. Los campos de fecha convierten en los dos sentidos.
- **Números:** los plazos del Consejo, la legitimidad al reabrir, los expedientes de facto y el tope de recortes pasaron a `content/` (⚠ a calibrar).
- **Lista única:** lo que necesita Congreso; el menú y el motor ya no se contradicen.

**Tests:** 6 de ChatGPT (`historia-jugable.test.ts`, `expansion-local.test.ts`) y 5 de la integración (`historia-fechas.test.ts`).

**Qué falta:** instituciones y economía de cada época (13C, 13G); que los años escritos dentro de algunos nombres sigan el calendario histórico; probar en el navegador una partida de cada régimen.

### Ampliación de la etapa 13 — ambientación y continuidad (D-107 y D-104)
- ✅ Calendario presidencial alternativo basado en el aniversario histórico, transferencias de gobierno efectivas y elección civil tras la reapertura institucional.
- ✅ Referencia constitucional por época y archivo de cifras oficiales con fuente (primera cobertura 2018–2023).
- 🔨 Pendiente: completar series estadísticas históricas, mandatos interinos y fechas legislativas precisas, convenciones y normas constitucionales de cada período, fronteras y composición de cámaras de cada época. El reparto secundario es ficticio conforme a las reglas del proyecto.

### Portada cinematográfica y gobiernos históricos (D-105)
- [x] Portada con paneo local y pausa; selección de escenarios y mandatarios por filtros.
- [x] Atlas IGN con cinco cortes y leyendas; separación de jurisdicciones propias, autónomas y territorios nacionales.
- [x] Aduana porteña jugable y restricciones institucionales/fiscales adicionales por época.
- [ ] Legislaturas y tribunales provinciales históricos, calendarios electorales anteriores a 1912, federalismo fiscal intermedio y economía regional de cada período con datos históricos más precisos.

### Nueva partida y sociedad (D-106)
- [x] Portada con navegación vertical y configuración persistente.
- [x] Nuevo selector moderno con fichas, búsqueda de personajes, objetivos y opciones avanzadas; selector histórico intacto.
- [x] Banda sonora ampliada a cuatro piezas originales con selección y rotación.
- [x] Estimación diaria de población, pobreza no indigente, indigencia, ingresos medios y altos.
- [x] 81 retratos ficticios redibujados con el estilo del archivo histórico, manteniendo los históricos existentes.

### Correcciones a la ampliación histórica (D-108)
- [x] Las personas reales no reciben denuncias, investigaciones ni delitos inventados.
- [x] Aviso de sátira en la portada y en el selector histórico.
- [x] Fechas históricas otra vez en Noticias, próximo hito, gráficos, campaña, sesiones extraordinarias, provincias y legado.
- [x] Un solo tope para todos los recortes discrecionales; plazos de la reforma y respuestas a los expedientes en `content/`.
- [ ] Decidir si se usan retratos de presidentes reales; cotejar uno por uno los ministros de `content/historia/gabinetes.yaml`.

### Condiciones de asunción e íconos de modo (D-109)
- [x] 66 mandatos con su ficha. Inflación documentada en 33 (31 calibran el motor), reservas en 25 (10 calibran), deuda en 21 (4 calibran) y resultado fiscal en 9.
- [x] Menem 1989 (114,5 %) y Milei 2023 (12,8 % heredado, 8,3 % conocido) como pruebas obligatorias.
- [x] Informes en los meses de la época, panel «Condiciones de asunción» e íconos por modo.
- [ ] Cifras anteriores a 1943; reservas, deuda y resultado fiscal comparables antes de 1999; fechas de difusión documentadas del IPC anterior a 2016; desempleo y pobreza con el mismo criterio.

### Despacho, gobierno de facto, jurisdicciones y crisis (D-110 a D-115)
- [x] Portada con el despacho estilizado en movimiento y el menú sobre la escena.
- [x] Normas con fuerza de ley sin Congreso: redactar, modificar, derogar y ensayar; marco jurídico por fecha y cumplimiento real.
- [x] Una sola tabla de jurisdicciones para el mapa y las reglas; Buenos Aires separada; territorios y provincializaciones.
- [x] Expedientes conectados, inhabilitaciones que se cumplen y terminan, conspiraciones con dos avisos, altercados de época.
- [x] Desempleo, pobreza, indigencia, salario mínimo, actividad y población al asumir, con fuente.
- [x] Proyecto de ley propio con una medida, gasto por ley y resultado primario o financiero de cada decisión.
- [x] Gobernadores de territorio designados por el presidente y Territorio de los Andes (D-124).
- [ ] Límites provinciales de cada época.
- [ ] Más leyes con efecto propio (ministerios, educación, trabajo, justicia) y más efectos posibles para una reforma constitucional.
- [ ] Gabinetes históricos completos y organismos de cada época; confirmar las fechas marcadas «a verificar».
- [ ] Calibrar `control.yaml`, `gobierno_de_facto.yaml` y los altercados de época jugando partidas completas.

### Poder supremo, especificación UX y documento maestro (D-116 a D-124)
- [x] Los gobiernos de facto y Rosas, sin límites institucionales; el mapa, hasta la frontera antes de Roca.
- [x] Medidas con ensayo, confirmación única, recibo y registro; impuestos, causas y dólar de cada época; escena de votación.
- [x] 53 hechos históricos que se deciden, informes reservados, salud y sucesión, archivo completo y libro de la partida.
- [x] Territorio de los Andes, gobernadores de territorio, ejercicio del tutorial e inventario de imágenes.
- [ ] Lo que falta, punto por punto, está en `docs/07-ESTADO-DE-LA-ESPECIFICACION.md`.
