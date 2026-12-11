# CHORICHANTA — Visión y requisitos

> Documento fuente de lo que **tiene que ser** el juego. Cada requisito tiene un identificador (`INS-01`, `ECO-03`…) para que el diseño, el código y los tests puedan citarlo. Si una etapa futura contradice algo de acá, se corrige el código o se actualiza este documento **explícitamente** (registrando el cambio en [01-DECISIONES.md](01-DECISIONES.md)), nunca en silencio.

## Concepto

CHORICHANTA es un **simulador político, económico, institucional y social de la República Argentina**. El jugador asume un rol (por defecto, la Presidencia de la Nación) y gobierna un país donde los poderes del Estado, los actores políticos, las provincias, la sociedad y el mundo reaccionan **de forma autónoma, según sus propios intereses**.

No es un juego de "elegí A o B con resultado fijo": es una **simulación dinámica** en la que cada decisión tiene consecuencias a corto, mediano y largo plazo, con una lógica identificable detrás.

**Tono:** gobernar Argentina tiene que ser tan absurdo como desafiante. El humor (memes, sátira, personajes ridículos) vive en los acontecimientos, las noticias y los personajes; la **interfaz es seria y profesional** y las **instituciones y las consecuencias importan de verdad**.

## Pilares

1. **Simulación primero.** No hay botones que solo cambian números: toda mecánica tiene un modelo detrás.
2. **Instituciones reales.** La Constitución Nacional funciona como un conjunto de reglas verificables.
3. **Actores autónomos.** Nadie es una extensión del jugador: ni los ministros, ni los gobernadores, ni el Congreso, ni los jueces.
4. **Consecuencias con memoria.** Lo que pasó queda registrado y condiciona lo que viene.
5. **Humor que complementa.** Se puede pasar de un escándalo ridículo a una crisis institucional seria en el mismo día.

---

## Requisitos

### INS — Sistema institucional y división de poderes

| ID | Requisito |
|---|---|
| INS-01 | Se representan los tres poderes con sus facultades y límites constitucionales. |
| INS-02 | **Ejecutivo:** el jugador-presidente designa ministros y funcionarios, impulsa políticas públicas, administra el presupuesto, reglamenta y ejecuta dentro de los límites constitucionales, presenta proyectos de ley y afronta crisis. Sus decisiones afectan la gobernabilidad y la legitimidad. |
| INS-03 | **Legislativo:** Diputados y Senado separados, cada uno con su propia composición. |
| INS-04 | Los legisladores tienen intereses, alianzas, ideologías y objetivos propios. El jugador negocia apoyos. |
| INS-05 | Los proyectos pueden aprobarse, rechazarse, modificarse o bloquearse. Se respetan las mayorías simples, absolutas y especiales y demás requisitos según el tipo de iniciativa. |
| INS-06 | El Congreso puede investigar, controlar y cuestionar al Ejecutivo con sus facultades constitucionales (interpelación, informes, comisiones investigadoras, moción de censura al Jefe de Gabinete, juicio político, control de DNU). |
| INS-07 | **Judicial:** es independiente, interpreta y aplica la Constitución y las leyes, e interviene ante inconstitucionalidades, incumplimientos, abusos de poder y controversias de su competencia. |
| INS-08 | Las decisiones del Ejecutivo y del Legislativo pueden terminar en procesos judiciales. El Gobierno debe responder ante investigaciones, demandas y resoluciones. |
| INS-09 | Ignorar fallos judiciales genera consecuencias institucionales, políticas y sociales. |
| INS-10 | La **Constitución Nacional** es la referencia fundamental: facultades, procedimientos y límites están representados correctamente y son **verificables** (cada regla cita su artículo). |

### ECO — Economía y administración nacional

| ID | Requisito |
|---|---|
| ECO-01 | Economía dinámica con, como mínimo: inflación, PBI, desempleo, pobreza e indigencia, salarios, reservas internacionales, deuda pública, resultado fiscal, tipo de cambio, consumo, inversión nacional y extranjera, actividad industrial, exportaciones e importaciones. |
| ECO-02 | Las variables están **relacionadas entre sí**: ninguna se mueve sola. |
| ECO-03 | Ninguna política tiene resultado automático: cada una tiene ventajas, riesgos, costos y efectos secundarios, que dependen del contexto. |
| ECO-04 | **Economía sectorial:** actividades productivas diferenciadas, mercado financiero, sistema bancario, inversiones y comercio exterior, con relaciones entre sectores. |
| ECO-05 | **Presupuesto nacional** real: se formula, se aprueba por ley, se ejecuta y se puede prorrogar. |

### EXT — Relaciones exteriores y geopolítica

| ID | Requisito |
|---|---|
| EXT-01 | Las relaciones exteriores son un sistema central, no un apartado secundario. |
| EXT-02 | Incluye relaciones diplomáticas, tratados comerciales, acuerdos bilaterales, organismos internacionales, negociaciones económicas, conflictos diplomáticos, sanciones, importaciones y exportaciones, alianzas y posicionamiento geopolítico. |
| EXT-03 | Cada país tiene intereses económicos, políticos y estratégicos propios. Las decisiones argentinas mejoran o deterioran relaciones con gobiernos concretos. |
| EXT-04 | Hay acontecimientos internacionales que afectan a la Argentina: crisis financieras globales, guerras, cambios de gobierno, conflictos comerciales y fluctuaciones de los mercados. |
| EXT-05 | **Diplomacia avanzada:** embajadas, tratados, negociaciones, visitas oficiales, conflictos internacionales y organismos multilaterales. |

### SOC — Sociedad y opinión pública

| ID | Requisito |
|---|---|
| SOC-01 | La sociedad no reacciona como una entidad única, sino mediante sectores y grupos de interés (trabajadores, empresarios, sindicatos, organizaciones sociales, jubilados, estudiantes, universidades, fuerzas de seguridad, gobiernos provinciales, medios, movimientos políticos, organizaciones empresariales…). |
| SOC-02 | Cada sector tiene intereses, demandas y nivel de apoyo al Gobierno. |
| SOC-03 | Las decisiones pueden generar manifestaciones, huelgas, movilizaciones, apoyo popular, conflictos o cambios de opinión. |
| SOC-04 | Se distinguen tres medidas: **popularidad** presidencial, **legitimidad** institucional y **gobernabilidad** (capacidad real de gobernar). |
| SOC-05 | **Vida cotidiana:** demografía, vivienda, educación, salud, empleo, seguridad, desigualdad y consumo. |

### FED — Provincias y federalismo

| ID | Requisito |
|---|---|
| FED-01 | Las **24 jurisdicciones** (23 provincias y CABA) existen desde el comienzo. |
| FED-02 | Cada una tiene gobernador o jefe de Gobierno, legislatura, situación económica, población, recursos naturales, necesidades, afinidad política y relación fiscal con la Nación. |
| FED-03 | Tienen **autonomía política y económica** dentro de sus competencias constitucionales: no son extensiones del Gobierno nacional ni simples estadísticas en un mapa. |
| FED-04 | El presidente negocia con los gobernadores, distribuye recursos según el marco legal, afronta conflictos federales y gestiona acuerdos. |
| FED-05 | Las provincias tienen un papel importante en la gobernabilidad (votos en el Congreso, apoyo territorial, conflictos). |

### EVT — Acontecimientos dinámicos

| ID | Requisito |
|---|---|
| EVT-01 | El juego genera acontecimientos que obligan a decidir: escándalos de corrupción, renuncias, denuncias, crisis cambiarias, conflictos sindicales, huelgas generales, protestas, problemas diplomáticos, escándalos mediáticos, desastres naturales, crisis energéticas, conflictos con gobernadores, rupturas de la coalición… |
| EVT-02 | Los acontecimientos **dependen del contexto y de decisiones anteriores**. No hay eventos aleatorios desconectados de la simulación. |
| EVT-03 | Los acontecimientos tienen causas, consecuencias y **continuidad histórica**. |

### HUM — Humor, sátira e identidad argentina

| ID | Requisito |
|---|---|
| HUM-01 | Fuerte personalidad argentina: memes políticos, cultura argentina, situaciones absurdas, discursos presidenciales, conferencias de prensa, frases memorables, escándalos ridículos, funcionarios incompetentes, burocracia absurda. |
| HUM-02 | Los personajes son **ficticios**, inspirados en estereotipos políticos. |
| HUM-03 | El humor complementa la simulación; no la reemplaza ni la vuelve incoherente. |
| HUM-04 | La interfaz es seria y profesional; la sátira vive en acontecimientos, personajes, noticias y situaciones. |

### CON — Consecuencias y profundidad

| ID | Requisito |
|---|---|
| CON-01 | Las consecuencias pueden ser positivas o negativas, inmediatas o progresivas, directas o indirectas, previsibles o inesperadas, y económicas, sociales, políticas, judiciales o diplomáticas. |
| CON-02 | Existen consecuencias **no evidentes** al momento de decidir (ej.: una medida popular hoy que genera problemas meses después). |
| CON-03 | El juego tiene **memoria** de las decisiones y la usa para determinar acontecimientos futuros. |
| CON-04 | Toda consecuencia inesperada tiene una **lógica identificable** detrás (se puede rastrear su causa). |

### PJ — Personajes autónomos

| ID | Requisito |
|---|---|
| PJ-01 | Ministros, gobernadores, legisladores, dirigentes partidarios y funcionarios tienen personalidad, objetivos, relaciones, ambiciones y **toman decisiones independientes**. |
| PJ-02 | Los personajes no dependen exclusivamente de las decisiones del jugador: actúan por su cuenta. |

### LEG — Congreso: composición

| ID | Requisito |
|---|---|
| LEG-01 | Representación completa de las 257 bancas de Diputados y las 72 del Senado mediante bloques. |
| LEG-02 | Aproximadamente **20 legisladores clave** con nombre, personalidad, ideología, ambiciones, relaciones y capacidad de negociación, que **forman parte** de los bloques (no los reemplazan). |
| LEG-03 | Se respetan composiciones, mayorías y procedimientos institucionales. |

### ELE — Sistema electoral

| ID | Requisito |
|---|---|
| ELE-01 | Elecciones presidenciales, legislativas, provinciales y municipales. |
| ELE-02 | Resultados por distrito, alianzas, campañas y renovación de autoridades. |

### PAR — Partidos políticos

| ID | Requisito |
|---|---|
| PAR-01 | Partidos con ideología, facciones, internas, dirigentes, legisladores y estrategias propias. |

### MED — Medios y actualidad

| ID | Requisito |
|---|---|
| MED-01 | Sistema de noticias dinámico que informa sobre acontecimientos **generados por la propia simulación**. |
| MED-02 | Canales de TV, diarios, portales y periodistas con intereses, línea editorial y credibilidad. |

### CRI — Crisis institucionales

| ID | Requisito |
|---|---|
| CRI-01 | Conflictos entre poderes, investigaciones judiciales, incumplimientos legales, disputas federales y **mecanismos constitucionales de resolución**. |

### MOD — Modos de juego

| ID | Requisito |
|---|---|
| MOD-01 | Modos: campaña electoral, presidencia, gobernador, Congreso, crisis nacional, sandbox e historia alternativa. |

### TMP — Tiempo y calendario

| ID | Requisito |
|---|---|
| TMP-01 | La simulación es **diaria**: cada paso representa un día. |
| TMP-02 | No todos los sistemas se recalculan con la misma frecuencia: hay procesos diarios, semanales, mensuales, trimestrales y anuales. |
| TMP-03 | Se respeta el **calendario argentino real**: elecciones, períodos legislativos, vencimientos de deuda, paritarias, aguinaldos, cosechas, sesiones del Congreso y acontecimientos institucionales. |

### TEC — Requisitos técnicos

| ID | Requisito |
|---|---|
| TEC-01 | Todos los sistemas están conectados mediante un **motor de simulación común**. No hay módulos aislados que funcionen solo como pantallas. |
| TEC-02 | La información persiste durante toda la partida (guardado completo). |
| TEC-03 | Desarrollo modular, escalable y organizado. |
| TEC-04 | Primero la **simulación funcional**; la interfaz gráfica llega después. |
| TEC-05 | **Plataformas:** primero web; después, escritorio para Steam. Móvil queda como posibilidad futura y no condiciona el desarrollo. |
| TEC-06 | Se prioriza la funcionalidad real por encima de la cantidad de características anunciadas. |

### TRB — Forma de trabajo acordada

| ID | Regla |
|---|---|
| TRB-01 | Explicar las decisiones técnicas importantes. |
| TRB-02 | Código funcional, organizado y reutilizable. |
| TRB-03 | No inventar ni anunciar sistemas que no estén implementados. El estado real de cada sistema se lleva en [03-HOJA-DE-RUTA.md](03-HOJA-DE-RUTA.md). |
| TRB-04 | No simular mecánicas con botones que solo cambian números sin lógica detrás. |
| TRB-05 | Priorizar la interacción entre sistemas y la coherencia entre módulos. |
| TRB-06 | Dividir los sistemas grandes en tareas pequeñas antes de implementarlos. |
| TRB-07 | No pasar a la siguiente etapa sin explicar qué se terminó y qué falta. |
| TRB-08 | Las mecánicas constitucionales, económicas e institucionales deben ser coherentes con la realidad argentina; lo que no se pueda verificar se marca como **«a verificar»**. |
