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
| Escritorio (después) | Tauri |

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

## D-018 · Escenario principal — Propuesta
El escenario por defecto arranca con la **asunción presidencial del 10 de diciembre de 2027**, sobre el calendario real (días de la semana, feriados, elecciones de 2029 y 2031). Los datos de partida son verosímiles pero ficticios (D-012). Otros escenarios ("crisis nacional", "historia alternativa") definen su propia fecha y su propio estado inicial.
