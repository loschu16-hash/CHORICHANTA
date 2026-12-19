# CHORICHANTA — Registro de decisiones

> Cada decisión de diseño o técnica que condiciona al resto del proyecto queda registrada acá, con su motivo y sus consecuencias. **Para cambiar una decisión se agrega una nueva entrada que la reemplace**; las viejas no se borran (así queda el historial de por qué se hizo cada cosa).
>
> Estados: **Vigente** · **Propuesta** (la tomé yo como punto de partida razonable; se puede revisar) · **Reemplazada**.

---

## D-001 · Turno diario con frecuencias múltiples — Vigente
**Origen:** decisión del usuario.
**Decisión:** cada paso de simulación es **un día**. Los sistemas no se recalculan todos los días: cada proceso declara su frecuencia (diaria, semanal, mensual, trimestral, anual o por fecha del calendario).
**Consecuencias:**
- Un mandato son unos 1.461 días. Apretar "siguiente día" 1.461 veces no es jugable, así que el control del tiempo es de **tiempo continuo con pausa**: pausa, varias velocidades, **pausa automática** cuando algo requiere una decisión y "avanzar hasta…" (el próximo evento, el lunes, fin de mes). El motor solo expone `avanzar(n días)`; la velocidad es cosa de la interfaz.
- La simulación tiene que ser rápida: objetivo **≤ 5 ms por día** en una PC media. Simular un mandato completo sin interfaz debería tardar segundos.
- En la versión web, el motor corre en un **Web Worker** para que la interfaz no se trabe al acelerar el tiempo.
- Los indicadores se **publican** con la frecuencia real (por ejemplo, el IPC es mensual y sale a mitad del mes siguiente), aunque el estado interno exista todos los días. Ver D-010.

## D-002 · Congreso: bloques + ~20 legisladores clave — Vigente
**Origen:** decisión del usuario.
**Decisión:** se modelan **las 329 bancas** individualmente (257 de Diputados y 72 del Senado), cada una con distrito, mandato (inicio y fin), partido y bloque. Unos 20 legisladores tienen un **personaje** completo (personalidad, ideología, ambiciones, relaciones, capacidad de negociación) asociado a su banca. El resto vota según su bloque, con variación individual.
**Por qué bancas individuales:** modelarlas cuesta poco y es la única forma correcta de representar la renovación por mitades (Diputados) y por tercios (Senado), la distribución por distrito y los cambios de bloque. Los personajes clave están **dentro** de esa estructura, no al lado.

## D-003 · Las 24 jurisdicciones desde el comienzo — Vigente
**Origen:** decisión del usuario.
**Decisión:** las 23 provincias y la CABA existen desde la primera versión jugable, cada una con gobierno propio, legislatura, economía, población, recursos, orientación política, calendario electoral propio y relación fiscal con la Nación.

## D-004 · Plataformas: web primero, Steam después — Vigente
**Origen:** decisión del usuario.
**Decisión:** primero una versión web funcional; después, escritorio para Steam empaquetando la misma aplicación web con **Tauri**. Móvil no condiciona el desarrollo.
**Consecuencia:** el motor no puede depender de nada exclusivo del navegador ni de Node; el guardado va detrás de una interfaz (IndexedDB en web, archivos en escritorio).

## D-005 · Tecnologías — Propuesta
| Uso | Elección |
|---|---|
| Lenguaje | TypeScript estricto |
| Entorno de desarrollo | Node.js LTS |
| Tests | Vitest |
| Validación de contenido | Zod |
| Formato de contenido | YAML |
| Interfaz (Etapa 10) | React + Vite |
| Escritorio | Electron (D-091; antes, Tauri) |

**Por qué:** es un juego de sistemas, datos e interfaz, no de gráficos en tiempo real, así que un motor de juegos (Unity, Godot) no aporta y complica iterar contenido. TypeScript da seguridad para refactorizar a medida que crece, y el mismo código corre en el navegador, en Node (tests y simulaciones masivas) y en Tauri.

## D-006 · Repositorio con workspaces — Propuesta
**Decisión:** un solo repositorio con **npm workspaces**:
- `packages/motor`: simulación pura.
- `content/`: datos del juego.
- `tools/`: herramientas de línea de comandos.
- `apps/web` y `apps/escritorio`: se crean cuando lleguen sus etapas.

**Por qué:** separa físicamente la simulación de la interfaz (TEC-01, TEC-04), y la aplicación web y la de Steam pueden compartir el mismo motor sin copiarlo.

## D-007 · El jugador es un actor más — Vigente (arquitectura)
**Decisión:** el motor no sabe quién es "el jugador". Hay **actores** (personajes e instituciones) que toman acciones a través de **una única API**. El jugador controla a un actor; la IA controla a todos los demás, **incluido el presidente** cuando el jugador juega de gobernador o legislador.
**Por qué:** es lo que hace posibles los modos de juego (MOD-01) y garantiza que los personajes autónomos (PJ-01) usen exactamente las mismas reglas, costos y controles de legalidad que el jugador. Nadie tiene atajos.

## D-008 · Una sola vía para cambiar el estado entre sistemas: los Efectos — Vigente (arquitectura)
**Decisión:** cada parte del estado tiene **un sistema dueño**, que puede actualizar su propia parte dentro de su modelo (por ejemplo, la economía recalcula precios). Cualquier cambio que cruce sistemas, o que provenga de una acción, un evento o una decisión de IA, se expresa como un **Efecto con causa** y lo aplica el resolutor de efectos.
**Por qué:** así toda consecuencia es rastreable (CON-04), el historial se arma solo (CON-03) y ningún módulo rompe a otro "desde afuera".

## D-009 · Determinismo — Vigente (arquitectura)
**Decisión:**
- Toda la aleatoriedad sale de un generador con **semilla**, dividido en **flujos por sistema** (agregar un evento no altera la economía).
- Las fechas son **números enteros de día** con un calendario propio; no se usa `Date` de JavaScript, que depende de la zona horaria.
- Misma semilla + mismas acciones = misma partida.

**Por qué:** permite reproducir bugs, balancear con miles de simulaciones y, a futuro, desafíos con semilla compartida.

## D-010 · Estado real vs. estado percibido — Vigente (arquitectura)
**Decisión:** el motor distingue entre la **realidad** simulada y la **información** que tienen los actores:
- Las estadísticas oficiales se publican con su frecuencia y su rezago reales.
- Las encuestas tienen margen de error.
- Los medios encuadran los hechos según su línea editorial.
- Un INDEC intervenido puede "dibujar" números, a costa de credibilidad.

**Por qué:** es realista (el presidente argentino decide con información parcial y tardía), da profundidad (CON-02) y le da sentido a los medios (MED-02).

## D-011 · Contenido como datos — Vigente (arquitectura)
**Decisión:** eventos, leyes, países, provincias, personajes, partidos, medios, artículos constitucionales y textos humorísticos viven en **YAML** dentro de `content/` y se validan con esquemas. Las condiciones y los efectos se escriben en un lenguaje declarativo, **sin `eval`**. Los coeficientes de los modelos (por ejemplo, la elasticidad del consumo) también son datos.
**Por qué:** agregar contenido no requiere tocar el motor, el balance se ajusta sin programar y queda abierta la puerta a mods.

## D-012 · Qué es real y qué es ficticio — Propuesta
| Real | Ficticio |
|---|---|
| Constitución Nacional, leyes, procedimientos | Personas: políticos, funcionarios, jueces, periodistas, sindicalistas |
| Instituciones (Congreso, Corte, BCRA, INDEC…) | Partidos y coaliciones (parodias de arquetipos) |
| Las 24 jurisdicciones, su geografía y su peso en bancas | Medios de comunicación y empresas |
| Países y organismos internacionales | Gobernantes extranjeros (el cargo es real, la persona es inventada) |
| Calendario, feriados, fechas institucionales | Datos económicos iniciales de cada escenario (verosímiles, no oficiales) |

**Por qué:** HUM-02 pide personajes ficticios. Además, evita atribuirle hechos inventados a gente real y permite sátira sin límites sobre arquetipos.

## D-013 · Interfaz seria, contenido satírico — Vigente
**Origen:** decisión del usuario (HUM-04). La interfaz tiene estética de herramienta de gobierno profesional; el humor está en los textos, los personajes, las noticias y los acontecimientos.

## D-014 · Idioma del código — Propuesta
- El **motor genérico** (`packages/motor/src/core`: reloj, efectos, condiciones, RNG) está en **inglés**, porque son conceptos técnicos sin nada argentino.
- El **dominio** (sistemas, contenido, claves de YAML) está en **español**: `congreso`, `coparticipacion`, `dnu`, `juicioPolitico`. Esos conceptos no tienen traducción fiel y el equipo piensa en español.
- Los textos visibles para el jugador nunca están en el código: viven en `content/`, en español rioplatense.

## D-015 · Popularidad, legitimidad y gobernabilidad son tres medidas distintas — Vigente
**Origen:** SOC-04.
- **Popularidad:** opinión de la población, por segmento y por provincia. Se mide con encuestas, que tienen error.
- **Legitimidad:** respeto por las reglas. Depende del origen electoral, del cumplimiento de fallos, de las violaciones constitucionales y del uso de facultades excepcionales.
- **Gobernabilidad:** capacidad real de gobernar. Depende del apoyo en el Congreso, del alineamiento de los gobernadores, de la cohesión del gabinete y la coalición, de los recursos fiscales y de la paz social.

Las tres se derivan del estado de la simulación; ninguna es una variable que se suba o se baje con un botón.

## D-016 · Numeración de etapas — Vigente
Se adopta la numeración de etapas del usuario (1 a 11), precedida por la **Etapa 0 (fundaciones técnicas)** y seguida por una **Etapa 12 (modos de juego y Steam)**. Los sistemas de la expansión (personajes, partidos, elecciones, medios, vida cotidiana, provincias) se ubican dentro de esas etapas según sus dependencias. Ver [03-HOJA-DE-RUTA.md](03-HOJA-DE-RUTA.md).

## D-017 · Herramienta de desarrollo antes que interfaz — Propuesta
Hasta la Etapa 10 no hay interfaz de juego (TEC-04). Para probar la simulación se usa una **CLI** (`npm run sim`) que corre días, muestra el registro de lo que pasó y permite ejecutar acciones como si fuera un actor. Es una herramienta de desarrollo, no el juego.

## D-019 · Matemática determinista entre plataformas — Vigente
**Origen:** revisión previa a la Etapa 2, aprobada por el usuario.
**Problema:** el estándar de JavaScript permite que `Math.exp`, `Math.log`, `Math.pow`, las funciones trigonométricas, `Math.sqrt` y el operador `**` den resultados levemente distintos según el motor (Chromium en Windows y la web, WebKit en macOS). La misma semilla podía producir partidas distintas.
**Decisión:** el motor usa solo `core/dmath.ts` (`dexp`, `dlog`, `dsqrt`, `dpow`, `dpowi`, `logistic`), construida con las operaciones básicas IEEE-754, que todos los motores calculan igual, más manipulación exacta de bits.
**Cómo se hace cumplir:**
- Un **test guardián** falla si alguien usa, fuera de `dmath.ts`, funciones `Math` no deterministas, `**`, `Math.random` o relojes del sistema.
- Una **huella fija** (snapshot) detecta si otra plataforma calcula distinto.

## D-020 · Escenarios como carpetas, con datos por sistema — Vigente
Cada escenario es una carpeta `content/escenarios/<id>/`:
- `indice.yaml` tiene los datos generales: fecha, semilla, parámetros y jugador.
- Cada sistema lee su propio archivo (`partidos.yaml`, `actores.yaml`, `congreso.yaml`…) y lo valida con su `esquemaEscenario`.
- Los datos **reales** que no dependen del escenario (provincias, catálogo de países, arquetipos) viven fuera de `escenarios/`.
- `npm run contenido`, además de validar los esquemas, **construye cada escenario** para detectar referencias cruzadas rotas (por ejemplo, un gobernador sin su cargo).
- Los sistemas pueden aportar actores al crear la partida (`actoresIniciales`).

## D-021 · Ideología en cinco ejes y personajes por arquetipo — Vigente
- **Ejes:** economía (Estado ↔ mercado), social (progresista ↔ conservador), institucional (decisionista ↔ republicano), federal (centralista ↔ federalista) e internacional (multipolar ↔ occidental), cada uno de −100 a 100. Los usan personajes, partidos, facciones y gobiernos extranjeros, y más adelante los medios.
- **Arquetipos:** cada personaje parte de un arquetipo (`content/actores/arquetipos.yaml`: caudillo provincial, operador político, dinosaurio, outsider mediático…) que define rasgos y objetivos, con variación individual determinista.
- **Ideología individual:** cada personaje toma la línea de su partido y su facción, más variación; cualquier valor se puede fijar a mano.
- **Opinión entre personajes:** sale de la distancia ideológica, del partido, la facción o la coalición compartidos (o de la rivalidad partidaria), y de **motivos con fecha que se desvanecen**.

## D-022 · Composición inicial del Congreso con reglas reales sobre votos ficticios — Vigente
Las 329 bancas no se escriben a mano. Se calculan aplicando las reglas reales a los porcentajes de votos ficticios de las elecciones de 2023, 2025 y 2027 del escenario:
- D'Hondt con umbral en Diputados.
- 2+1 en el Senado.
- Renovación por mitades y por tercios, con la cantidad real de bancas por distrito y año.

Los votos se dan por **región del juego** (metropolitana, bonaerense, centro, NOA, NEA, Cuyo, Patagonia) con excepciones por distrito. Los legisladores clave se sientan en una banca de su partido y distrito.
**Pendiente (⚠):** el umbral del 3 % se mide hoy sobre votos válidos; la ley lo mide sobre el padrón, que se modela en la Etapa 5.

## D-023 · IA de utilidad por el mismo circuito que el jugador — Vigente
Cada personaje que maneja la IA "piensa" una vez por semana, en su propio día:
1. Resuelve sus decisiones pendientes.
2. Evalúa las acciones que su rol le permite.

Las acciones y las opciones de decisión declaran cuánto **aportan** a cada objetivo (de −1 a 1). La utilidad es la suma de peso del objetivo × aporte, menos el riesgo legal multiplicado por la honestidad, más un ruido proporcional a la impulsividad. Actúa solo si la utilidad supera un umbral, y siempre por `previsualizar` y `actuar`, con los mismos controles de legalidad que el jugador. Una acción sin `ia.candidatos` nunca la toma la IA.

## D-024 · Encuadre jurídico de las acciones y cuatro niveles de legalidad — Vigente
Cada acción con relevancia institucional declara su **encuadre**:
- el **instrumento**: decreto, DNU, decisión administrativa, acto político o ley;
- las **materias** que toca: tributaria, penal, federal, feriados…;
- la **facultad** que ejerce: intervención federal, estado de sitio…;
- el **ministerio** que debe refrendarla.

Los controles del sistema `constitucion` leen ese encuadre y la situación institucional (si el Congreso sesiona, las emergencias vigentes, los cupos legales). El veredicto distingue cuatro niveles:
- **legal**;
- **gris**: contradice jurisprudencia o es discutible;
- **ilegal**: viola una ley;
- **inconstitucional**: viola la Constitución.

Cada hallazgo cita reglas de `content/constitucion/reglas.yaml`, y un test verifica que existan.
**Por qué:** las reglas no dependen de cada acción concreta. Un control escrito una vez (por ejemplo, "DNU en materia tributaria") vale para todas las acciones futuras con ese encuadre, incluidas las de la Etapa 4.

## D-025 · Legitimidad — Vigente
Es la legitimidad de origen (dato del escenario) menos tres cosas, cada una en su peso:
- **violaciones**: gris 3, ilegal 6, inconstitucional 12;
- **incumplimientos** de obligaciones con fecha: 4;
- **actos excepcionales** aunque sean legales: DNU 1,5, estado de sitio 6, intervención federal 8.

Cada ítem se desvanece en forma lineal en 365 días. Se recalcula todos los días. Los pesos están en `constitucion/modelo.ts` (⚠ a calibrar en la Etapa 11).

## D-026 · Gobernabilidad — Vigente (provisoria)
Es 0,45 × apoyo legislativo + 0,35 × apoyo territorial + 0,20 × cohesión del gabinete:
- **Apoyo legislativo:** bancas del oficialismo, más la mitad de las de partidos cuyo líder opina del presidente por encima de +15.
- **Apoyo territorial:** alineamiento de los gobernadores ponderado por población.
- **Cohesión del gabinete:** opinión de los ministros sobre el presidente.

⚠ Faltan dos componentes que llegan en sus etapas: los recursos fiscales (Etapa 4) y la paz social (Etapa 7). Cuando lleguen, los pesos se redistribuyen.

## D-027 · Refrendo ministerial decidido por los ministros — Vigente
Un decreto necesita el refrendo del ministro del ramo, o del Jefe de Gabinete si el ministerio está vacante. Un DNU necesita el de todo el Gabinete (CN arts. 99 inc. 3 y 100). Cada ministro que maneja la IA firma si:

0,8 × lealtad + 0,6 × su opinión del presidente + 0,2 − 1,5 × riesgo legal × honestidad > 0

Es determinista, para que una negativa siempre tenga explicación. **Sin refrendo, el decreto queda registrado pero sin eficacia:** la medida no se aplica, la negativa queda en la memoria y el presidente lo toma a mal. Se puede remover al ministro y volver a intentar.

## D-028 · Acefalía: mecanismo ahora, disparadores después — Vigente
El sistema `ejecutivo` escucha la señal `ejecutivo.vacancia` y aplica la línea sucesoria: vicepresidente → presidente provisional del Senado → presidente de Diputados → presidente de la Corte (CN art. 88, Ley 20.972). Desde el presidente provisional en adelante, el sucesor es **interino** hasta que decida la Asamblea Legislativa.

Hoy ningún hecho del juego emite esa señal. La renuncia **aceptada por el Congreso** (CN art. 75 inc. 21) llega en la Etapa 5, y la destitución por juicio político en las Etapas 5 y 6. No se implementó una "renuncia" que el Congreso no pueda tratar.

## D-018 · Escenario principal — Propuesta
El escenario por defecto arranca con la **asunción presidencial del 10 de diciembre de 2027**, sobre el calendario real (días de la semana, feriados, elecciones de 2029 y 2031). Los datos de partida son verosímiles pero ficticios (D-012). Otros escenarios ("crisis nacional", "historia alternativa") definen su propia fecha y su propio estado inicial.

## D-029 · Modelo macroeconómico diario con relaciones explícitas — Vigente (provisoria)
**Origen:** Etapa 4A (ECO-01, ECO-02, TMP-02).
**Decisión:** el sistema `economia` recalcula la economía real **todos los días** con una función pura (`economia/modelo.ts → pasoDiario`). Cada variable se mueve una fracción diaria ("velocidad") hacia un objetivo que depende de otras variables, así los shocks se propagan con rezagos y no a saltos. El orden de cada día es fijo: términos de intercambio → confianza → tasa real → tipos de cambio y brecha → inflación → expectativas → sector externo y reservas → dinero → demanda → actividad → salarios → desempleo → pobreza → riesgo país → PBI.
- **Política:** la tasa del BCRA, el ritmo de devaluación (crawl) y el cepo son estado del modelo; en la 4A los fija el escenario y en la 4D los cambian acciones con encuadre jurídico.
- **Puentes con la política:** la confianza lee la **legitimidad** (D-025) y la **gobernabilidad** (D-026). Una crisis institucional se traduce en más brecha, más riesgo país, menos inversión y menos reservas, sin código especial.
- **Homogeneidad:** en la ecuación de inflación, el peso de las expectativas y el del crawl suman 1 (lo valida el esquema), así que a largo plazo la inflación converge al ritmo de devaluación y una devaluación más rápida solo da competitividad transitoria (ECO-03).
- **Elasticidades locales:** las respuestas se miden contra el punto de partida del escenario (`base`), y los índices valen 100 al inicio.
- **Entradas desde afuera:** los demás sistemas y los eventos empujan a la economía con **factores** registrados (`economia.presionInflacionaria`, `economia.impulsoConsumo`, `economia.emision`, `economia.flujoFinanciero`…), nunca escribiendo sus variables (D-008). El aguinaldo ya usa este mecanismo.
- **Coeficientes:** viven en `content/economia/calibracion.yaml`, con `estado: a_calibrar` (D-011). El esquema exige todos los coeficientes, velocidades en (0, 1] y participaciones del PBI que sumen 1.
- **Topes:** el efecto de las reservas sobre la confianza satura en ±8 puntos y el riesgo país tiene un piso de 250 pb. Sin topes, la primera calibración generaba un círculo virtuoso explosivo (reservas → confianza → riesgo país → más reservas) que llevaba las reservas a 110.000 MUSD y el riesgo país a 78 pb en cuatro años.
**⚠ Provisoria:** sin deuda pública ni resultado fiscal (llegan en la 4B), las reservas tienden a acumularse porque falta el pago de los vencimientos (la 4B agregó los intereses en dólares; las amortizaciones llegan en la 4C). La calibración se revisa en la 4C y en la Etapa 11.

## D-030 · Estadísticas oficiales: medición por período y publicación con rezago — Vigente
**Origen:** Etapa 4A (D-010).
**Decisión:** el sistema `informacion` separa lo que pasa de lo que se sabe:
- **Medición:** cada indicador (IPC, ICA, EMAE, IPI, salarios, desocupación, PBI, pobreza) se mide durante su período, sea mes, trimestre o semestre. Puede tomar el valor de fin de período, el promedio o la suma. Publica la variación contra el período anterior y, cuando hay un año medido, la interanual.
- **Publicación:** sale el **n-ésimo día hábil** del mes que corresponde según el calendario de difusión del INDEC (`content/informacion/indicadores.yaml`, con fuentes). Por ejemplo, el IPC sale el 10.º día hábil del mes siguiente, lo que reproduce el 15/7/2026 y el 15/1/2027 reales. El rezago mínimo es de un mes.
- **Quién ve qué:** las expectativas de inflación siguen al **IPC publicado**, no a la inflación real, y la CLI de juego solo muestra lo publicado y los mercados diarios.
- **Cada publicación deja rastro:** un hecho `estadistica_publicada` en la memoria y la señal `informacion.publicacion`.
- **Datos iniciales:** los del escenario (`informacion.yaml`) son ficticios. Los que tienen fecha posterior al inicio se publican en su día.
**Abre la puerta a:** un INDEC intervenido que "dibuje" los números (alterar la publicación, no la medición) y encuestas con error (Etapa 7).
**⚠ A verificar:** las reglas de día hábil son aproximaciones. Las fechas reales varían unos días por mes, y el IPI varía mucho entre meses.

## D-031 · Tesoro, coparticipación diaria y componente fiscal de la gobernabilidad — Vigente (provisoria)
**Origen:** Etapa 4B (ECO-01, ECO-05, FED-02, FED-04). Revisa D-026.
**Decisión:** el sistema `fiscal` lleva las cuentas del Tesoro todos los días, en la fase `provincias`, después de la economía:
- **Recaudación por tributo:** IVA, Ganancias, débitos y créditos, seguridad social y otros, más derechos de exportación e importación. Cada uno depende de la variable de la economía que le corresponde. Las elasticidades al ciclo se aplican sobre la brecha de producto y no sobre la tendencia, así la presión tributaria no deriva con el crecimiento. La inflación licúa la recaudación real (efecto Olivera-Tanzi).
- **Gasto por partida, con su regla de actualización:**
  - las jubilaciones y los programas sociales se actualizan cada mes por el **IPC publicado** (D-010);
  - los salarios públicos siguen a los privados;
  - los subsidios energéticos siguen al dólar y suben en invierno;
  - el resto mantiene su valor real.
- **Resultado y financiamiento:** del resultado primario se restan los intereses (el stock de deuda llega en la 4C) y queda el financiero. El déficit se cubre con emisión, según la política, o con deuda en pesos.
- **Coparticipación (Ley 23.548):** cada día se reparte la masa coparticipable con los porcentajes verificados de los arts. 3 y 4: 42,34 % a la Nación, 54,66 % a las provincias, 2 % de recupero y 1 % al Fondo ATN. La CABA y Tierra del Fuego cobran de la parte de la Nación (⚠ a verificar). La fracción coparticipable de cada tributo resume las asignaciones específicas previas (⚠ simplificación).
- **Provincias:** cada una lleva cuentas simples (coparticipación, recursos propios, gasto y caja). Una provincia con caja negativa o déficit en el último mes queda en **desequilibrio financiero**, y su gobernador tiene más motivos para reclamar fondos.
- **Ida y vuelta con la economía:** el gasto real mueve la demanda pública, la emisión para el Tesoro suma al excedente de pesos, los intereses en dólares salen de las reservas y el resultado primario pesa en el riesgo país.
- **Gobernabilidad (revisa D-026):** se suma la **capacidad fiscal**, que depende del resultado primario, de la emisión y del saldo del Fondo ATN. Los pesos pasan a ser 0,40 legislativo + 0,30 territorial + 0,15 gabinete + 0,15 fiscal; si el sistema fiscal no existe, los otros tres se reescalan. Falta la paz social (Etapa 7).
- **Partidas que se suman a mitad de juego:** el primer día, el Tesoro **se ancla** a los precios y salarios vigentes, así una partida guardada en la 4A no arranca con montos de 2027.
**⚠ Provisoria:** sin presupuesto (4C), el gasto real queda constante y el superávit primario crece con la economía (de 0,4 % a 2 % del PBI en cuatro años sin intervención).

## D-032 · ATN: herramienta legal de negociación con un control de finalidad — Vigente
**Origen:** Etapa 4B (FED-04, Ley 23.548 art. 5).
**Decisión:** `fiscal.asignar_atn` (presidente) transfiere dinero del Fondo ATN a una provincia.
- **Requisitos:** debe haber ministro del Interior en funciones, porque es quien los asigna, y saldo suficiente en el fondo.
- **Encuadre:** decisión administrativa, facultad `atn`, ministerio del Interior.
- **Control `constitucion.atn_finalidad` (regla L-23548-5):** es **legal** si la provincia está en desequilibrio financiero y **gris** si no, porque la ley destina el fondo a emergencias y desequilibrios. Lo gris pide aceptar el riesgo y queda como violación.
- **Efectos:** el alineamiento provincial y la relación del gobernador con el presidente suben en proporción al monto respecto de su coparticipación mensual. Queda un hecho `atn` en la memoria.
**Por qué gris y no ilegal:** el uso político de los ATN es una práctica extendida y discutida, no una violación clara de la ley.

## D-033 · Deuda pública por instrumento, con refinanciación según el mercado — Vigente (provisoria)
**Origen:** Etapa 4C (ECO-01, CN art. 75 inc. 7, Ley 24.156 art. 60).
**Decisión:** la deuda es una lista de instrumentos del escenario. Cada uno tiene moneda, acreedor (privados, FMI, organismos, sector público), capital, tasa y fechas de pago.
- **En pesos:** los intereses **se capitalizan** y los vencimientos se renuevan. Las letras siguen a la tasa del BCRA, así que una tasa alta engorda la deuda ("bola de nieve") y no el resultado base caja. El déficit en pesos se financia emitiendo más letras; el superávit las rescata.
- **En dólares:**
  - los intereses se devengan cada día (cuentan en el resultado financiero) y se pagan en sus fechas junto con la amortización;
  - de la amortización se refinancia una parte: los **privados**, según el riesgo país (nada por encima del umbral de acceso, todo en el piso) y dentro de la autorización de la ley de presupuesto; el **FMI** y los **organismos**, según la calibración;
  - lo que se refinancia con privados cuesta una tasa base más el riesgo país;
  - el resto se paga con **reservas** del BCRA, que bajan el día del vencimiento.
- **Default:** si las reservas no alcanzan para un pago, ese instrumento entra en default y acumula atrasos. Queda un hecho en la memoria, la confianza baja 25 puntos hasta que haya una reestructuración (4D) y el riesgo país no baja de 3.000 puntos.
- **Conexiones:** la deuda sobre el PBI pesa en el riesgo país.
- **Indicadores fiscales suavizados:** el resultado, la presión tributaria, la emisión y el gasto real son **promedios móviles** (90 y 30 días), no el flujo de un día anualizado. Pagar de golpe la deuda flotante disparaba el riesgo país de 322 a 3.213 puntos en un trimestre.
**⚠ Limitaciones:**
- La autorización del art. 60 limita solo la deuda nueva en dólares con privados; la emisión de letras en pesos no tiene tope.
- El FMI refinancia todo mientras dure el programa (supuesto del escenario); el acuerdo nuevo con ley (L-27612) llega en la 4D.
- Sin ninguna acción del jugador, la deuda en dólares drena las reservas hacia el final del mandato: es la tensión que la 4D le da para manejar.

## D-034 · Presupuesto: prórroga, crédito como límite y modificaciones — Vigente
**Origen:** Etapa 4C (ECO-05, CN art. 75 inc. 8, Ley 24.156 arts. 26, 27, 29 y 37, verificados en el texto vigente).
**Decisión:** el sistema `presupuesto` tiene la ley vigente, con créditos anuales por partida y autorización de deuda, el proyecto del año próximo y las modificaciones.
- **Proyecto (art. 26):** se envía antes del 15/9 con `presupuesto.presentar_proyecto`, que calcula los créditos con la inflación que proyecte el Gobierno. No enviarlo es un incumplimiento que baja la legitimidad.
- **Prórroga (art. 27):** sin ley aprobada, al empezar el año rige el presupuesto anterior. Como el Congreso no trata proyectos hasta la Etapa 5, hoy **todos los años arrancan con prórroga**, que es la situación real de un gobierno sin mayoría. El Ejecutivo incluye los créditos de **continuidad** (jubilaciones, programas sociales y salarios) al ritmo de gasto; el resto queda con su crédito nominal, la "licuadora".
- **Ejecución (art. 29):** el crédito es el límite. Lo que no tiene crédito no se paga y queda como **deuda flotante**: el gasto real cae, la economía lo siente y la capacidad fiscal baja. La deuda flotante se paga primero cuando vuelve a haber crédito. El servicio de la deuda se paga siempre (art. 27).
- **Modificaciones (art. 37):**
  - la reestructuración dentro del total requiere Jefe de Gabinete; el control L-24156-37 la declara **legal** hasta el 5 % del total en el año e **ilegal** por encima;
  - la ampliación del total es del Congreso, y por DNU pasa por el refrendo de todo el Gabinete y los controles de la Etapa 3 (legal en receso; gris con el Congreso sesionando si ninguna emergencia cubre la materia presupuestaria).
**⚠ No modelado:** los ajustes de detalle del art. 27 y el tope del 15 % por finalidad del art. 37.

## D-035 · Herramientas de política económica con encuadre jurídico — Vigente (provisoria)
**Origen:** Etapa 4D (ECO-03, INS-10, TRB-04).
**Decisión:** el jugador tiene nueve herramientas reales. Cada una cambia un instrumento del modelo; lo que pasa después lo calcula la simulación.
- **Política monetaria y cambiaria:** fijar la tasa, fijar el ritmo de devaluación, devaluar de un salto y poner o levantar el cepo.
  - El BCRA es autárquico (Ley 24.144 art. 4). Sus autoridades no son personajes todavía, así que estas acciones representan **lo que el Gobierno acuerda con un Directorio que acompaña** (⚠ supuesto). El control `autarquia_bcra` lo dice en cada veredicto.
  - Bajo el cepo se acumula una **demanda de dólares reprimida** que crece con la brecha, hasta cuatro meses de importaciones normales. Al levantar el cepo sale en los meses siguientes; el escenario arranca con 15.000 MUSD.
- **Retenciones por decreto (control nuevo):** son tributos y requieren ley (CN arts. 4 y 75 inc. 1; "Camaronera Patagónica", 2014). Con una emergencia económica vigente que delegue facultades (CN art. 76) son **grises**; sin ella, **inconstitucionales**. Bajan lo que cobra el exportador y frenan las exportaciones.
- **Un impuesto por DNU:** lo juzga el control de la Etapa 3: es **inconstitucional** (CN art. 99 inc. 3).
- **Emisión para el Tesoro (control nuevo):** es **ilegal**. La Ley 27.833 (B.O. 9/12/2026) derogó los adelantos transitorios de la Carta Orgánica (⚠ texto oficial no leído; fuentes periodísticas y nota de derogación).
- **Programa con el FMI (control nuevo):** sin ley, **ilegal** (Ley 27.612 art. 2). La vía por ley espera al Congreso (Etapa 5). Si se aplica, el desembolso entra a las reservas, sube la deuda con el Fondo y mejora la confianza por un año.
- **Reestructurar la deuda en default:** los atrasos se capitalizan, los privados absorben una quita, los vencimientos se estiran quince años y termina el golpe del default. Una quita grande deja un costo de confianza por dos años.
- **Todo pasa por el refrendo ministerial (D-027):** con el Gabinete del escenario, el DNU con el FMI y el DNU tributario **no consiguen las firmas** y quedan sin eficacia. Para usar herramientas ilegales, el presidente primero tiene que cambiar a los ministros honestos.
**Fuera de la 4D:** la expropiación (CN-017) llega con los sectores productivos (4E).

## D-036 · Sectores, bancos y comercio por socio: desagregar sin contradecir — Vigente (provisoria)
**Origen:** Etapa 4E (ECO-04, FED-02, EXT-02).
**Decisión:** el sistema `sectores` desagrega la economía y la conecta con el resto, sin duplicar el modelo macro.
- **Sectores** (agro, energía y minería, industria, construcción, comercio y servicios):
  - cada uno tiene un índice crudo que depende del ciclo, del tipo de cambio real, de los términos de intercambio, de la tasa real, del crédito y del cepo;
  - los índices se **escalan para que su promedio ponderado sea el EMAE**: los sectores explican la actividad, no la contradicen;
  - el empleo sectorial reparte el empleo total.
- **Regiones:** cada una cobra sus recursos propios según su mezcla sectorial, con más peso de los recursos naturales (regalías, CN art. 124). Así, la Patagonia y Cuyo dependen del petróleo y la minería, y el centro del agro.
- **Bancos:**
  - los depósitos en pesos siguen a la tasa real, a la expectativa de inflación y a la confianza;
  - los depósitos en dólares crecen con confianza alta y se retiran con confianza baja. Por debajo de un umbral hay **corrida bancaria**, que queda como hecho y señal;
  - sus encajes están en las reservas del BCRA, así que un retiro se lleva reservas;
  - el crédito sigue a los depósitos, a la tasa y a la confianza, y empuja el consumo y la inversión.
- **Comercio por socio:** las exportaciones se reparten por país, y **mejorar la relación con un socio sube lo que se le vende**. Es el primer puente económico con el sistema `exterior`, que cobra vida en la Etapa 8.
- **Empresas estratégicas (ficticias) y expropiación:** expropiar por decreto es inconstitucional (CN-017, control de la Etapa 3) y pasa por el refrendo. Si se aplica, la empresa pasa al Estado, la confianza cae dos años y se enfría la relación con el país del accionista. Por ley, cuando exista el Congreso.
- **Lectura entre sistemas:** la economía y el Tesoro leen los valores del día anterior, porque `sectores` corre después en el día.
**⚠ No modelado:**
- la indemnización previa de la expropiación y los juicios: llegan con la Justicia (Etapa 6);
- la gestión estatal de las empresas expropiadas;
- el crédito en dólares y los bancos uno por uno.

## D-037 · Corrección de D-033: sin intervención no hay default — Vigente
**Origen:** cierre de la Etapa 4. Reemplaza la última limitación de D-033.
**Qué cambia:** D-033 decía que, sin ninguna acción del jugador, la deuda en dólares drenaba las reservas hacia el final del mandato. Esa simulación es **anterior** al suavizado de los indicadores fiscales de la misma sub-etapa. Con el modelo vigente, en las semillas probadas no hay default: la prórroga del presupuesto congela el gasto discrecional, genera un superávit primario del 5–6 % del PBI hecho de cuentas impagas, y las reservas suben.
**Consecuencia:** el riesgo del escenario no es el default sino la **deuda flotante**: proveedores, transferencias y obra pública sin pagar, que bajan la capacidad fiscal. La tensión de las reservas aparece si el jugador amplía el gasto o levanta el cepo sin respaldo.

## D-038 · Formación de las leyes: un proyecto es una medida que ya existe — Vigente
**Origen:** Etapa 5A (INS-03, INS-05, LEG-03, TRB-04; CN arts. 52, 64, 77–82 leídos en el texto oficial).
**Decisión:** el Congreso no vota proyectos "de cartón". Cada proyecto de ley es una **acción que ya existe en el juego** (el acuerdo con el FMI, las retenciones, un impuesto, una expropiación, el presupuesto) presentada con `instrumento: 'ley'`.
- **Presentación:** la acción devuelve, en vez del decreto, un efecto `presentar_proyecto` con la acción, sus parámetros y su encuadre (helper `legislar`). Las restricciones de procedimiento están en `disponible`:
  - cámara de origen obligatoria: tributos por Diputados (CN-052), presupuesto por Diputados (L-24156-26), coparticipación por el Senado (CN-075-2);
  - no se presenta dos veces el mismo proyecto, ni se repite en el año uno desechado (CN-081).
- **Trámite:** comisión de giro → dictamen → Orden del Día con plazo de observaciones → sesión semanal de cada Cámara → revisora → sanción → diez días útiles para promulgar; si el Ejecutivo no lo hace, la promulgación es tácita (CN-080).
- **Mayorías:** simple (más de la mitad de los votos emitidos, ⚠ reglamento) o absoluta del total de miembros para el régimen electoral, los partidos y la coparticipación (CN-077, CN-075-2). Sin quórum (CN-064) no se vota.
- **Sesiones:** ordinarias del 1/3 al 30/11; en el receso, solo los proyectos del temario de las **extraordinarias** que convoca el presidente (CN art. 99 inc. 9).
- **Aplicación:** al promulgarse, el Congreso emite la señal `congreso.leyPromulgada`. El sistema dueño de la medida la aplica con sus propios permisos (helper `alPromulgarse`, D-008). Si el mundo cambió (por ejemplo, la empresa ya fue estatizada), la ley queda registrada **sin efecto** y la partida sigue.
- **Las leyes no son actos excepcionales:** a diferencia del DNU, no bajan la legitimidad (D-025).
**Por qué así:** el mismo encuadre jurídico de la Etapa 3 (D-024) juzga las dos vías. El jugador elige entre la vía rápida e irregular (decreto o DNU, que pasa por el refrendo) y la vía lenta y legal (ley, que pasa por el Congreso).
**⚠ No modelado todavía:** el veto, las modificaciones de la revisora (art. 81) y el tratamiento sobre tablas (5B), y los proyectos de los legisladores (5C).

## D-039 · Cómo vota el Congreso: bloques, bancas y legisladores clave — Vigente (provisoria)
**Origen:** Etapa 5A (INS-04, LEG-01, LEG-02, D-002, D-023).
**Decisión:** se vota banca por banca.
- **Posición de cada bloque:** una utilidad que suma tres cosas, con pesos de `content/congreso/calibracion.yaml` (⚠ a calibrar):
  - la **afinidad** de la ideología del partido con la orientación del proyecto, en los ejes que el proyecto declara (de −1 a 1);
  - la **opinión del líder del partido sobre el autor**;
  - la pertenencia al **campo del autor** (su partido y su coalición).
  Por encima de un umbral, el bloque apoya; por debajo, rechaza; en el medio, da libertad de acción. Muy en contra, **niega el quórum**; si el quórum se consigue igual, entra a votar en contra.
- **Cada banca sin personaje** vota según la utilidad de su bloque más una variación individual, más grande cuanto menos cohesionado está el partido. Cerca de cero se abstiene, y una pequeña fracción falta sin motivo político.
- **Los legisladores clave** (personajes) votan con la acción `congreso.votar`, igual que lo haría un jugador (D-007):
  - la IA elige con la utilidad de D-023, a partir de la ideología, la línea del bloque y la opinión sobre el autor;
  - si un legislador clave vota sí, rompe la negativa al quórum de su bloque;
  - un jugador que no anunció su voto figura ausente.
- **Comisiones:** se integran en proporción a los bloques (D'Hondt sobre las bancas, ⚠ los reglamentos dicen "proporcional"). El dictamen necesita la mayoría de los miembros (⚠). Sin dictamen, la comisión vuelve a considerarlo a los 30 días.
- **Desempate:** en el Senado, el vicepresidente (CN art. 57); en Diputados, su presidente, que no vota salvo empate (⚠ reglamento).
**⚠ Limitación conocida:** sin negociación (5C), un proyecto trabado en comisión solo cambia de suerte por la variación aleatoria de cada nueva consideración o por cambios de opinión. La 5C trae las herramientas para conseguir apoyos.

## D-040 · Extraordinarias: el Congreso sesiona y los DNU se juzgan con eso — Vigente
**Origen:** Etapa 5A. Completa la nota de la Etapa 3 en `constitucion/controles.ts`.
**Decisión:** `congresoSesionando` es verdadero en las sesiones ordinarias **y** mientras rijan extraordinarias. Así:
- convocar al Congreso cambia el veredicto de un DNU de "legal por receso" a "gris" (JUR-VERROCCHI);
- también cambia el de la intervención federal y el del estado de sitio por decreto.
Convocar extraordinarias es una acción del presidente con temario y fecha de cierre (como tarde, el 28 o 29 de febrero). Convocar de nuevo suma proyectos al temario.
**Además (presupuesto):** el proyecto de presupuesto del año ya no se borra con la prórroga del 1/1. Si el Congreso lo aprueba durante el año, reemplaza la prórroga desde ese día (L-24156-27).
**⚠ No modelado:**
- el refrendo de los decretos de convocatoria y de promulgación (CN art. 100);
- el "año" del art. 81, que se cuenta como año calendario (⚠ a verificar si es el año parlamentario, de marzo a febrero);
- las bancas no vencen hasta que la 5E traiga las elecciones: hasta entonces, los mandatos se extienden.

## D-041 · Veto e insistencia: el proyecto vuelve a origen y se vota por sí o por no — Vigente
**Origen:** Etapa 5B (CN arts. 80 y 83, verificados en Infoleg).
**Decisión:**
- El presidente veta con la acción `congreso.vetar` mientras corre el plazo de diez días útiles. El proyecto vuelve a la Cámara de origen.
- La insistencia necesita dos tercios de los votos en cada Cámara, en votación nominal por sí o por no: nadie se abstiene. Un jugador legislador que anuncia abstención figura ausente.
- Si una Cámara no llega a los dos tercios, el proyecto queda desechado y no se repite en el año (art. 83, con la misma marca que el art. 81). Si las dos insisten, vuelve al Ejecutivo y ya no hay un segundo veto.
- Al votar la insistencia, cada bloque pesa el proyecto como siempre (D-039), y el campo del presidente paga además el costo de desafiarlo: se le resta el peso del oficialismo.
- **Sobre tablas:** un legislador de la Cámara pide tratar sin dictamen un proyecto que está en comisión. En la próxima sesión se vota la moción por dos tercios (⚠ reglamentos) y, si pasa, el proyecto se vota en el acto.
**⚠ No modelado:**
- el veto parcial y las modificaciones de la revisora (art. 81), que pasan a la 5C: hoy cada proyecto es una sola medida indivisible;
- la nueva comisión que estudia las objeciones: el proyecto vetado va al recinto después del plazo de estudio;
- el refrendo del decreto de veto;
- un presidente controlado por la IA que vete.

## D-042 · Control de los decretos: se vota su rechazo, y el silencio los deja vigentes — Vigente
**Origen:** Etapa 5B (Ley 26.122, texto de 2006 verificado; CN art. 75 incs. 29 y 31, art. 99 inc. 20).
**Decisión:** los decretos que el Congreso revisa entran como proyectos de tipo `control` (`CB-<norma>`):
- **Cuáles:** cada DNU con eficacia (con todos los refrendos), y el estado de sitio y la intervención federal decretados en el receso. Un decreto sin refrendo no tiene eficacia y no va al Congreso.
- **La Bicameral:** 8 diputados y 8 senadores en proporción a los bloques. Dictamina en el receso también, con 9 firmas, dentro de los diez días hábiles; sin dictamen, las Cámaras lo tratan de oficio (art. 20).
- **Las Cámaras:** cada una se pronuncia por separado, al principio de su sesión y fuera del cupo de proyectos (arts. 21 y 22). Lo que se vota es el **rechazo**: los bloques afines al firmante votan en contra y, si están muy en contra, niegan el quórum. Para decidir hace falta la mayoría absoluta de los presentes, abstenciones incluidas (art. 23). Sin mayoría para ninguna de las dos posturas, esa Cámara lo vuelve a tratar a los 30 días, sin frenar a la otra.
- **Resultado:** una aprobación lo ratifica. Solo el rechazo de las dos Cámaras lo deroga (art. 24): la norma deja de estar vigente y terminan la intervención o el estado de sitio que sigan en curso. Lo que ya se aplicó queda (derechos adquiridos).
- **Intervención del receso:** el decreto convoca a extraordinarias hasta el último día de febrero, con el control en el temario (art. 99 inc. 20). El estado de sitio del receso espera a las ordinarias, salvo que el presidente lo incluya en una convocatoria.
- **Ideología:** para cada bloque, el decreto pesa por lo excepcional del instrumento (`control.base`, ⚠ a calibrar) más la orientación de la medida, si la tiene.
**Interpretación:** la Constitución dice que el Congreso "aprueba o suspende" el estado de sitio y "aprueba o revoca" la intervención del receso, sin fijar el trámite. Se usa el de la Ley 26.122 (rechazo de ambas Cámaras) porque es el único reglado y porque el art. 82 exige la voluntad expresa de cada Cámara. ⚠ A revisar si la Justicia (Etapa 6) necesita otra lectura.
**⚠ No modelado:**
- la remisión del Jefe de Gabinete, que se supone el mismo día del decreto;
- los decretos delegados y de promulgación parcial;
- el costo político de una derogación, más allá del hecho registrado: llega con la negociación (5C);
- un control que sigue abierto después de que la medida terminó (sitio vencido o intervención finalizada): no tiene efecto, pero sigue en el temario.

## D-043 · Negociación de apoyos: los gobernadores pesan sobre sus legisladores — Vigente (provisoria)
**Origen:** Etapa 5C1. Completa D-039.
**Decisión:**
- **Línea provincial:** en el recinto, cada banca del partido del gobernador de su provincia suma a la utilidad de su bloque `gobernador × opinión del gobernador sobre el autor` (⚠ 0,25 a calibrar). En las comisiones y en la Bicameral, cuyos miembros son anónimos, cada bloque suma el promedio de esa línea sobre sus bancas de la Cámara. Una provincia intervenida no tiene gobernador que pese.
- **Así, lo que ya existía mueve votos:** los ATN (`fiscal.asignar_atn`) y las reuniones con gobernadores cambian la opinión del gobernador y, por ella, el voto de sus legisladores. No hay un botón de "comprar votos" (TRB-04).
- **Pedir apoyo** (`ejecutivo.pedir_apoyo`, un turno de agenda) a un gobernador o a un legislador clave, para un proyecto en trámite:
  - Se le pueden ofrecer ATN a la provincia del gobernador. Se pagan solo si acepta y pasan por el mismo control de L-23548-5: fuera de un desequilibrio financiero, es gris.
  - Decide el interesado: su IA (D-023) pesa su ideología frente al proyecto, los fondos para su provincia (lo ofrecido contra su coparticipación mensual), su relación con el presidente y el costo interno de apoyar a un gobierno de otro partido. Si es jugador, decide él.
  - El gobernador que acepta compromete a sus legisladores, que suman `compromiso` en lugar de su opinión (⚠ 0,6 a calibrar), y cuentan para el quórum aunque su bloque lo niegue. El legislador que acepta anuncia su voto a favor.
**⚠ No modelado:**
- el incumplimiento: un compromiso siempre se honra;
- las obras y los cargos como moneda de cambio (los cargos necesitan el consentimiento de la Cámara, CN-072, que llega en la 5C3);
- que los legisladores clave sigan a su gobernador: deciden con su propia IA.

## D-044 · Iniciativa de los legisladores y del presidente de la IA — Vigente (provisoria)
**Origen:** Etapa 5C2. Completa D-038 (un proyecto es una medida que ya existe).
**Decisión:**
- **Quién presenta qué:** las acciones de las medidas que se pueden legislar (impuestos, retenciones y expropiaciones) admiten también a los diputados y senadores, solo por ley y en su propia Cámara. Los impuestos y las retenciones los inicia Diputados (CN-052). El acuerdo con el FMI y el presupuesto siguen siendo del Ejecutivo.
- **Iniciativa de la IA:** cada legislador clave de la IA considera, cuando piensa, presentar un proyecto acorde a sus ideas (afinidad positiva con su orientación). Su utilidad suma ideología, imagen y peso en el partido, como toda acción de la IA (D-023). Como mucho presenta `iniciativa.proyectos_por_anio` proyectos propios por año (⚠ 1, a calibrar; 0 apaga la iniciativa, y así prueban el trámite los tests de las etapas anteriores).
- **Presidente de la IA:** pesa cada ley sancionada (su ideología contra la de la ley, si el autor es de su campo, el conflicto con el Congreso) y la veta si le conviene. No la promulga expresamente: si no veta, rige la promulgación tácita.
- **Costo de una derogación:** el decreto que rechazan las dos Cámaras deja un acto excepcional de peso 3 (⚠ a calibrar), que baja la legitimidad como los demás (D-025).
**⚠ No modelado:** los proyectos que no son una medida del juego (declaraciones, pedidos de informes); la agenda legislativa propia de un presidente de la IA; que un legislador presente proyectos para negociar o para la tribuna, sin creer en ellos.

## D-045 · Un proyecto es una lista de medidas: ómnibus, enmiendas y veto parcial — Vigente (provisoria)
**Origen:** Etapa 5C3. Extiende D-038 y corrige D-044.
**Decisión:**
- **Partes:** cada proyecto tiene una o más medidas que ya existen en el juego, y cada una se aplica por separado al promulgarse. La afinidad de un bloque con el proyecto es el promedio de sus medidas: por eso lo popular arrastra a lo impopular.
- **Enmiendas:** si el texto no junta mayoría en la comisión, esta vota una versión con cambios. En una ómnibus saca las medidas que rechaza la mayoría de las bancas. Si no hay ninguna para sacar, modera las que tienen versión moderada (impuestos, retenciones y FMI: la mitad del cambio), que pesa `enmiendas.intensidad_moderada` en lo ideológico (⚠ 0,5, a calibrar).
- **Vuelta a origen (art. 81):** solo por cambios de la revisora. Se elige entre los dos textos: pesa la diferencia ideológica, y el campo del autor defiende el original. Si ningún texto junta la mayoría absoluta de los presentes, se vuelve a votar a los 30 días. Si la revisora cambió por dos tercios y origen no los reúne, quedan los cambios.
- **Veto parcial (art. 80):** cada medida de una ómnibus tiene autonomía normativa; una ley de una sola medida no se puede vetar en parte. El decreto necesita el refrendo de todos los ministros (art. 100 inc. 13) y pasa por la Bicameral.
- **Qué es "el mismo proyecto" (art. 81):** la misma medida en el mismo sentido (suba o baja), o la misma combinación de medidas. Dos autores distintos pueden tener proyectos iguales en trámite; nadie repite el propio.
**⚠ No modelado:** enmiendas en el recinto; enmiendas al presupuesto; que las partes de una ómnibus dependan entre sí; qué pasa con lo ya promulgado si la Bicameral y las dos Cámaras derogan una promulgación parcial (hoy queda, como derecho adquirido).

## D-046 · Ley-convenio de coparticipación y legisladores en el Gobierno — Vigente (provisoria)
**Origen:** Etapa 5C4 (CN arts. 72, 75 inc. 2 y 105, verificados en Infoleg).
**Decisión, coparticipación:**
- **Qué se negocia:** el porcentaje de la Nación y cuánto del reparto entre provincias pasa de los coeficientes actuales a la proporción de habitantes. El recupero del nivel relativo (2 %), el Fondo ATN (1 %) y lo que se paga a la CABA y a Tierra del Fuego no cambian.
- **Tres pasos:** los gobernadores firman el acuerdo; la ley empieza en el Senado, con mayoría absoluta del total en las dos Cámaras, y nadie puede enmendarla ni meterla en una ómnibus; después la aprueban las provincias. Hasta la última, sigue la Ley 23.548.
- **Quién decide:** cada gobernador, por lo que gana o pierde su provincia, su relación con el presidente y su partido (⚠ pesos a calibrar). El que firmó compromete a sus legisladores; el que no firmó los vuelve en contra.
- **Interpretación ⚠:** "sobre la base de acuerdos" se lee como la firma de más de la mitad de las provincias; "será aprobada por las provincias", como la aprobación de las 23. La CABA cobra, pero no se le pide aprobación, porque el texto dice "provincias".
**Decisión, consentimiento:** el presidente lo pide, la Cámara del legislador lo vota por mayoría simple (⚠ reglamentos) sin pasar por comisión, y recién entonces se le puede ofrecer el cargo. Las Cámaras suelen darlo (`consentimiento.cortesia`, ⚠ a calibrar). Si asume, la banca queda para el siguiente de la lista de su partido. Quien preside una Cámara no puede irse.
**⚠ No modelado:** la legislatura provincial (decide el gobernador por ella); una provincia intervenida, que no puede firmar ni aprobar; competencias que se transfieren con los recursos; el organismo fiscal federal; que el legislador vuelva a su banca al dejar el ministerio.

## D-047 · Vida interna de los partidos: cohesión, internas, bloques y coaliciones — Vigente (provisoria)
**Origen:** Etapa 5C5 (PAR-01). Completa D-039: quién conduce y con qué ideas vota cada bloque ya no es fijo.
**Decisión:**
- **Cohesión:** cada mes se acerca un 10 % a su objetivo, que es la del partido en el escenario más 0,3 por la opinión que los jefes de las otras facciones tienen del líder, según su peso. Menos cohesión, más votos sueltos (D-039).
- **Internas:** el jefe de una facción desafía al líder y a los 60 días se vota. Cada facción pesa lo que pesa en el partido: la del candidato lo sigue en un 90 % y las demás se inclinan según a quién prefiera su jefe. Si gana el desafiante, es el nuevo líder y el partido gira un 30 % hacia las ideas de su facción. El ganador gana peso interno, el perdedor queda resentido y la cohesión baja. No hay otra interna por dos años. La fecha de la última, antes de la partida, se sortea.
- **Bloques:** una facción que no conduce puede armar bloque aparte con sus legisladores clave y las bancas que le dan su peso. Sigue en el partido, pero vota por su jefe y sus ideas, y deja de contar en el campo político del partido y en el oficialismo. Para volver necesita el sí del líder; si gana la interna, vuelve sola.
- **Coaliciones:** el líder de un partido puede irse de la suya o invitar a otro. El oficialismo se recalcula en el momento.
- **La IA** usa las mismas acciones (D-007): desafía si cree que puede ganar, rompe el bloque o la coalición si la relación está mala, y vuelve si se recompone.
**⚠ A calibrar:** todos los números (`VIDA_INTERNA` en `partidos/dinamica.ts` y los aportes de cada acción).
**⚠ No modelado:** cambiar de partido; partidos nuevos; que la IA invite a otro partido a una coalición; interbloques nuevos; las PASO, que son para candidaturas (5E); los plazos reales de la carta orgánica de cada partido.

## D-048 · El Congreso controla al Ejecutivo: motivos, prudencia y números — Vigente (provisoria)
**Origen:** Etapa 5D (CN arts. 53, 59, 60, 71, 75 inc. 21, 88 y 101, en Infoleg; Ley 20.972 con la Ley 25.716, en argentina.gob.ar). Completa D-028: la acefalía ya tiene disparadores.
**Decisión:**
- **Mociones:** interpelar, censurar y acusar recorren las Cámaras como un proyecto. Lo que se vota es en contra del funcionario: pesa cuánto quiere cada bloque al funcionario y al presidente, que responde por su Gobierno.
- **Motivos:** suman los actos grises, ilegales e inconstitucionales del último año (D-025) y los desaires al Congreso, y pesan más para quien valora las instituciones. Los ministros cargan en parte con los actos del presidente, porque los refrendan. Votar una destitución tiene un costo de prudencia (⚠ `responsabilidad`, a calibrar).
- **Interpelación:** mayoría simple de una Cámara (⚠ reglamentos). El ministro decide si va; si falta, baja la legitimidad.
- **Censura:** solo contra el Jefe de Gabinete. La misma Cámara lo interpela y vota la remoción, y después vota la otra; siempre por mayoría absoluta del total.
- **Juicio político:** lo pide un diputado; dictamen de la comisión, acusación de Diputados y fallo del Senado por dos tercios de los presentes, contando las abstenciones. El destituido deja el cargo y sigue la línea sucesoria.
- **Renuncia:** la del presidente o el vice la trata la Asamblea Legislativa en 48 horas, por mayoría de los presentes (⚠ la Constitución dice "el Congreso", sin fijar el modo).
- **Elección por la Asamblea:** si faltan los dos, ejerce el siguiente de la línea y en 48 horas la Asamblea designa a un senador, un diputado o un gobernador. Primera convocatoria con dos tercios de cada Cámara; mayoría absoluta de los presentes; si no, segunda vuelta entre dos. Cada partido propone a su líder o a su figura más conocida. El designado deja su banca o su provincia.
- **La IA** impulsa estas mociones si rechaza al Gobierno, hay motivos y espera juntar la mitad de la Cámara. No insiste con una igual por 180 días (⚠ no es una regla).
**⚠ No modelado:** la inhabilitación del destituido; los jueces de la Corte; que el presidente negocie votos contra una moción; el vicegobernador que asume si la Asamblea elige a un gobernador (la provincia queda sin gobernador); juicio político por delitos concretos (Etapa 6); el reclamo de la sociedad (Etapa 7).

## D-049 · Elecciones nacionales: cómo vota el país y quién gobierna después — Vigente (provisoria)
**Origen:** Etapa 5E (ELE-01, ELE-02; CN arts. 50, 54 a 56 y 89 a 98, en Infoleg; Ley 19.945 arts. 53, 60, 151, 157, 160 y 161, en argentina.gob.ar).
**Decisión:**
- **De dónde sale el voto:** cada distrito arranca de sus resultados de 2027 (65 %) y 2025 (35 %). Mueven a cada lista el desempeño del Gobierno (solo al oficialismo), su cohesión frente a la propia, el gobernador en su provincia y el azar, nacional y de distrito. Después de votar, la base de cada distrito se corre hacia el resultado nuevo.
- **Desempeño:** de −1 a 1. Compara inflación, actividad, salario real, empleo y pobreza con el día en que asumió el Gobierno, suma la legitimidad y resta desgaste por cada año.
- **Legislativas:** D'Hondt con el 3 % del padrón y Senado 2+1. Los partidos de una coalición van con listas separadas, como en los datos del escenario.
- **Presidencial:** hay una fórmula por coalición o partido nacional. Cualquier dirigente se postula (D-007) y, si hay varios, encabeza el de más peso interno. El vice equilibra la fórmula. Los votantes siguen a su partido en un 80 %; los demás eligen por ideas y notoriedad. En el balotaje, los que perdieron van al más cercano.
- **10 de diciembre:** las bancas vencidas pasan a los electos. Los personajes cuyo mandato vence van primeros en su lista, y después los que no tienen cargo en ese distrito. Quien no entra, pierde el cargo. Si cambia el presidente, renuncia el Gabinete: uno de la IA arma el suyo y un jugador lo elige.
- **Autoridades:** la Cámara que se queda sin presidente elige a otro de sus miembros.
- **Legitimidad:** empieza según los votos con que se llegó. El Gobierno nuevo no carga con las faltas del anterior; el reelecto, sí.
**⚠ A calibrar:** `content/elecciones/calibracion.yaml`. El modelo de voto es provisorio hasta la Etapa 7 (opinión por estrato, medios y campañas).
**⚠ No modelado:** las campañas y su financiamiento; las PASO como elección (siguen siendo un parámetro del escenario, hoy apagado); la paridad de las listas; que un partido de un solo personaje, como la Izquierda Unida, presente fórmula (no tiene a quién llevar de vice); los mandatos de los gobernadores, que no vencen hasta las elecciones provinciales de la Etapa 7.

## D-050 · La Justicia controla los decretos, y un fallo deshace la medida — Vigente (provisoria)
**Origen:** Etapa 6A (INS-07 a INS-09; CN arts. 43, 108 a 110, 116 y 117, en Infoleg; Leyes 16.986, 26.183 y 26.854, en argentina.gob.ar). Cumple lo que pedía 02-ARQUITECTURA: una norma vale mientras está vigente.
**Decisión:**
- **Qué llega a juicio:** un decreto con eficacia y con un vicio (gris, ilegal o inconstitucional). Lo demanda alguien afectado, según la probabilidad de `litigiosidad`, o un gobernador si la medida afecta a su provincia. Un decreto legal o sin refrendo no se demanda.
- **El recorrido:** juez federal, Cámara y Corte, con una cautelar al principio. El Estado informa en cinco días hábiles. La cautelar dura hasta seis meses, con una prórroga. Las sentencias apeladas no se ejecutan: hasta el final, lo único que frena al decreto es la cautelar. La Corte puede no tratar el recurso (art. 280 del Código Procesal).
- **Las provincias** van directo a la Corte (CN art. 117) y las que llegan después se suman al mismo juicio.
- **Cómo falla un juez:** pesa el vicio, cuánto valora las instituciones y lo que piensa de quien firmó. Los jueces de la Corte son cinco personajes y votan con la misma acción que un jugador (D-007). Decide la mayoría absoluta de los cinco.
- **Acatar o desacatar:** el presidente responde a cada fallo. Si no contesta, se entiende que acata. Desacatar deja la medida en pie y cuenta como un acto inconstitucional: baja la legitimidad, pesa en un juicio político y golpea la confianza económica.
- **Deshacer de verdad:** cada decreto guarda cómo se deshace. Lo hace el sistema dueño de la medida (D-008), y solo si la medida sigue en pie: un fallo viejo no pisa un decreto nuevo. Lo que no tiene vuelta atrás, como un desembolso del FMI o lo ya gastado de una ampliación del Presupuesto, queda. Una intervención o un estado de sitio que terminó por un fallo tampoco vuelve.
- **Decretos encadenados:** si varios decretos fijaron la misma alícuota, al caer el último se vuelve al valor anterior a todos los que cayeron. Si el presidente cumplió la cautelar pero desobedece el fallo final, el decreto vuelve a regir.
**Corrige D-042:** el decreto que deroga el Congreso también se deshace desde ese día. Lo que produjo mientras rigió queda como derecho adquirido.
**Interpretación ⚠:** el fallo alcanza a todos, como en un proceso colectivo (JUR-COLECTIVO, a verificar). En un caso común valdría solo para las partes.
**⚠ No modelado:** los jueces de primera instancia y de Cámara como personajes; juicios contra leyes; medidas que no son decretos, como la emisión del BCRA; las indemnizaciones (6C); el salto de instancia; que quien pierde decida no apelar.
**⚠ Partidas anteriores:** no tienen jueces de la Corte, porque son personajes nuevos. Desde la 6B se suman solos al cargar la partida (D-051).

## D-051 · Los jueces se nombran, se van a los 75 y se pueden destituir — Vigente (provisoria)
**Origen:** Etapa 6B (CN arts. 53, 99 incs. 4 y 19, 110, 111, 114 y 115; Leyes 24.937 y 26.183; Decretos 222/2003 y 467/2026; todo en argentina.gob.ar o Infoleg).
**Decisión:**
- **Proponer:** el presidente elige un jurista, un personaje sin partido. Se publican sus antecedentes y el pliego va al Senado, que da el acuerdo con dos tercios. Los bloques miran las ideas del candidato y a quien lo propone. Un pliego sin votar se puede retirar, y un presidente nuevo retira los del anterior.
- **75 años:** el juez se va al cumplirlos, salvo que tenga un nuevo acuerdo, que dura cinco años. ⚠ Los personajes solo tienen año de nacimiento: se toma el 1 de julio.
- **En comisión:** es legal si la vacante se produjo en el receso, discutible si ya existía e inconstitucional con el Congreso sesionando. Vence el 30 de noviembre del siguiente período de sesiones. Es un decreto: se puede demandar, y el designado no vota en su propia causa.
- **Número de jueces:** lo cambia una ley. Ampliar abre vacantes. Reducir no echa a nadie: los lugares se pierden a medida que se vacían, y la mayoría se cuenta sobre los que quedan, como en la Ley 26.183.
- **Juicio político:** alcanza a los jueces de la Corte, con las mismas mayorías que a un ministro (D-048). El juez responde por sí mismo, no por el Gobierno.
- **Juzgados federales:** no son personajes. El Consejo manda ternas, el presidente elige un perfil y el Senado vota por mayoría simple. Los juzgados vacíos alargan las causas, y los jueces cercanos a un presidente fallan más a su favor.
- **Memoria:** un juez recuerda quién lo propuso, y el firmante de un decreto recuerda cómo votó cada juez.
**Interpretación ⚠:** si el Senado rechaza el pliego de un juez en comisión, deja el cargo. Está discutido en la realidad.
**⚠ No modelado:** el Consejo como cuerpo que vota, con sus veinte miembros; el jurado que remueve a los jueces inferiores; el mandato del presidente de la Corte (sus colegas lo eligen solo cuando el cargo queda vacío, sin una acción para el jugador); la inhabilitación en el juicio político. La IA no designa en comisión ni propone cambiar el número de jueces, y no acusa a jueces por su cuenta.
**Partidas anteriores:** el primer día se suman los jueces y juristas que falten.

## D-052 · Las causas penales nacen de hechos del juego, y los fueros demoran la condena — Vigente (provisoria)
**Origen:** Etapa 6C (CN arts. 36, 68 a 70 y 99 inc. 5, en Infoleg; Ley 25.320 y Código Penal arts. 239, 248, 256 y 261, en argentina.gob.ar).
**Decisión:**
- **De dónde salen:** de un retorno que sale a la luz, de desobedecer un fallo o, a veces, de un decreto que la Corte anuló por inconstitucional. No hay denuncias al azar.
- **El retorno es secreto:** un funcionario se queda con plata de la obra pública. La pagan el Tesoro o la provincia. No baja la legitimidad ese día, porque nadie lo sabe. Puede descubrirse durante seis años, más fácil cuando ya no tiene el cargo.
- **El recorrido:** investigación, procesamiento, juicio, Casación y Corte. Pesan la prueba y los jueces cercanos al acusado (D-051). En la Corte votan sus jueces, como en cualquier causa.
- **Fueros:** la causa sigue hasta el final, pero la condena no se cumple mientras tenga el cargo. A un legislador lo desafuera su Cámara con dos tercios. Al presidente, al vicepresidente y a los jueces de la Corte los tiene que destituir el Congreso. A un ministro lo saca el presidente, y si no lo hace, desobedece a la Justicia.
- **Inhabilitación:** quien tiene condena firme no puede ser candidato y, cuando deja el cargo, queda fuera de la política. Es para siempre por corrupción y por un tiempo por abuso de autoridad. La desobediencia no inhabilita.
- **Costo político:** un funcionario procesado o condenado baja la legitimidad y pesa en un juicio político.
- **Indulto:** legal con condena firme; discutible si todavía no la hay, por corrupción o a uno mismo; inconstitucional si Diputados ya lo acusó. Es un decreto: se puede demandar, y si cae, la condena vuelve.
**⚠ No modelado:** la prisión preventiva; la plata del retorno no le da todavía ninguna ventaja a quien la cobra (podría servir para campañas); la Legislatura provincial que juzga a un gobernador, resumida en una probabilidad; el costo electoral de estar procesado (Etapa 7).

## D-053 · El Estado paga lo que expropia y lo que les debe a las provincias — Vigente (provisoria)
**Origen:** Etapa 6C (CN arts. 17 y 117; Ley 21.499 arts. 10 y 20; como antecedente, el fallo de 2015 por la plata de Santa Fe, San Luis y Córdoba).
**Decisión:**
- **Expropiar abre una cuenta:** el presidente acuerda con los dueños, al valor de la empresa, o deja que un juez fije el monto. El juez toma el valor del día de la desposesión y suma 6 % por año.
- **Se paga con bonos en dólares** a diez años, que entran en la deuda pública. Pagar devuelve la mitad de la confianza perdida. ⚠ La Constitución pide una indemnización previa y en dinero; los bonos son una simplificación.
- **Pagada la empresa, queda para el Estado,** aunque después un fallo anule el decreto. Si vuelve antes a sus dueños, no hay nada que pagar.
- **Transferencias atrasadas:** cuando una partida se queda sin crédito, la Nación deja de pagar (D-033). Un gobernador reclama la parte de su provincia ante la Corte y los demás se suman. Si la Corte condena, el presidente paga o desobedece.
**⚠ Interpretación:** el 30 % de las transferencias corrientes corresponde a provincias, repartido como la coparticipación. La sentencia por una expropiación no se apela.

## D-054 · La vida cotidiana se mide por estrato y por provincia — Vigente (provisoria)
**Origen:** Etapa 7A (SOC-05). Completa la estructura de la Etapa 2 (población por estrato).
**Decisión:**
- **Movilidad:** cuando la economía mueve la pobreza, la gente cambia de estrato en cada provincia. El total no cambia (⚠ sin crecimiento de la población).
- **Ingreso:** cada estrato vive de cosas distintas: salarios, jubilaciones, programas sociales y actividad. Una partida que se queda sin crédito llega menos al bolsillo.
- **Servicios:** salud, educación, vivienda y seguridad, de 0 a 100 en cada provincia. Dependen de quién los paga: la caja de la provincia, las transferencias de la Nación, la obra pública, los salarios, el desempleo y la pobreza.
- **Desigualdad:** un Gini entre estratos.
- **El jugador no ve estos números** (D-010): ve las estadísticas oficiales y las encuestas. Los servicios de partida son verosímiles y ficticios (D-012).

## D-055 · La popularidad es la opinión de 120 segmentos, y se conoce por encuestas — Vigente (provisoria)
**Origen:** Etapa 7A (SOC-04, D-010 y D-015; Ley 26.215 art. 44 quáter, en argentina.gob.ar). Reemplaza el modelo de desempeño de D-049.
**Decisión:**
- **Segmentos:** cinco estratos en cada una de las 24 jurisdicciones. Cada uno aprueba o no al presidente según cuánto cambió su vida desde que asumió, la legitimidad, la cercanía de ideas y el voto de su provincia. Una pérdida pesa más que una ganancia igual.
- **Tiempo:** hay luna de miel y desgaste. La opinión recorre un 8 % de la distancia a su meta por semana.
- **Memoria:** un desacato, un indulto, un funcionario procesado, un default, una corrida, una expropiación o un estado de sitio se recuerdan por un tiempo, y no duelen igual en todos los estratos.
- **Cambio de presidente:** el nuevo se compara con el país que recibe y no carga con lo que hizo el anterior. Si asume un sucesor en medio del mandato, la comparación sigue.
- **Encuestas:** tres encuestadoras ficticias publican con margen de error y una inclinación propia. El presidente puede encargar una, más precisa y por provincia, que tarda 21 días. Desde ocho días antes de una elección no se publica ninguna.
- **En qué pesa:** en el voto de cada distrito y, según lo que dicen las encuestas, en el Congreso, donde suma o resta hasta 0,2 a los proyectos del presidente.
**⚠ No modelado:** la edad, el género y lo rural o urbano; la imagen de otros dirigentes; las campañas. La paz social en la gobernabilidad llega con la 7B, y los medios, con la 7C.

## D-056 · Siete grupos de interés, cada uno con su malestar y su dirigente — Vigente (provisoria)
**Origen:** Etapa 7B (SOC-01 a SOC-03).
**Decisión:**
- **Los grupos:** gremios, estatales y docentes, movimientos sociales, jubilados, universidades, campo y empresarios. Son organizaciones ficticias (D-012).
- **El malestar:** cada grupo compara lo suyo con el día en que asumió el Gobierno. Los gremios miran el salario; el campo, las retenciones. Suman el clima de la calle (la popularidad), lo que el dirigente piensa del presidente y los agravios.
- **Los dirigentes son personajes** y deciden como cualquiera (D-007): convocan por la misma acción que usaría un jugador. Si la última medida no sirvió, escalan. Un dirigente que no hace nada con su gente enojada arriesga su puesto.
- **Las medidas:** paro general, paro estatal, cese de comercialización, freno a las inversiones, cortes y marchas. Se anuncian antes. Frenan la producción, las exportaciones o la inversión, y la opinión las recuerda.
**⚠ No modelado:** las fuerzas de seguridad, las internas gremiales, los paros por sector o por provincia y las paritarias por gremio. Los dirigentes no cambian con el tiempo.

## D-057 · El Gobierno puede negociar, conciliar, desalojar o esperar — Vigente (provisoria)
**Origen:** Etapa 7B (CN arts. 14, 14 bis y 23; Ley 14.786; Ley 25.877 art. 24 con el texto de la Ley 27.802, de 2026; en argentina.gob.ar e Infoleg).
**Decisión:**
- **Negociar cuesta de verdad:** la partida sube todos los meses y su crédito sale de la obra pública. Un acuerdo con los gremios sube los salarios y también la inflación esperada. El dirigente compara la oferta con lo que su gente perdió, y si acepta hay tregua.
- **Al campo y a los empresarios no se les ofrece plata:** piden políticas, que ya existen como acciones.
- **Conciliación obligatoria:** solo en conflictos de trabajo, quince días y una vez por conflicto. Después el paro vuelve, con cinco días de aviso. El gremio puede desconocerla.
- **Guardia mínima:** la ley pide el 75 % del servicio en lo esencial y el 50 % en lo trascendental. Parar sin ella es ilegal, para más gente.
- **Desalojar** termina el corte o la marcha, pero puede haber heridos. Es discutible sin estado de sitio y legal con él.
- **Paz social:** pesa 15 % en la gobernabilidad. Los otros pesos pasan a 35 % Congreso, 25 % territorio, 15 % gabinete y 10 % fiscal (revisa D-026 y D-031).
- **La legitimidad es del Estado:** que un gremio incumpla la ley no le baja la legitimidad al Gobierno.
**⚠ A verificar:** si algún tribunal suspendió los porcentajes de la Ley 27.802. La guardia de un paro general y la de los estatales mezclan servicios: se toman 50 % y 60 %.

## D-058 · Los medios cuentan lo que pasa, cada uno a su manera — Vigente (provisoria)
**Origen:** Etapa 7C (MED-01, MED-02, D-010).
**Decisión:**
- **Seis medios ficticios** (televisión, diarios, portal, radio y streaming), cada uno con línea, dueños con intereses, público en cada estrato, credibilidad y dependencia de la publicidad oficial.
- **Las noticias salen de la simulación:** una causa, un paro, un índice, una ley, un fallo. No hay noticias inventadas, salvo las notas de color de los días vacíos, que no tienen efecto.
- **El tono** con el Gobierno depende de las ideas, la pauta, los intereses de los dueños y la popularidad. Define qué se publica y cómo: el amigo no da lo que molesta, salvo que sea imposible de ignorar.
- **La credibilidad** baja cuando un medio cuenta un país muy distinto del que la gente ve.
- **Cuánto pesan:** una prensa toda a favor o toda en contra vale hasta 7 puntos de aprobación. También suaviza o agranda cada hecho que la gente recuerda (D-055). Lo que pesa es el clima que escucha cada estrato.
**⚠ No modelado:** las redes sociales, los medios provinciales, la compra de medios y las operaciones de prensa. Los intereses de los dueños no cambian.

## D-059 · Pauta, cadena nacional y periodistas que investigan — Vigente (provisoria)
**Origen:** Etapa 7C (Ley 26.522 art. 75, en Infoleg; CSJN, "Editorial Río Negro", 2007, y "Editorial Perfil", 2011).
**Decisión:**
- **Publicidad oficial:** el presidente decide cuánta y con qué criterio. Nadie tiene derecho a recibirla, pero darla solo a los afines es ilegal. Como es un decreto, va a juicio (D-050), y el fallo obliga a repartirla según el alcance.
- **Cadena nacional:** legal en una fecha patria, en la apertura de sesiones, con estado de sitio o después de un hecho grave. En otro caso es ilegal. Rinde según el carisma, y cada una en pocas semanas rinde menos, hasta restar.
- **Conferencia de prensa:** rinde según cuánto sabe y cómo comunica el presidente. Ablanda a los críticos.
- **Tres periodistas** son personajes con su propia decisión (D-007). Investigan a quien desconfían, sin saber si hay algo. Si lo hay, sale a la luz y la Justicia abre la causa (D-052). Si no, el medio pierde credibilidad.

## D-060 · Cada provincia elige a su gobernador con sus reglas — Vigente (provisoria)
**Origen:** Etapa 7D (ELE-01; CN arts. 5, 121 y 122).
**Decisión:**
- **Cuándo:** 22 jurisdicciones votan con la presidencial; Corrientes y Santiago del Estero, dos años antes. El gobernador fija la fecha: junto con la Nación, o aparte. Si no la fija, se vota en la habitual.
- **Quién gana:** el más votado. CABA, Corrientes, Chaco y Tierra del Fuego tienen balotaje.
- **Reelección:** cada provincia limita los mandatos seguidos: dos en la mayoría, uno en Mendoza, tres en San Juan y sin límite en Santa Cruz.
- **Cómo se vota:** pesan los votos de cada partido en la provincia, la gestión del gobernador, quién es el candidato y la popularidad del presidente. Esta pesa más si se vota el mismo día que la Nación. Por eso un gobernador aliado de un presidente impopular adelanta su elección, y uno rival la pega.
- **El presidente puede respaldar** a un candidato. Lo ayuda donde lo quieren y lo hunde donde no.
- **Consecuencias:** el gobernador nuevo cambia el alineamiento, los votos de su provincia en el Congreso y las demandas a la Nación. Una provincia que cambia de manos también se lee como un voto al presidente.
**⚠ Las reglas de cada provincia salen de la prensa,** no del texto de cada constitución. Las dudas están marcadas en `content/elecciones/provinciales.yaml`.
**⚠ No modelado:** las legislaturas y los municipios, la ley de lemas, las primarias y las reformas constitucionales de las provincias.

## D-061 · Los dirigentes nuevos nacen de las urnas — Vigente (provisoria)
**Origen:** Etapa 7D. Resuelve lo que D-048 y D-052 dejaron pendiente: un gobernador que se iba dejaba la provincia sin nadie.
**Decisión:**
- **Candidatos:** cada partido, o cada coalición con uno solo, lleva al gobernador si puede seguir, o a su figura más conocida de la provincia. Si no tiene a nadie, lleva a alguien desconocido. Si gana, se vuelve un personaje como los demás.
- **Los nombres salen de listas ficticias** (D-012).
- **Sucesión:** si el gobernador se va antes, al día siguiente asume su vice, del mismo partido, y completa el mandato. Una provincia intervenida espera a su elección, y las autoridades nuevas terminan la intervención.
- **Un jugador** no es candidato si no se postula.

## D-062 · El mundo se mueve solo — Vigente (provisoria)
**Origen:** Etapa 8A (EXT-04).
**Decisión:**
- **Mercados:** precios de granos, energía y minerales; tasa de referencia en dólares; aversión al riesgo, y actividad de cada socio.
- **Crisis:** diez tipos (financiera, suba de tasas, guerras, guerra comercial, sequía o recesión en Brasil, recesión europea, freno de China y auge de materias primas). Cada una empuja lo suyo mientras dura y después el mundo vuelve de a poco. No más de tres a la vez.
- **Cómo nos pega:** lo que nos pagan por lo que vendemos, el riesgo país, la salida de capitales, la tasa de la deuda nueva y cuánto nos compra cada socio.
- **El Banco Central no vende dólares que no tiene.** Lo que falta queda como demanda reprimida. El riesgo país y la fuga tienen tope.
- **Un presidente de la IA devalúa** cuando le queda menos de la mitad de las reservas, y espera seis meses antes de repetir.
**⚠ A calibrar:** probabilidades e impactos en `content/exterior/mundo.yaml` y `content/economia/calibracion.yaml`.

## D-063 · Cada gobierno extranjero tiene intereses y calendario — Vigente (provisoria)
**Origen:** Etapa 8A (EXT-03).
**Decisión:**
- **La relación tiende a historia más afinidad.** La afinidad compara nuestras ideas con las de quien gobierna allá, según lo que le importa a cada país: alineamiento, economía, instituciones o cómo tratamos a inversores y acreedores.
- **Los enojos se pasan con los años,** pero una parte queda en la historia.
- **Los gobiernos cambian** en la fecha de su país. El oficialismo paga las recesiones, y cada país aplica su límite de mandatos. China, Rusia y la Santa Sede solo cambian de líder.
- **Las personas son ficticias** (D-012).
**⚠ A verificar:** días de asunción, límites de reelección y mandatos de los organismos.

## D-064 · Embajadores con acuerdo, viajes con permiso — Vigente (provisoria)
**Origen:** Etapa 8B (EXT-05; CN art. 99 incs. 7 y 18; Ley 20.957 art. 5).
**Decisión:**
- **Embajadores:** el presidente propone y el Senado da el acuerdo por mayoría, por el mismo circuito que los jueces. Uno de carrera es seguro y sin nombre propio. Un dirigente sin cargo rinde según su carisma, su competencia y su sintonía con quien gobierna allá, y puede restar.
- **Los políticos se van con el presidente que los nombró.** Si aceptan otro cargo, dejan la embajada.
- **Salir del país necesita permiso del Congreso,** por ley y para cada año. En el receso se puede salir sin permiso. Por DNU hay un precedente (17/2026): es legal en el receso y discutible con el Congreso sesionando.
- **Las visitas** mejoran la relación y la imagen, y bajan un conflicto. Con una relación muy mala, no te reciben. Los países amigos también proponen venir.
**⚠ No modelado:** los nombramientos en comisión de embajadores (CN art. 99 inc. 19) y el reemplazo del presidente por el vice mientras viaja (art. 88).

## D-065 · Todo conflicto se responde, y cada respuesta cuesta en algún lado — Vigente (provisoria)
**Origen:** Etapa 8B (EXT-02 y EXT-03).
**Decisión:**
- **Los conflictos estallan** más seguido con quien nos quiere menos. Expropiar una empresa extranjera abre uno serio.
- **Cinco respuestas:** ceder, negociar, protestar, llamar a consultas al embajador o no decir nada. Ceder enfría afuera y se paga adentro; la firmeza, al revés. Donde hay soberanía en juego, todo pesa más.
- **Sin negociación, escalan** hasta que el otro país retira a su embajador. Negociar depende del canciller y de la relación.
- **Ante una guerra o una pelea comercial,** la Argentina toma posición: acercarse a unos aleja a otros. La IA elige según sus ideas.
- **Embajadas y conflictos** se suman a lo que cada gobierno piensa del nuestro (D-063).

## D-066 · Un tratado se negocia, se firma y lo aprueba el Congreso — Vigente (provisoria)
**Origen:** Etapa 8C (EXT-02 y EXT-05; CN arts. 75 incs. 22 y 24, y 99 inc. 11).
**Decisión:**
- **Negociar lleva meses.** Va más rápido con buena relación y un canciller competente, y se frena con un conflicto abierto. No más de dos negociaciones a la vez.
- **Firmar no alcanza:** el Congreso lo aprueba o lo desecha, sin cambiarlo. Los comunes salen por mayoría simple.
- **Los que ceden poderes a un organismo** necesitan la mayoría absoluta de cada Cámara. Si no son con Latinoamérica, antes hay que declarar que convienen y esperar 120 días.
- **Irse de un tratado:** uno común, por decreto (discutible) o por ley. Uno de integración, solo por ley.
- **Arranque:** el acuerdo con la Unión Europea está vigente. El de Estados Unidos está firmado y pendiente del Congreso (⚠ supuesto: es su estado a diciembre de 2026).
**⚠ No modelado:** la ratificación del otro país y los convenios de las provincias (CN art. 124).

## D-067 · Los acuerdos mueven el comercio de a poco — Vigente (provisoria)
**Origen:** Etapa 8C (EXT-02).
**Decisión:**
- **Cada tratado cambia** lo que nos compra ese socio, lo que importamos y, a veces, la confianza o la inversión. El efecto se completa en cuatro años.
- **Importar más le pega a la actividad,** así que no todo es ganancia.
- **Firmar solo lo que el Mercosur negocia junto** (por ejemplo, con China) enoja a los socios.
- **La IA atiende primero lo que vence.** Una ley sancionada se veta o queda firme (CN art. 80), aunque haya un tratado más tentador.
**⚠ A calibrar:** todos los efectos de `content/diplomacia/tratados.yaml`.

## D-068 · Las sanciones cortan comercio y se pagan de los dos lados — Vigente (provisoria)
**Origen:** Etapa 8D (EXT-02).
**Decisión:**
- **Las que recibimos:** las ponen los seis socios cuyo comercio pesa, cuando retiraron a su embajador o la relación es pésima. Cortan parte de lo que nos compran y bajan la confianza. Se levantan al cerrar el conflicto y recomponer la relación.
- **Las que ponemos:** un arancel extra o un embargo, por decreto. Bajan las importaciones, suben los precios, muestran firmeza y pueden traer represalias. Es discutible: el Código Aduanero lo permite (art. 664), pero la Constitución limita la delegación (arts. 75 inc. 1 y 76).
**⚠ No modelado:** las sanciones que votan los organismos.

## D-069 · Cumbres, créditos y clubes — Vigente (provisoria)
**Origen:** Etapa 8D (EXT-02 y EXT-05).
**Decisión:**
- **Cinco cumbres por año:** dos del Mercosur, el Comité de Descolonización por las Malvinas, la Asamblea de la ONU y el G20. El presidente elige si va y qué dice. Sin permiso del Congreso para salir, solo puede mandar a la Cancillería.
- **El Banco Mundial y el BID prestan** según la relación, una vez por año cada uno. No hace falta una ley (Ley 24.156 art. 60); con el FMI sí.
- **La OCDE y los BRICS son tratados:** se negocian, se firman y van al Congreso. Entrar a uno enoja a los del otro. El ingreso a la OCDE ya está en marcha al empezar y sigue aunque cambie el presidente.
**⚠ A verificar:** las fechas de cada cumbre.

## D-070 · Los acontecimientos son contenido, no código — Vigente (provisoria)
**Origen:** Etapa 9A (EVT-01 a EVT-03, CON-02 a CON-04).
**Decisión:**
- **Cada acontecimiento es un bloque de YAML** en `content/eventos/`: condición, reparto, texto, opciones con efectos y titulares. Usa las mismas condiciones y los mismos efectos que el resto del motor, así que agregar uno no toca el código.
- **Nada pasa porque sí (EVT-02).** El esquema rechaza un acontecimiento sin condición sobre la simulación, y cada uno le explica al jugador por qué pasa (CON-04).
- **El reparto sale de la partida:** ministros, gobernadores y provincias que cumplen una condición. Si nadie encaja, no ocurre.
- **Ritmo:** al menos doce días entre uno y otro, con descansos y topes por acontecimiento.

## D-071 · Lo que se contesta vuelve — Vigente (provisoria)
**Origen:** Etapa 9A (EVT-03, CON-02 y CON-03).
**Decisión:**
- **Las opciones dejan continuaciones** para días o meses después, con la misma gente. Si esa persona ya no está en el cargo, la historia se corta.
- **El historial guarda cada respuesta,** y otro acontecimiento puede depender de ella.
- **No contestar también es contestar:** al vencer el plazo se aplica la opción por defecto, que suele ser la peor.
- **La IA contesta con sus objetivos,** por el mismo circuito que el jugador (D-007).
**⚠ A calibrar:** frecuencias y efectos.

## D-072 · Un discurso dice lo que es verdad, y el tono importa — Vigente (provisoria)
**Origen:** Etapa 9B (HUM-01 y HUM-03).
**Decisión:**
- **El texto se arma con fragmentos** (apertura, diagnóstico, promesa y cierre) que solo aparecen si son ciertos ese día. Están en `content/palabra/palabra.yaml`.
- **Cuatro tonos:** sincero, que rinde cuando las cosas van mal; triunfalista, que ofende si la gente está mal; épico, para quien tiene carisma; técnico, para quien sabe. Hablar seguido cansa.
- **El humor no cambia las reglas:** los efectos pasan por los mismos caminos que el resto (HUM-03).
- **Después de una conferencia de prensa,** un periodista pregunta algo que viene al caso, y hay que contestar, esquivar o pelearse.
- **Cada clase de político tiene sus frases.** Van a los medios y al historial.

## D-073 · Lo que se promete se mide — Vigente (provisoria)
**Origen:** Etapa 9B (CON-02, CON-03 y CON-04).
**Decisión:**
- **Un discurso puede sumar una promesa:** bajar la inflación, la pobreza o el desempleo, no devaluar, sumar reservas o no tener déficit.
- **Hoy ayuda; en un año se mide** contra el dato de la simulación. Cumplir o no cumplir pesa durante meses, y el archivo aparece en los diarios.
- **La IA honesta promete menos.**
**⚠ A calibrar:** metas, plazos y puntos.

## D-074 · La pantalla lee un resumen y pide, nunca toca — Vigente
**Origen:** Etapa 10A (TEC-01, D-001, D-007 y D-010).
**Decisión:**
- **`packages/vista`** arma lo que se muestra: los hechos contados en una línea y el resumen del despacho. Es de solo lectura (un test comprueba que mirar no cambia la partida) y lo usan la consola y las pantallas.
- **Solo se ve lo que el jugador puede saber:** mercados, estadísticas publicadas, encuestas y las cuentas del Gobierno, nunca la variable real (D-010).
- **El motor corre en un Web Worker.** `Mesa` lleva el reloj, las pausas y el guardado, sin depender del navegador, así se prueba en Node.
- **El reloj se detiene solo** cuando aparece una decisión y, una vez, el día antes de que una venza.
- **Se guarda sola** el primer día de cada mes y al salir, una por semilla. Si el navegador no deja guardar, avisa y se sigue jugando.
- **El contenido viaja ya leído y validado** dentro de la aplicación: el navegador no lee YAML.

## D-075 · Aspecto: la Casa Rosada y sus expedientes — Propuesta
**Origen:** Etapa 10A (HUM-04 y D-013). **Falta que el usuario lo apruebe.**
**Decisión:** rosa de la fachada arriba, azul de granadero para lo que se toca, amarillo del sol para lo que espera respuesta y celeste de cartulina para las carpetas. Cada decisión es un expediente con su plazo en la solapa, y el mandato entero es una regla con los meses y las elecciones. Sin emojis: el humor está en los textos. Tipografía Archivo (Omnibus-Type, de Buenos Aires; licencia libre OFL).

## D-076 · Los formularios salen del motor — Vigente
**Origen:** Etapa 10B (TRB-04, D-007 y D-024).
**Decisión:**
- **Los campos de cada acción se leen de su propio esquema.** `packages/vista/src/fichas.ts` solo agrega cómo se llama cada dato y de dónde salen sus opciones. Un test avisa si una acción nueva no tiene ficha.
- **La pantalla nunca decide si algo se puede.** Se lo pregunta al motor (`preview`) y muestra su respuesta, también opción por opción: quién puede ser ministro y por qué los demás no.
- **Lo ilegal no se esconde:** se muestra el nivel, el motivo y la norma, y pide confirmar dos veces. Lo mismo con lo que no tiene vuelta atrás, como renunciar.
- **Si la legalidad cambió desde que se mostró,** no se hace: se muestra de nuevo.
- **Del gabinete se ve lo que un presidente sabe:** quién es, cómo es y cómo se llevan, no sus números (D-010).

## D-077 · Los retratos son opcionales — Vigente
**Origen:** Etapa 10B; el usuario genera las imágenes con otra herramienta (`arte/pedidos.html`).
**Decisión:** la pantalla usa las imágenes que haya en `arte/retratos`, con el id del personaje como nombre. Si falta una, muestra las iniciales. Antes de publicar hay que achicarlas.

## D-078 · El poroteo muestra lo que se deja ver — Vigente
**Origen:** Etapa 10C (D-010, D-023 y D-039).
**Decisión:**
- **Antes de votar se muestra cómo está cada banca:** a favor, en contra o sin definir, según su bloque, su gobernador y lo que anunciaron las figuras conocidas. Lo calcula el motor con las mismas cuentas que usa para votar, sin el azar del día.
- **No es el resultado,** y la pantalla lo dice: el día de la votación algunos cambian y otros faltan. Un test comprueba que acierta más del 70 % de las votaciones.
- **Las bancas se ordenan de izquierda a derecha** por lo que cada bloque piensa de la economía. Un color fijo por partido, revisado para daltónicos, y siempre con la tabla al lado.
- **Una votación vieja deja de dibujarse banca por banca** cuando una elección cambió las bancas; queda la cuenta por bloque.

## D-079 · Un mapa propio — Vigente
**Origen:** Etapa 10D.
**Decisión:**
- **El mapa está dibujado para el juego** (`apps/web/src/pantallas/mapa.ts`), con pocos puntos y fronteras compartidas entre vecinas. No usa datos geográficos de terceros. Es aproximado: un test comprueba que cada provincia tenga su superficie real, con un 15 % de margen.
- **Incluye las Malvinas,** como parte de Tierra del Fuego. La Antártida no está dibujada. La Ciudad de Buenos Aires va como un círculo, corrida hacia el río, porque a escala no se vería.
- **Cuatro miradas:** cómo se lleva cada gobernador con vos, quién gobierna, las cuentas y los ATN por habitante. Los mismos datos están en una tabla.
- **El trato se dice en palabras,** no con el número interno (D-010).
- **Al terminar una acción se vuelve a la pantalla de donde se salió.**

## D-080 · Los gráficos dibujan lo publicado — Vigente
**Origen:** Etapa 10E (D-010).
**Decisión:**
- **Un sistema nuevo, `archivo`,** anota una vez por semana lo que cualquiera lee en la página de mercados: dólar, reservas, riesgo país, tasa y paz social. Guarda dos mandatos. Nadie más lo usa: un test comprueba que la partida es la misma con y sin él. Las partidas guardadas antes lo empiezan vacío al cargarse.
- **Inflación, actividad, desocupación y pobreza salen de lo que publicó el INDEC,** con su atraso, nunca del dato verdadero.
- **Un solo eje por gráfico** y dos líneas como mucho. Todos se pueden recorrer con el mouse o las flechas y ver como tabla.
- **El presupuesto se compara con el calendario:** la barra de cada partida contra la raya de por dónde va el año.

## D-081 · La noche de elecciones cuenta votos de verdad — Vigente
**Origen:** Etapa 10F (TRB-04, D-009 y D-010).
**Decisión:**
- **El motor guarda los votos por distrito** de cada elección nacional y quién compitió. El recuento muestra esos votos, provincia por provincia y de menor a mayor: no hay porcentajes inventados para dar suspenso. Los resultados de partidas anteriores muestran solo el total.
- **El reloj se detiene** el día que se vota y el día que se deja la Presidencia, y el resultado se abre solo.
- **La Justicia muestra lo que es público.** Los delitos que nadie descubrió no aparecen en ninguna pantalla (hay un test).
- **Al dejar el cargo se compara** el país recibido y el entregado, con las cifras publicadas. Se puede seguir mirando la partida.
- **Para probar pantallas no se usan las partidas del usuario:** abrir el juego en otro puerto (`npm run web:probar`, que construye y sirve en el 5180) guarda aparte.

## D-082 · El balance se mide con jugadores automáticos — Vigente
**Origen:** Etapa 11A.
**Decisión:** `npm run balance` juega muchas partidas con nueve estilos (`tools/lib/estilos.ts`): desde el que no hace nada hasta el que emite todo o gobierna por decreto. Usan solo `act` y `decide`, como una persona. Nadie ajusta un número "a ojo": primero se mide.
**Meta de dificultad:** el que no hace nada no gana nunca; el que cumple lo básico, pocas veces; el que gobierna bien, cerca de la mitad. Los extremos pierden.

## D-083 · Sin dólares no hay dólar barato — Vigente (provisoria)
**Origen:** Etapa 11B (ECO-01, ECO-02).
**Decisión:**
- **Con pocas reservas y más dólares saliendo que entrando, el oficial se escapa solo** (corrida cambiaria), aunque el Gobierno no quiera. Arrastra a los precios, sale en los diarios, baja la aprobación y cuenta como devaluación para las promesas. Se apaga cuando el peso queda barato o vuelven los dólares. El cepo la frena, pero no la evita.
- **Antes, atrasar el dólar bajaba la inflación gratis:** un estilo se quedaba sin reservas, caía en default y lo reelegían siempre.
- **Nada se va de escala:** con inflación alta los salarios la siguen casi por completo, y una depresión tiene fondo.
**⚠ A calibrar:** umbral, velocidad y tope.

## D-084 · Nadie pierde a todos — Vigente (provisoria)
**Origen:** Etapa 11C.
**Decisión:** la aprobación tiene un núcleo duro (14 %), y por debajo de 32 cada punto que se pierde cuesta más. Gobernar desgasta 4 puntos por año. Aun con las cosas bien hay marchas.
- **Los créditos de los organismos valen menos:** con los de antes, solos decidían la partida.

## D-085 · La computadora cumple con lo básico — Vigente
**Origen:** Etapa 11D (D-007).
**Decisión:** la IA presidente manda el Presupuesto a tiempo, cubre los cargos vacantes y no repite un DNU que no tuvo efecto. Antes los ministerios quedaban vacíos para siempre.

## D-086 · Un modo es un cambio sobre el escenario — Vigente
**Origen:** Etapa 12A (MOD-01, D-007 y D-011).
**Decisión:**
- **Los modos son contenido** (`content/modos/modos.yaml`): quién sos, cómo está el país, qué personas cambian, desde cuándo se juega y qué hay que lograr. El resultado pasa por la misma validación que cualquier escenario.
- **Los objetivos se miden una vez, en su fecha,** por un cargo o por una condición. No terminan la partida: se sigue jugando.
- **Si un modo empieza más tarde,** el país se juega solo hasta ese día, y por eso cada partida es distinta.
- **No se ofrece un modo vacío:** Gobernación, Congreso y Campaña 2031 ya andan, pero con muy poco para hacer. Llevan `en_obra` hasta que tengan contenido propio (12B y 12C).
- **Cada modo tiene que poder ganarse:** se mide con `npm run balance -- --modo`.

## D-087 · El juego usa copias chicas de los retratos — Vigente
**Origen:** Etapa 12A; completa la D-077.
**Decisión:** `npm run arte` (solo Windows) hace una copia de 320 px de cada retrato de `arte/retratos` en `apps/web/src/arte/retratos`, que es la que viaja con el juego. Los originales quedan fuera del repositorio por su tamaño: hay que respaldarlos aparte.

## D-088 · Quien no es presidente tiene su propio juego — Vigente (provisoria)
**Origen:** Etapa 12B (MOD-01, D-007).
**Decisión:**
- **Gobernador:** obras, impuestos, sueldos, recorridas y pedirle plata a la Nación a cambio de votos. Todo mueve la caja de la provincia o la imagen, que pesa en la elección de 2031. El dilema es gastar y ganar, o cuidar la caja y perder.
- **Legislador:** antes de cada votación de su Cámara le preguntan; si no contesta, figura ausente. Puede buscar el voto de otro.
- **Los acontecimientos pueden ser de un cargo** (`jugador`): no le pasan a un presidente ni gastan sus dados.
- **Son acciones de cualquier actor (D-007),** pero la IA todavía no las usa.
**⚠ A calibrar:** `content/carrera/calibracion.yaml`.

## D-089 · La campaña presidencial se gana en dos peleas — Vigente (provisoria)
**Origen:** Etapa 12C (MOD-01, ELE-01, D-007).
**Decisión:**
- **Primero, adentro:** cada espacio lleva una sola fórmula. A la fuerza que ya se medía (notoriedad, facción, cargo) se le suman los apoyos de otros dirigentes, que deciden ellos y apoyan a uno solo.
- **Después, afuera:** actos, avisos, promesas y debates empujan el voto de la fórmula, por provincia o en todo el país. El empuje se acerca a un tope (cada acto rinde menos), se olvida de a poco y cuesta plata.
- **Los rivales hacen campaña con las mismas acciones (D-007),** también cuando el jugador es el presidente. Pedir apoyos, en cambio, la IA todavía no lo hace.
- **Las promesas son las de siempre (D-073):** quien gana las arrastra y se miden al año de asumir.
- **Para postularse no hace falta tener un cargo** (la Constitución no lo pide): `*` en los roles de una acción es cualquiera.
**Verificado en el Código Electoral Nacional (texto actualizado de argentina.gob.ar, 17/12/2026):** campaña desde 60 días hasta 48 horas antes (art. 64 bis, Ley 27.781); avisos en radio y TV, los últimos 35 días (64 ter); dos debates entre 20 y 7 días antes y uno hasta 10 días antes de la segunda vuelta (64 nonies); quien falta pierde los avisos y deja el lugar vacío (64 septies).
**⚠ A verificar:** las fechas de campaña y de avisos para la segunda vuelta; el reparto del aporte público (acá, igual para todos).
**⚠ A calibrar:** `content/campania/calibracion.yaml`.

## D-090 · El modo libre cambia el escenario, no las reglas — Vigente (provisoria)
**Origen:** Etapa 12D (MOD-01).
**Decisión:**
- **Cuatro ajustes** (economía, deuda, Congreso, provincias) con tres opciones cada uno. Cada opción cambia los datos con los que arranca la simulación, y de ahí en más rigen las reglas de siempre: no hay ventajas escondidas.
- **El Congreso se cambia por los votos,** no por las bancas: se multiplica lo que sacaron los partidos del presidente y el reparto real (D-022) hace el resto.
- **Sin objetivos:** quien juega se pone los suyos.
- **La guía de la primera partida es de la pantalla, no del motor:** marca cada paso cuando se hace de verdad, cambia según el cargo y, una vez terminada o cerrada, no vuelve sola.
**⚠ A calibrar:** los valores de cada opción, en `content/modos/modos.yaml`.

## D-091 · La versión de escritorio se arma con Electron — Vigente
**Origen:** Etapa 12E. Reemplaza a Tauri en la decisión inicial sobre plataformas; el usuario delegó la elección (17/12/2026).
**Decisión:**
- **Electron** (`apps/escritorio`): es la misma web en una ventana. Todo se descarga dentro del proyecto; Tauri pedía instalar Rust y las herramientas de Visual Studio. A cambio, el juego pesa unos 310 MB en lugar de unos 20.
- **El juego se sirve en una dirección privada** (`chorichanta://juego`): no abre puertos, no puede salir a Internet ni navegar a otra página, y la pantalla no tiene acceso a la computadora.
- **Cada partida guardada son dos archivos,** en la carpeta de datos del usuario (`%APPDATA%\Chorichanta\partidas`). Se escriben enteros o no se escriben. Desinstalar el juego no los borra.
- **Cerrar la ventana guarda,** igual que el botón «Salir».
- **Ícono:** la foto que eligió el usuario (`arte/icono.webp`), con un recorte de la cara en los tamaños chicos (`tools/icono.ps1`).
**Pendiente:** firma digital. Sin ella, Windows avisa que no conoce al autor. Cuesta plata por año y, en Steam, no hace falta para publicar (⚠ a verificar).

## D-092 · La música y los clicks los genera el juego — Vigente
**Origen:** pedido del usuario (17/12/2026).
**Decisión:**
- **La música es original:** una milonga en 8 bits de 80 segundos, escrita como notas en `apps/web/src/musica.ts`, que el navegador convierte en sonido al arrancar (1 segundo) y repite sin corte. No hay archivos de audio ni derechos de nadie.
- **Todo lo que se puede tocar hace click;** firmar una decisión o confirmar suena a sello.
- **Volumen por separado** para música y clicks, que se recuerda; en cero, la música ni se genera. Con el juego fuera de la vista, silencio.
- **En el navegador suena desde el primer toque** (los navegadores no dejan antes); en el `.exe`, apenas abre.

## D-093 · Nombres de partidos conocidos, y una UCR partida al medio — Vigente
**Origen:** pedido del usuario (17/12/2026). Cambia una parte de D-012.
**Decisión:**
- **Nombres:** `fl` es La Libertad Avanza; `arc`, Unión Cívica Radical; `mnp`, Peronismo; `iut`, Troskos. Los ids no cambian. Las personas y lo que hacen siguen siendo inventados, y la pantalla de inicio lo aclara.
- **Unión por la Patria** es la centroizquierda del Peronismo (la facción que era La Orga), con **bloque propio** en el Congreso. No es un partido aparte: en las elecciones van juntos. El Peronismo lo conduce Ledesma, y Unión por la Patria, Malvido.
- **La UCR arranca partida:** media gobierna y media tiene su bloque, en contra. El reparto usa la misma regla que cuando un bloque se rompe en la partida (D-047): pueden volver a juntarse, o la otra mitad quedarse con el partido en la interna.
- **La Libertad Avanza no es del Gobierno, pero tiene un acuerdo:** los bloques que comparten interbloque con el del autor suman `voto.interbloque` a sus proyectos. Sigue siendo rival en las elecciones.
- **Las partidas guardadas** toman los nombres nuevos (migraciones de `partidos` y `congreso`), pero no la división.
**Medido (48 partidas por estilo):** la Presidencia quedó bastante más difícil: reelección, prudente 25 % (antes 54 %), computadora 29 % (antes 54 %). ⚠ Pendiente (11E): el presidente casi siempre llega a candidato y pierde con el Peronismo. Bajar la cohesión inicial de la UCR no lo corrigió; falta probar si es por Ledesma, que ahora conduce el Peronismo y es más conocido.
**⚠ Antes de publicar:** revisar con alguien que sepa el uso de nombres de partidos reales en una obra que se vende.

## D-094 · La introducción es una partida de verdad — Vigente
**Origen:** pedido del usuario (17/12/2026).
**Decisión:** un modo más, el primero de la lista y el que aparece elegido si nunca jugaste. Son 18 pasos: cuentan, señalan en la pantalla y esperan a que lo hagas (abrir una pestaña, dar un discurso, contestar un problema). Todo paso se puede saltear. Arranca con la economía ordenada y al terminar la partida sigue.

## D-095 · Cuatro espacios, el PRO y los colores — Vigente
**Origen:** pedido del usuario (17/12/2026). Ajusta D-093.
- **Cuatro espacios nacionales:** la UCR (con la CRE), La Libertad Avanza, el PRO y el Peronismo (con Unión por la Patria). Aparte, los Troskos y los partidos provinciales.
- **PRO** (`pro`): toma parte de los votos de la UCR, La Libertad Avanza y el Peronismo. Pasan a él Ballester, Iturbe y Bertolini. No integra el Gobierno, pero comparte interbloque.
- **La UCR es un solo bloque con el voto dividido** (`voto_dividido`): se sienta y se cuenta junta, y la mitad vota por su cuenta.
- **Colores:** UCR rojo, La Libertad Avanza violeta claro, PRO amarillo, Unión por la Patria azul, Peronismo celeste, Troskos bordó, CRE verde petróleo.
- **Tres legisladores nuevos de La Libertad Avanza:** Ale (diputado, Córdoba), Harina (diputada, Santa Fe) y Mauro (senador, Entre Ríos); así, sin apellido, por pedido del usuario.
- **Dificultad de la Presidencia, corregida:** la UCR ganó en 2027 por más (un 13 % de los votos del Peronismo) y en la segunda vuelta pesa más la aprobación. Reelección en 24 partidas: prudente 63 %, computadora 58 % (antes de D-093, 54 %).

## D-096 · Interfaz nueva y guía que señala — Vigente
**Origen:** pedido del usuario (17/12/2026).
- **Marco** (`marco.css`): madera oscura alrededor y papeles blancos en el medio. Menú al costado con íconos propios, tira con los seis números que más se miran, y noticias o números a la derecha.
- **Las escenas** hechas con Gemini tienen lugar: inicio, escritorio, noche de elección y fin del gobierno.
- **La guía** tiene 33 pasos en nueve capítulos. Oscurece el resto, ilumina lo que explica y lo señala con una tarjeta al lado; avanza sola cuando se hace lo que pide.

## D-097 · Los retratos con nombres inventados se aprovechan — Vigente
- Gemini hizo retratos con nombres que no están en el juego. `arte/reparto.csv` dice qué imagen usa cada personaje (por edad y estilo). Una foto con el nombre exacto del personaje siempre gana.
- `npm run arte` avisa quién sigue sin imagen y saca del juego lo que no es de nadie.

## D-098 · Láminas, logos y emblemas — Vigente
**Origen:** imágenes que el usuario hizo con Gemini (17/12/2026).
- Cada acontecimiento muestra su escena (`pantallas/escenas.ts` dice cuál), y casi todas las secciones tienen una de cabecera. Los medios llevan su logo y los partidos su emblema.
- Todo sale de `arte/` con `npm run arte`. Lo que falte no rompe nada: queda el color.
- Algunos emblemas llevan la sigla anterior (ARC, FL, MNP, IUT; el de Unión por la Patria también dice MNP).
- Con todo el elenco con cara, el instalador pasa a 1.0.0.

## D-099 · La historia argentina, primero verificada y para consultar — Vigente
**Origen:** documentos «maestro» y «de ideologías» del usuario (17/12/2026), Etapa 13A.
**Decisión:**
- **La cronología es contenido** (`content/historia/`), con un sistema propio (`historia`) que no tiene estado ni procesos: nada de la partida la lee todavía. Los escenarios de otras épocas (13C en adelante) van a partir de ella.
- **Los gobernantes se cargaron con fuentes** (anexos de presidentes y de gobernadores de Buenos Aires, «Estado de Buenos Aires» y «Juan Esteban Pedernera», en Wikipedia en español, leídos el 18/12/2026). Donde no coinciden, se anota la discrepancia y no se elige una fecha. Lo que no estaba en esas fuentes dice «a verificar».
- **Partidos, instituciones y hechos** tienen años de conocimiento general, todavía sin cotejar uno por uno: la pantalla lo dice.
- **Rosas figura como gobernador de Buenos Aires** a cargo de las relaciones exteriores, no como presidente. La Confederación y el Estado de Buenos Aires son gobiernos separados entre 1852 y 1861.
- **Cada ficha separa** lo que decía, lo que hizo y el contexto. Las autoridades de transición tienen una ficha corta: no se les inventa un programa.
- **Los gobiernos de facto dicen que no fueron constitucionales.** El terrorismo de Estado se nombra como crimen, con las condenas que tuvo.
**Pendiente:** fuentes primarias (Archivo General de la Nación, Biblioteca Nacional) para lo que sigue «a verificar».

## D-100 · Lo que un gobierno dice y lo que hace — Vigente
**Origen:** documento de ideologías del usuario, Etapa 13B.
**Decisión:**
- **Lo que se dice** es la ideología del personaje (D-021). **Lo que se hace** se mide: cada medida de un presidente o un gobernador deja una marca en los cinco ejes. Las leyes traen su orientación; lo que se hace sin ley se lee en `content/doctrina/medidas.yaml`. Los nombramientos no cuentan, porque reflejan las ideas del nombrado. Lo reciente pesa más: cada mes se olvida un 8 %.
- **Hay contradicción** cuando lo que se hace va para el otro lado de lo que se dice, y lejos. Ir más lejos para el mismo lado no lo es.
- **Consecuencias:** los que comparten la idea traicionada, empezando por el propio partido, bajan su opinión, y eso mueve la cohesión del partido, los votos y las internas. Los medios lo publican con sus argumentos: qué se dijo, qué se hizo y con qué medidas. El mismo reproche no vuelve antes de 150 días.
- **Los suyos le proponen** al jugador lo que va con sus ideas y se puede hacer hoy, con los datos ya cargados. Puede hacer otra cosa, y paga el costo.
- **Pantalla:** «Tu rumbo» en el Escritorio (lo que decís, lo que hacés y tu partido, eje por eje) y «Te proponen los tuyos» en Gobernar.
**Medido (24 partidas por estilo):** no cambia la dificultad; el estilo de mano dura recibe en promedio un reproche por año, por gobernar de forma decisionista diciéndose republicano.
**⚠ A calibrar:** la orientación de cada medida y los umbrales.

## D-101 · El país vivo: compromisos, agenda, gabinete, críticas, Estado, legado y dificultad — Vigente
**Origen:** plan integral coordinado del usuario (Claude, ChatGPT y Gemini), puntos 1 a 30. Rama `claude/pais-vivo`, sobre `interfaz-centro-de-gobierno` de ChatGPT.
**Decisión:** ocho sistemas nuevos, separados en módulos y sin tocar los de ChatGPT salvo donde se indica:
- **`compromisos`:** promesas y acuerdos con fecha, autor, destinatario, objetivo, plazo, recursos, qué pasa si no se cumplen y estado (pendiente, en ejecución, cumplido, incumplido, renegociado).
  - Se cumplen haciendo algo concreto antes del plazo; un compromiso de «no hacer» se rompe haciéndolo.
  - Quien recibió la promesa, y los testigos, lo recuerdan cuatro años.
  - La credibilidad sale de lo cumplido y lo incumplido, y cada promesa rota hace que la próxima pese menos.
  - Las promesas de los discursos (`palabra`) también quedan registradas.
  - Los personajes que maneja la computadora cumplen según su honestidad.
- **`audiencias`:** gobernadores enojados, dirigentes de grupos con malestar y periodistas piden reunión, cada uno con motivo, urgencia, fecha, duración, objetivo y lo que pasa si no se los recibe.
  - Se puede acordar (queda un compromiso), escuchar, posponer una vez o rechazar.
  - Recibir usa un turno de la agenda semanal. Hay tope de pedidos, espera entre pedidos de la misma persona y 30 días de gracia al asumir.
- **`gabinete`:** el descontento de un ministro sale de la desconfianza hacia el presidente, de la distancia entre sus ideas y lo que el Gobierno hace (ideología efectiva, D-100) y de su ambición; la lealtad lo frena.
  - Puede marcar diferencias en público o filtrar, si es poco honesto.
  - Puede amenazar con renunciar: retenerlo obliga a seis meses de respaldo; si se lo ignora, renuncia.
  - Dos ministros que no se soportan piden que el presidente elija o medie.
- **`criticas`:** cada crítica dice quién, a quién, qué decisión, argumentos, fundamentos, pruebas, consecuencias y propuesta. Las pruebas van en siete niveles, de la opinión al hecho comprobado. Hay tres fuentes:
  - medidas que los controles de legalidad marcan: el crítico cita los mismos artículos;
  - medidas contra las ideas del crítico: es una opinión;
  - acusaciones contra funcionarios, ciertas o falsas según la honestidad del acusado.

  Se puede defender, rectificar, desmentir con datos (sirve solo si es falsa) o no contestar.
- **`gestion`:** una ley promulgada pasa por aprobada, reglamentada (CN art. 99 inc. 2), en ejecución, implementada, suspendida o derogada. Avanza según la capacidad del área, que depende de la base, del ministro y de si está vacante.
  - Reglamentar es una acción del presidente.
  - Una ley sin reglamentar a tiempo se reprocha una vez.
- **`legado`:** foto del país al asumir y al irse; juicio por siete áreas y por cada sector social, con la misma vara que usa ese sector para protestar.
  - No hay un puntaje único.
  - Un gobierno de facto es −1 en instituciones y en derechos, y ningún resultado lo compensa.
- **`dificultad`:** Normal, Realista o Histórico. No cambia los números del país: cambia el rencor, la presión (pedidos, críticas, gabinete), la iniciativa propia de los demás y la tolerancia a las contradicciones. Se elige al empezar; la introducción juega en Normal.
- **Historia:**
  - `historia/doctrinas.yaml`: 23 corrientes de gobierno que cubren a los 66 gobernantes, con su modelo económico, el Estado, las instituciones, la posición internacional, la base, los aliados, los opositores, las prioridades y las contradicciones. Su ubicación en los cinco ejes está marcada como estimación, no como dato.
  - Medios por época: sin radio antes de 1920 ni televisión antes de 1951.
  - `historia/escenarios.yaml`: 13 escenarios diseñados, no jugables todavía. El de 1976 no se juega desde el gobierno.

**Cambios en sistemas de ChatGPT (mínimos):**
- `ejecutivo`: efecto `usar_agenda`.
- `modos.crearPartida`: parámetro `dificultad`.
- `medios`: titulares de los hechos nuevos.
- `actores/ia`: umbral de iniciativa según la dificultad; con Realista, idéntico.

**Partidas guardadas:** los sistemas nuevos se inicializan solos en partidas viejas. No hay cambio de formato.
**Medido:** los sistemas nuevos agregan un 3 % al tiempo de simulación por año.
**⚠ A calibrar:** todos los números de `content/compromisos`, `audiencias`, `gabinete`, `criticas`, `gestion` y `dificultad`.
**⚠ Coordinación con ChatGPT:**
- que los efectos económicos de una ley crezcan con su ejecución (`avanceDe`);
- instituciones por época, para que los escenarios históricos sean jugables;
- pantalla del legado en el archivo (`legados(sim)` en la vista);
- carrera después de la presidencia.

## D-102 · Pruebas largas sin jugador e informe para ChatGPT — Vigente
**Origen:** plan integral coordinado, puntos 31 a 34.
**Decisión:** `npm run largo` juega 20 años sin el jugador, con tres semillas, y cada año revisa:
- que ningún indicador quede fuera de un rango plausible;
- la cantidad de elecciones, mandatos, leyes, eventos (y el más repetido), compromisos, audiencias, crisis y críticas;
- la memoria de más de tres años;
- el tiempo por año y el tamaño de la partida.

En los cortes de 1, 5, 10 y 20 años comprueba además que guardar y seguir dé lo mismo. El informe para ChatGPT queda en `docs/INFORME-CLAUDE-PARA-CHATGPT.md`.
**Medido:** sin valores absurdos y guardar y seguir idéntico en los 12 cortes. Al año 20, cada año tarda 4–5 s (al principio, 1,3 s) y la partida pesa 15 MB. El perfil apunta a la iniciativa del Congreso, que recorre todos los proyectos acumulados, y al registro de hechos del núcleo. Se deja como coordinación con ChatGPT.

## D-103 · Gobernar la historia: los 66 mandatos como historia alternativa — Vigente
**Origen:** código de ChatGPT («CHORICHANTA-Historia-Jugable-Codigo.zip», sobre 70b3ced), integrado y corregido por Claude.
**Decisión:** cualquiera de los 66 gobernantes del archivo se puede jugar desde «Gobernar la historia». El jugador toma su nombre, su cargo y la ideología de su corriente (D-100). Las instituciones siguen la época:
- los gobiernos constitucionales tienen Congreso;
- los de facto y el de Guido lo tienen clausurado, con el **Consejo de transición** (cuatro resoluciones en orden, que adelantan la reapertura sin borrar responsabilidades);
- Rosas y los gobiernos bonaerenses no tienen Congreso nacional; la Confederación de Urquiza lo tiene desde el 22/10/1854.

Es **historia alternativa**, y así se dice en pantalla: el motor sigue con su país contemporáneo ficticio (economía, actores secundarios, provincias, leyes y calendario de 2027). Lo que cambia es quién gobierna y qué instituciones funcionan.
**Fechas:** el motor conserva su calendario. Todo lo que ve el jugador va en el calendario histórico, corrido por un desfase fijo en días (`desfaseHistorico`):
- en la vista, `fechaAR` y `aCalendario`;
- en los textos que escribe el motor, `fechaTexto`;
- en los campos de fecha, `aMotor`.

Quedan con el año del motor los números de año escritos dentro de algunos nombres (por ejemplo, «Presupuesto 2028»). Los días de la semana siguen al calendario histórico, pero una regla de «lunes o viernes» se cumple sobre el día del motor y puede no coincidir con el que ve el jugador.
**Coeficientes:** los plazos del Consejo, la legitimidad al reabrir y los expedientes del gabinete de facto están en `content/modos/transicion.yaml`. El tope del recorte de gasto discrecional está en `content/fiscal/recortes.yaml`. Todo ⚠ a calibrar.
**Congreso:** una sola lista (`requiereCongreso` en `core/regimen.ts`) dice qué necesita Congreso y elecciones. La usa el motor para rechazarlo y el menú para esconderlo.
**Además:** presupuesto de continuidad de facto (sin ley ni nuevo endeudamiento), recorte de gastos discrecionales, fundamentación escrita en vetos, remociones y leyes ómnibus, y buscador del archivo de la partida.
**Fuera de alcance:** las instituciones y la economía de cada época (13C, 13G). Los escenarios descriptivos (`content/historia/escenarios.yaml`) siguen con `jugable: false`.

## D-104 · Continuidad presidencial y archivo económico documentado
**Decisión:** separar las fechas alternativas de elecciones y asunciones presidenciales de la renovación legislativa del motor. Los mandatos históricos toman como inicio la fecha del escenario; el plazo se calcula por meses. El fin real de un gobierno no fuerza una renuncia, muerte ni golpe. Tras una reapertura institucional histórica, se programa una elección civil simulada en un plazo de seis meses, sin legitimar retrospectivamente el gobierno de facto.
**Modelo:** calendario presidencial, renovación de cámaras con bancas vencidas, candidaturas, campaña y sondeos comparten la nueva fecha. El calendario legislativo sigue aproximado. La primera elección de transición no admite al titular de facto inicial; es una decisión de diseño, no una norma histórica universal.
**Archivo:** `historia/indicadores.yaml` guarda cifras oficiales con año, indicador y edición de la fuente, aparte del motor calibrado. Los años ausentes carecen de cifras, no se interpolan.
**Compatibilidad:** la nueva propiedad del calendario es opcional; las partidas históricas anteriores la reconstruyen en el primer día de funcionamiento electoral.

## D-105 · Portada cinematográfica y competencias históricas — Vigente
- Escena de despacho argentina original (no reproducción de otro juego ni reconstrucción arquitectónica). Vista hacia el Cabildo y Plaza de Mayo; paneo horizontal de una ilustración en vídeo local, con pausa y respeto a movimiento reducido.
- Selector de partida por escenario, personaje y dificultad; archivo histórico filtrable por mandato, época y régimen, con competencias antes de iniciar.
- La jurisdicción histórica se distingue de los límites modernos. Mapas con leyendas del fascículo de formación territorial del IGN/ANIDA.
- Gobernaciones de Buenos Aires: la presidencia es un rol interno reutilizado, no el cargo de Rosas; aduana propia jugable, sin coparticipación moderna ni facultad de intervención federal. Control fiscal y electoral depende del régimen.

## D-106 · Nueva partida, opciones de audio y composición social diaria — Vigente
- El catálogo, las opciones de cada modo, personajes y dificultad realista predeterminada no cambian. Nueva partida reutiliza la estructura de selección de Historia, pero Historia no se modifica.
- Portada de navegación vertical; Configuración recuerda localmente volumen, pista y movimiento. Reproducción rotativa de cuatro composiciones originales o pista individual. No se agregan dependencias ni audio de terceros.
- A pedido del usuario, excepción explícita de visualización a D-010: Sociedad incluye **estimaciones del modelo**, no informes oficiales, por día simulado. La indigencia se resta de la pobreza total para separar categorías; la población no pobre se distribuye según las proporciones existentes. Se mantienen los cinco estratos subyacentes y la movilidad mensual del motor; la vista combina vulnerable y media en «Ingresos medios» con desglose. La población fija de referencia (Censo 2022) no simula demografía histórica. No se modifica el estado guardado, las encuestas ni los coeficientes.
- Arte: se redibujaron los 81 retratos ficticios de `apps/web/src/arte/retratos/`, manteniendo los 58 históricos sin cambios. Herramienta de generación de imágenes integrada, nueve atlas 3×3, cada uno basado en las imágenes originales y el estilo de `historico_rosas.jpg`: grabado litográfico, tinta fina, color acuarelado apagado, papel sutil; mantener identidades, edades, vestimenta, expresiones y posiciones de cada personaje. Extracción de las celdas a JPEG de 320×320. Variaciones artísticas menores son posibles.

## D-107 · Ambientación económica e institucional histórica — Vigente
**Nota:** ChatGPT la publicó como D-103, un número ya usado. Es anterior a D-104.
**Decisión:** ampliar la selección de gobernantes con perfiles iniciales calibrados, contexto de época, restricciones institucionales y expedientes económicos jugables. El escenario habitual no recibe esas restricciones. Los datos simulados se identifican como tales y no se presentan como cifras históricas oficiales.
**Alcance:** las reglas históricas son aproximaciones; la moneda nominal interna, la cartografía y el elenco secundario siguen reutilizando el motor común. Ver `docs/INFORME-AMBIENTACION-HISTORICA.md`.
**Reforma constitucional:** los plazos y la cantidad de convencionales están en `content/congreso/reformas.yaml`; las respuestas a los expedientes de época, en `content/historia/ambientacion.yaml`.

## D-108 · Personas reales: sin delitos inventados — Vigente
**Problema:** desde que los ministros de una partida histórica tienen nombres reales, el juego les inventaba denuncias de corrupción y a veces las daba por ciertas. Con el gobernante ya podía pasar.
**Decisión:** `esPersonaReal` (`sistemas/comun/gobierno.ts`) reconoce al gobernante de la partida histórica y a los ministros documentados. Sobre ellos:
- no hay acusaciones al azar (`criticas`) ni investigaciones periodísticas (`medios`);
- no pueden quedarse con parte de la obra pública (`justicia.cobrar_retorno`), ni siquiera si los maneja el jugador;
- lo inventado en una partida guardada antes de esta decisión no sigue su curso si todavía no llegó a la Justicia.

Siguen las críticas a las medidas que toma el jugador y las consecuencias legales de sus actos, como desobedecer un fallo. Los personajes ficticios no cambian.
**Aviso:** la portada dice que todo es inventado, también con nombres reales. El selector histórico lo repite.
**Recortes:** `fiscal.reducir_gasto_discrecional` y `presupuesto.desafectar` comparten tope y piso (`motivosRecorte`). Antes, desafectar se podía repetir el mismo día hasta vaciar una partida.

## D-109 · Condiciones reales de asunción e íconos de modo — Vigente
**Problema:** una partida histórica arrancaba con el perfil de su época, sin informes previos, y los informes seguían los meses del motor. Menem empezaba con 38 % mensual, y el esquema no admitía más de 100 %.
**Datos:** `content/historia/asunciones.yaml` tiene los 66 mandatos y cuatro indicadores: inflación, reservas, deuda y resultado fiscal. Cada dato lleva período, valores, unidad, cobertura, fecha de publicación (si se conoce) y fuente. Lo que no tiene fuente comparable dice `no_documentado`. El contenido se rechaza si un período no había terminado al asumir.
**Heredado y sabido son dos cosas:**
- el motor arranca con el último mes completo, se haya publicado o no;
- el jugador ve solo lo publicado. Los informes siguen los meses de la época (`informacion.desfase`). Si la fecha de difusión no está documentada, se estima con la regla de siempre y se aclara;
- el mes de la asunción se mide entero: los días previos al ritmo heredado y el resto, según la partida.

**Qué calibra el motor (`uso: motor`):** la inflación y las reservas, si son de los 45 días previos; la deuda bruta y el resultado fiscal, del último período publicado antes de asumir. Reservas y deuda entran como % del PBI. El gasto se ajusta para dar ese resultado. Lo demás es una estimación de `ambientacion.yaml`, y la pantalla lo dice.
**Qué no calibra (`uso: archivo`):** las reservas de fin del año anterior, la deuda que es solo externa y las cifras cuestionadas (INDEC, 2007 a 2015).
**Alta inflación:** con 10 % mensual o más la gente espera la última cifra, y entre 20 % y 50 % el dólar oficial pasa a seguir a los precios (⚠ a calibrar, en `arranque`). La tasa mantiene la tasa real del perfil. Nada fuerza lo que pasó después: los 196,6 % de julio de 1989 y los 25,5 % de diciembre de 2023 no están en el arranque.
**Topes del esquema:** se ampliaron los de inflación, expectativa, ritmo del dólar y tasas. Son controles de carga: los valores del modo normal no cambiaron.
**Compatibilidad:** las partidas históricas anteriores no tienen `historico.asuncion` y siguen como estaban.
**Íconos:** cada modo tiene el suyo en la lista de Nueva partida (`modo_*` en `Icono.tsx`) y no cambia con el personaje. «Argentina histórica» lleva el de archivo.

## D-110 · Portada: el despacho estilizado — Vigente
**Decisión:** reemplaza a la portada de D-105. La escena es el despacho de `CHORICHANTA-Inicio-Despacho.mp4`, con el menú escrito directo sobre la puerta: sin panel ni cajas. La opción activa lleva una línea dorada y más contraste, también con teclado (flechas, Inicio y Fin).
**El video:** el archivo disponible traía el menú grabado. Se le borró el texto cuadro por cuadro con los píxeles vecinos (`despacho-estilizado.mp4`), sin redibujar nada. Si aparece `CHORICHANTA-Estilizado-Fondo.mp4`, se reemplaza ese archivo y su `.jpg`, sin tocar código.
**Respaldo:** sin movimiento, o si el video no carga, queda el fotograma fijo. La opción sigue en Configuración.
**Título:** usa Bodoni si la computadora la tiene y, si no, una serif equivalente. No se incluyó ninguna tipografía nueva.

## D-111 · Gobernar sin Congreso: firmar, poder y hacer cumplir — Vigente
**Problema:** en un gobierno de facto, las medidas que van por ley se rechazaban y las demás se juzgaban con la Constitución de hoy.
**Decisión:** mientras no hay Congreso (`dictaduraVigente`), el presidente firma **normas con fuerza de ley**. Usan el mismo camino que una ley promulgada (`congreso.leyPromulgada`), así que cada sistema aplica su medida y no hay reglas duplicadas. Cualquier medida que antes iba por ley sale como norma propia, y `ejecutivo.dictar_norma` permite redactar una con texto libre y hasta seis medidas.
- **Efectos:** el texto se guarda tal cual; solo cambian el país las medidas. Sin medidas, es una declaración y se dice. «Ver qué cambia» ensaya la medida en una copia de la partida (`ensayo.ts`) y muestra el antes y el después. Sirve para todas las acciones; en un proyecto de ley, muestra qué pasaría si se promulga.
- **Marco jurídico:** `content/ejecutivo/gobierno_de_facto.yaml` dice qué se invocaba en cada fecha y qué autoridad limitaba (⚠ a verificar). Reemplaza a los controles constitucionales, salvo los que juzgan un delito. No legitima nada: cada norma le cuesta a la legitimidad.
- **Cumplimiento:** firmar no es hacer cumplir. Sin fondos, sin gobernadores o sin apoyo, la norma queda firmada y trabada, con el motivo; se reintenta cada semana.
- **Derogar y modificar:** derogar vuelve atrás lo que se puede, si otra norma posterior no decidió lo mismo. Lo que no tiene vuelta, queda y se dice. Un presidente constitucional también puede derogar sus decretos.
- **Cambio de régimen:** las normas siguen vigentes; con el Congreso en funciones, solo otra ley las deroga.

## D-112 · Una sola tabla de jurisdicciones para el mapa y las reglas — Vigente
**Problema:** el mapa decía «territorio nacional», pero el motor les daba a esos territorios bancas, gobernador electo y coparticipación.
**Decisión:** `core/jurisdicciones.ts` tiene desde cuándo cada una es territorio y provincia, con su ley. La usan el mapa, el Congreso, los gobiernos provinciales y el fisco. Lo que no es provincia no tiene bancas, ni gobernador propio, ni parte de los impuestos: la administra la Nación.
- **Buenos Aires separada:** del 11/9/1852 al 21/10/1860, cuando juró la Constitución. Antes figuraba hasta diciembre de 1861.
- **Territorios:** desde el 16/10/1884 (Ley 1532), no desde el 1 de enero de ese año.
- **Nueva provincia:** el día de su ley recibe bancas según cómo vota, hasta la próxima renovación. Tierra del Fuego lo hace en 1990, durante Menem.
- **Mapa:** sobre los contornos se dibuja lo que estaba fuera del control efectivo en cada período (`frontera.ts`). Es aproximado y lo dice; el atlas del IGN sigue siendo la referencia.
**Compatibilidad:** las partidas históricas ya guardadas conservan sus bancas.
**Falta:** gobernadores de territorio designados por el presidente, el Territorio de los Andes (1900–1943) y límites provinciales distintos de los actuales.

## D-113 · Expedientes, inhabilitaciones y conspiraciones — Vigente
**Problema:** había causas penales, acontecimientos y crisis de gabinete, pero cada uno por su lado. Un inhabilitado temporario quedaba impedido para siempre y las partidas históricas no tenían altercados.
**Decisión:** el sistema `control` une lo que ya existía, sin repetirlo. Una obra frenada lleva a una auditoría; la auditoría debilita al ministro (la relación la usa `gabinete`); la denuncia puede hacer romper al gobernador; la causa la juzga `justicia`.
- **Probabilidad:** sube si la obra pública perdió peso en el gasto, si el ministro es poco honesto y con la dificultad. Los números están en `content/control/control.yaml` (⚠ a calibrar). La plata desviada es una parte de un mes de obra pública y sale del Tesoro.
- **Etapas distintas:** obra frenada, auditoría, denuncia, investigación, y después archivo, absolución, sanción o condena con inhabilitación. Justicia explica qué significa cada una. Lo archivado puede volver, una sola vez, cuando gobierna otro o vuelve el Congreso.
- **Inhabilitación:** quien la tiene no asume ni se postula mientras dure. Al cumplirla, puede volver.
- **Personas reales:** nunca son acusadas (D-108). En su lugar responde un funcionario inventado.
- **Conspiraciones:** solo con gobernabilidad muy baja. Siempre hay dos avisos, con al menos 60 y 45 días entre uno y otro, y decisiones para desactivarlas. Después de un intento hay una pausa de 900 días. Si triunfa, asume la línea sucesoria.
- **Pausas:** después de una corrida, un default o una conspiración no se abre un expediente por 75 días.
- **Altercados de época:** `content/eventos/historia.yaml`, con los años en `historia`. La partida actual no los usa, y las históricas guardadas antes siguen sin ellos.

## D-114 · Desempleo, pobreza, salario, actividad y población al asumir — Vigente
**Problema:** la ficha de asunción (D-109) solo tenía inflación, reservas, deuda y resultado fiscal.
**Decisión:** se suman seis indicadores en `asunciones.yaml`, con período, unidad, cobertura y fuente. Quien no tiene una fuente comparable figura como «No documentado».
- **Calibran** desempleo, pobreza e indigencia, si la medición terminó como mucho 320 días antes de asumir. Son del INDEC: desempleo desde 1982, pobreza e indigencia desde 1988.
- **No calibran**, solo informan: salario mínimo (desde 1965, en la moneda de la época) y los datos reconstruidos después (PBI y población del Banco Mundial, desde 1960). Estos últimos van aparte: ese día nadie los conocía.
- **Publicación:** la fecha se estima con `demoras` y se marca como estimada (⚠ a verificar). Por eso Milei arranca con 5,7 % de desempleo, pero ve 6,2 %: el dato nuevo salió después.
- **Rótulo corregido:** el portal de datos pone cada semestre de pobreza en la fecha del siguiente. Acá figura el período que mide.
- **Sin cargar:** pobreza de 2007 a 2015 (el INDEC no tiene una serie válida), los censos posteriores a 1869 y las cifras de 1869 son a verificar.

## D-115 · Proyectos propios, gasto por ley y qué resultado cambia — Vigente
- **Redactar un proyecto de ley:** con título, texto y una o más medidas (antes exigía dos). El texto queda en el expediente; solo las medidas cambian la simulación.
- **Gasto por ley** (`fiscal.ley_de_gasto`): alcanza a jubilaciones, programas sociales y salarios públicos, que el presidente no puede tocar solo. Empieza en Diputados y rige al promulgarse. Si sube, amplía el crédito hasta fin de año.
- **Antes de decidir**, «Ver qué cambia» muestra el ahorro o el costo mensual y el déficit o superávit, separando el resultado primario (sin intereses) del financiero (con intereses).
- **Nombres:** los relatos y Justicia muestran el partido junto al nombre.
- **Medios de época:** la pantalla de Medios y las invitaciones respetan cuándo empezó cada formato.

## D-116 · Poder supremo de los gobiernos de facto y de Rosas — Vigente
**Pedido del dueño:** los gobiernos de facto no tienen límites institucionales; Rosas tampoco, por las facultades extraordinarias y la suma del poder público.
**Reemplaza**, en D-111, los límites por materia y la resistencia de gobernadores o de la administración, para estos gobiernos.
**Decisión:** `poderSupremo` (`core/regimen.ts`) vale para todo gobierno de facto, histórico o ficticio, y para Guido, que gobernó con el Congreso cerrado: en todo el país. Para Rosas, vale en Buenos Aires: las otras provincias siguen siendo autónomas y solo le delegan las relaciones exteriores.
- **Nadie lo frena:** lo que firma es válido sin refrendo, sin Senado, sin Corte y sin acuerdo de las provincias. Ningún control lo marca como discutible. Un retorno (coima) sigue siendo un delito.
- **Facultades nuevas:** remover y nombrar jueces de la Corte, designar embajadores en el día, sumar legisladores al Gabinete, recortar sin el tope por vez y cambiar la Constitución por un acta institucional (D-107 sin Convención). Todo entra también en una norma redactada.
- **Qué sigue contando:** la plata del Tesoro, la economía, las protestas, la legitimidad y el registro. Las causas cerradas por decreto pueden volver y los jueces sin acuerdo dejan su cargo cuando vuelven las instituciones.
- **No heredan ese poder** López y Planes, el Estado de Buenos Aires, el Director Provisorio ni la Confederación antes de su Congreso: conservan sus límites.
- La represión no es una herramienta ni da ventajas.

## D-117 · Antes de Roca, el mapa termina en la frontera — Vigente
**Problema:** hasta 1884 se dibujaba el país de hoy, con la Patagonia pintada de gris y sus provincias actuales.
**Decisión:** hasta el 16/10/1884 el mapa termina en la línea de fuertes de cada momento. La Patagonia, la Pampa y el Chaco quedan afuera, como fondo, con el nombre de los pueblos que vivían allí, y el cuadro se acerca a las provincias de entonces. Después de 1879 la frontera baja al río Negro. Desde la Ley 1532 se ve el país entero, con los territorios nacionales rayados.
- Las Malvinas van en un recuadro: estaban ocupadas desde 1833.
- La ficha de cada provincia ya no muestra la población actual en partidas anteriores a 1991.

## D-118 · Medidas: ensayo, confirmación única, recibo y registro — Vigente
**Problema:** después de «Hacerlo» la pantalla volvía a la grilla sin decir qué había pasado, y con varias decisiones por vencer había que pulsar «Avanzar un día» tantas veces como decisiones hubiera, sin que pasara ningún día.
**Decisión:**
- **Antes:** «Ver qué cambia» dice quién decide, cuándo rige, qué reuniones usa, el estado actual y el propuesto, y lo que puede pasar después con su plazo. Nunca promete un número. Los textos están en `content/ayuda/medidas.yaml`; un test exige que toda medida de la Presidencia tenga los suyos.
- **Al confirmar:** cada confirmación lleva una clave. La misma clave no se ejecuta dos veces, ni con doble clic ni después de guardar y cargar.
- **Después:** un recibo queda a la vista hasta que se cierra, y el sistema `registro` guarda cada medida con su número. Distingue en vigor, en trámite, en espera, sin efecto, rechazada y terminada, mirando el proyecto o la norma reales.
- **Reloj:** las decisiones que vencen al día siguiente avisan juntas. La segunda vez, el día pasa.
- **Economía:** cada cuenta se explica en una frase, hay un glosario, el último punto del dólar es el de hoy y cada serie dice de cuándo es su último dato. Precios y salarios se dibujan según el mes que miden, no el día en que se publicaron.
- **Presupuesto:** jubilaciones, programas sociales y salarios explican por qué no tienen recorte directo y ofrecen «Modificar por ley» con la partida ya elegida.

## D-119 · Tasas, causas y el dólar de cada época — Vigente
- **Impuestos:** todo proyecto dice de qué tasa parte y a cuál llega («de 21 % a 17,85 %»). El cambio es una proporción, no puntos, y el formulario lo explica. La ley deja la tasa donde dijo, aunque haya cambiado mientras se votaba, y el archivo lo registra. No se puede mandar otro proyecto propio sobre el mismo impuesto mientras el primero está en trámite, ni bajar del piso. En partidas históricas se usa un índice (100 al empezar): las tasas actuales no describen otra época.
- **Riesgo país y brecha:** «Por qué se movió» reparte el cambio de las últimas semanas entre las causas del propio modelo (reservas, confianza, inflación, cuentas, deuda, mundo) y llama «humor del mercado» a lo que no explican. Un test comprueba que, sin decisiones, el riesgo de la partida normal no sube por inercia. No se tocó ningún coeficiente.
- **Dólar:** diez asunciones tienen el dólar documentado: cinco con el mayorista del BCRA (Milei, $ 364,41 el 7/12/2023) y cinco con la paridad de la Ley 23.928. Esas partidas muestran pesos y dólares reales. Las demás siguen con un índice de base 100, que se llama así. Es un cambio de unidades: la economía del motor es la misma.

## D-120 · El día que se vota, y el Senado de cada época — Vigente
- **Escena:** cuando vota la Cámara del jugador (modo Congreso), o algo propio de la Presidencia (sus proyectos, una insistencia, un decreto en revisión, una moción), el reloj se detiene y se ve banca por banca. El color dice de quién es la banca (azul, tu bloque; rojo, los demás) y el signo dice qué votó: ✓, ×, –, ○. Muestra quórum, mayoría necesaria, partidos con nombre completo, votos nominales con su razón y qué sigue. Se puede saltar o desactivar en Configuración. Sin Congreso no se simula ninguna sesión.
- **Razones:** salen de lo que el motor pesa: un compromiso, el gobernador, el bloque o las ideas. El color del bloque no decide el voto.
- **Nombres:** los relatos ponen el nombre completo del partido, y «sin partido» a quien tiene un cargo político y ninguno.
- **Senado:** hasta la reforma de 1994, dos senadores por provincia para quien controla la Legislatura; después, tres. ⚠ Los terceros asumieron entre 1995 y 2001: se usa la primera fecha. Las partidas guardadas conservan sus bancas.

## D-121 · La historia real es el punto de partida, no un guion — Vigente
**Decisión:** el sistema `hitos` trae 53 hechos fechados (`content/historia/hitos.yaml`), de la Ley de Aduanas de 1835 al DNU 70/2023: por lo menos uno en casi todos los gobiernos largos. Cada uno llega el día que ocurrió, se decide, y después se cuenta qué pasó de verdad.
- **Ninguno se fuerza.** Si la partida lo volvió imposible, no ocurre y queda escrito por qué: sin Convención no hay artículo 14 bis; si Entre Ríos sigue con Rosas, no hay Pronunciamiento ni Caseros.
- Lo que firma el Presidente usa las medidas de siempre, con los mismos límites. El resultado de una batalla depende de la gobernabilidad, no de un sorteo.
- La represión nunca mejora la imagen ni la confianza (test), y los hechos más graves —Plaza de Mayo, Cordobazo, la visita de la CIDH, Malvinas, la autoamnistía— se cuentan sin sátira.
- La escena de las *Bases* se puede saltar y no cambia ninguna regla. Alberdi y Urquiza no se encuentran: fue una carta.
- Urquiza gobierna sin Congreso hasta el 22/10/1854 y con Congreso desde ese día, en la misma partida (test).
- Una partida guardada antes de esto no recibe de golpe los hitos viejos.
- ⚠ Fechas y efectos a verificar y calibrar.

## D-122 · Informes reservados que pueden estar equivocados — Vigente
**Decisión:** el sistema `inteligencia` mira lo que pasa de verdad en la simulación (un ministro por irse, un gobernador por romper, una protesta, una conspiración, las reservas, los precios, la oposición) y lo cuenta a través de una fuente. Cada fuente acierta una proporción distinta de las veces y declara su nivel: confirmado, indicio, rumor o especulación.
- El informe nunca dice si es cierto. Verificarlo usa una reunión y tarda doce días.
- Ninguna regla del motor le cree a un informe: solo informa.
- No acusan a nadie de un delito, y de personas que existieron solo hablan de política (D-108).

## D-123 · Salud, sucesión, archivo completo y libro de la partida — Vigente
- **Salud:** quien gobierna puede enfermarse, según la edad. Siempre hay dos avisos antes de poder perder el cargo por incapacidad, y el reposo cuesta las reuniones de la semana. Un presidente de la computadora puede morir en el cargo. Después decide la línea de sucesión que ya existía. No se aplica a personas reales: no se les inventa una enfermedad.
- **Archivo:** pasa de una docena de tipos de hecho a más de cuarenta, con su título en palabras.
- **Libro de la partida:** un capítulo por gobierno, con lo que pasó y cómo dejó el país, y al final lo que fue distinto de la historia real. Sale del registro de la partida: no inventa nada.

## D-124 · Territorios nacionales, un ejercicio para aprender y detalles de pantalla — Vigente
- **Territorios:** se suma el Territorio de los Andes (1900–1943) a la tabla, al mapa y a la lista. El Presidente nombra a los gobernadores de los territorios por tres años: quien recibe el cargo lo agradece y quien lo pierde no. La ley pedía acuerdo del Senado; el juego lo da por obtenido y lo dice. ⚠ Fechas a verificar.
- **Aprender a jugar:** una cuenta chica (recauda 100, gasta 110) con cuatro salidas. Cada una dice cómo se cubre el déficit y quién lo paga; ninguna es la correcta. Se agregan el veto, las competencias y el recibo de cada medida.
- **Pantalla:** la portada dice qué partida abre «Continuar» y cuándo se guardó; Nueva partida explica la dificultad y ya no repite el modo.
- **Imágenes:** `docs/08-INVENTARIO-DE-IMAGENES.md` dice de dónde salió cada una. No se reemplazó ninguna.
