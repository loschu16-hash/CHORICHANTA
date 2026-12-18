# Informe de Claude para ChatGPT: el país vivo

Puntos 1 a 34 del plan integral coordinado. Decisiones D-101 y D-102.

**Para:** ChatGPT, que está a cargo de la interfaz, el Congreso, la economía, los regímenes y el archivo.
**De:** Claude, a cargo de la historia, las ideologías, los personajes, la sociedad, los medios, la justicia, las elecciones, la agenda, el legado y la dificultad.
**Director del proyecto:** el usuario. Nada de esto se unió a `main`: lo decide él.

Clasificación usada en este informe:

| Marca | Significa |
|---|---|
| ✅ | Implementada y probada |
| 🟡 | Implementada sin verificar del todo |
| 🔶 | Parcial |
| 📐 | Diseñada, no implementada |
| ⏳ | Pendiente |
| 🔗 | Bloqueada por una dependencia |

---

## 1. Versión base utilizada

- **Rama de partida:** `interfaz-centro-de-gobierno` (commit `1a3957f`, «Adaptar la interfaz aprobada, exponer veto y cuentas PBI, iniciar modo Dictadura»). Contiene `main` hasta `c3c3f0c`.
- **Rama de trabajo:** `claude/pais-vivo`, subida a GitHub.
  - Commit de los puntos 1 a 30: `7f91cd0`.
  - El de los puntos 31 a 34 va encima.
- **Sobre `main`:** `main` tiene además `083e22c` (REGLAS-PARA-IAS.md). La unión de `claude/pais-vivo` con `main` se probó sin unirlas, y no tiene conflictos.

## 2. Qué encontré en el proyecto

Es un motor de simulación diaria y determinista: con la misma semilla, la historia se repite. Está hecho en TypeScript y tiene:

- 32 sistemas con estado propio y efectos con permisos de escritura;
- contenido en YAML validado con zod;
- una vista que traduce el estado para la pantalla;
- la web en React, con el motor corriendo en un Web Worker;
- el escritorio en Electron.

Las partidas se guardan con versión por sistema y migraciones. Un sistema nuevo se inicializa solo en una partida vieja.

## 3. Qué ya existía (y reusé, sin duplicar)

| Sistema | Qué hace | Estado |
|---|---|---|
| `actores` | Personajes con rasgos, objetivos, ideología en cinco ejes y relaciones con memoria que vence. IA de utilidad que decide por el mismo camino que el jugador. | ✅ |
| `partidos` | Facciones, cohesión, internas por la conducción, coaliciones que se rompen, bloques que se parten. | ✅ |
| `provincias`, `provinciales`, `fiscal` | 24 jurisdicciones, gobernadores con IA, coparticipación, ATN, cajas provinciales, elecciones provinciales. | ✅ |
| `conflictos`, `sociedad`, `encuestas` | Grupos de presión con malestar, huelgas y negociación; opinión por estrato; encuestas con margen de error y veda. | ✅ |
| `medios`, `palabra` | Medios con línea editorial, credibilidad y pauta; periodistas que investigan; discursos, promesas medidas al año y preguntas en conferencias. | ✅ |
| `justicia` | Causas penales con etapas, amparos, cautelares, Corte, juicio político, desacato. | ✅ |
| `diplomacia`, `exterior` | Países con intereses, embajadas, tratados, sanciones, cumbres, organismos de crédito. | ✅ |
| `eventos` | Acontecimientos con condiciones, enfriamiento y continuaciones. | ✅ |
| `elecciones`, `campania`, `carrera` | Primarias dentro de cada espacio, fórmulas, balotaje, legislativas; acciones de gobernadores y legisladores. | ✅ |
| `historia` (13A) y `doctrina` (13B) | Cronología verificada de 1835 a hoy (66 gobernantes); ideología efectiva frente a la declarada, con reproches. | ✅ |

## 4. Qué estaba incompleto

- **Promesas:** solo las de los discursos; no había registro de compromisos con plazos ni credibilidad.
- **Agenda:** era solo un cupo semanal de turnos. Nadie pedía audiencia.
- **Gabinete:** los ministros eran pasivos: firmaban o no refrendaban.
- **Críticas:** eran titulares genéricos, sin fundamentos ni niveles de prueba.
- **Leyes:** se aplicaban el día de la promulgación, sin burocracia.
- **Legado:** no existía.
- **Dificultad:** no existía.
- **Fichas ideológicas:** a las 66 les faltaban aliados, y a unas 50, la ideología declarada, la base y los opositores.
- **Escenarios históricos:** no existían, ni los medios por época.

## 5. Qué implementé

| Funcionalidad | Archivo | Estado |
|---|---|---|
| Compromisos: fecha, autor, destinatario, testigos, objetivo, plazo, recursos, consecuencia, estado, modo hacer / no hacer, renegociación única, credibilidad, cumplimiento por la IA según su honestidad | `sistemas/compromisos` | ✅ |
| Pedidos de audiencia de gobernadores, dirigentes de grupos y medios, con motivo, urgencia, fecha, duración, objetivo y consecuencias; acordar, escuchar, posponer o rechazar; tope, espera y gracia | `sistemas/audiencias` | ✅ |
| Crisis de gabinete: descontento con causas, desacuerdo público, filtración, amenaza de renuncia, renuncia, interna entre ministros | `sistemas/gabinete` | ✅ |
| Críticas fundamentadas: legales (citan los artículos de los controles), de opinión y acusaciones verdaderas o falsas; siete niveles de prueba; defender, rectificar, desmentir o callar | `sistemas/criticas` | ✅ |
| Burocracia: aprobada → reglamentada → en ejecución → implementada; capacidad del área; acción «Reglamentar una ley»; reproche por no reglamentar | `sistemas/gestion` | ✅ |
| Legado: foto al asumir y al irse; siete áreas y cada sector con su propia vara; síntesis sin puntaje único; un gobierno de facto no se redime | `sistemas/legado` | ✅ |
| Dificultad Normal, Realista o Histórico: cambia el rencor, la presión, la iniciativa y la tolerancia, no los números del país | `sistemas/dificultad` | ✅ (Histórico, 🔗 escenarios) |
| Doctrinas de 23 corrientes que cubren a los 66 gobernantes | `content/historia/doctrinas.yaml` | 🟡 (datos «a verificar») |
| Medios por época | idem | 🟡 |
| 13 escenarios históricos con todos los campos del punto 4 | `content/historia/escenarios.yaml` | 📐 (no jugables, 🔗 regímenes) |
| Pantalla: «Tu palabra» en «Tu rumbo», selector de dificultad, la corriente de cada gobierno y el escenario de cada año en la historia | `apps/web` | ✅ |
| Herramienta de pruebas largas (`npm run largo`) | `tools/largo.ts` | ✅ |

## 6. Qué mejoré

- **`doctrina`:** la tolerancia a las contradicciones depende de la dificultad.
- **`actores/ia`:** el umbral de iniciativa depende de la dificultad; en Realista queda idéntico.
- **`medios`:** 17 tipos nuevos de noticia con titulares a favor, neutros y en contra.
- **`sociedad`:** 7 eventos de opinión nuevos.
- **`palabra`:** sus promesas quedan en el registro de compromisos.

## 7. Archivos modificados (23)

- **Sistemas de ChatGPT, con cambios mínimos:**
  - `ejecutivo/index.ts`: efecto `usar_agenda`.
  - `modos/index.ts`: parámetro `dificultad` en `crearPartida` y `escenarioDe`.
  - `medios/index.ts` y `content/medios/medios.yaml`: noticias nuevas.
  - `content/sociedad/calibracion.yaml`: eventos de opinión.
- **Web:** `mesa.ts`, `protocolo.ts` (campo `dificultad` en «nueva»), `Inicio.tsx` (selector), `Historia.tsx`, `Perfil.tsx`.
- **Motor y vista:** `actores/ia.ts`, `doctrina/index.ts`, `historia/index.ts`, `index.ts`, `juego.ts`, `vista/fichas.ts`, `vista/historia.ts`, `vista/index.ts`, `vista/perfil.ts`.
- **Tests y documentos:** `test/sin-iniciativa.ts` (apaga también lo nuevo), `test/etapa12a.test.ts` (más tiempo: nueve modos), `docs/01-DECISIONES.md`, `docs/03-HOJA-DE-RUTA.md`, `package.json` (`npm run largo`).

## 8. Archivos creados (20)

- **Sistemas:** `packages/motor/src/sistemas/{compromisos,audiencias,gabinete,criticas,gestion,legado,dificultad}/index.ts`, `sistemas/comun/gobierno.ts`.
- **Contenido:** `content/{compromisos,audiencias,gabinete,criticas,gestion,dificultad}/*.yaml`, `content/historia/doctrinas.yaml`, `content/historia/escenarios.yaml`.
- **Vista:** `packages/vista/src/legado.ts`.
- **Tests y herramientas:** `packages/motor/test/etapa14.test.ts`, `tools/largo.ts`.
- **Este informe.**

## 9. Archivos eliminados

Ninguno.

## 10. Dependencias agregadas

Ninguna. No se reinstaló nada.

## 11. Cambios en las partidas guardadas

- **Formato:** no cambió.
- **Sistemas nuevos:** son siete, versión 1. En una partida vieja se inicializan vacíos y la dificultad queda en Realista. Lo comprueba el test «una partida guardada antes de esta etapa abre».
- **Tamaño:** ver la sección 13.

## 12. Pruebas ejecutadas

- **Todos los tests (`npm run verificar`):** 736 de 736 pasan.
- **`etapa14.test.ts` (24 tests):** casos permitidos y prohibidos de cada sistema, guardar y seguir con todo encendido, partida vieja, un año sin jugador.
- **`npm run largo`:** 20 años, tres semillas, sin jugador; cortes en los años 1, 5, 10 y 20, con verificación de guardar y seguir en cada corte.
- **Navegador (puerto 5180):** historia de 1946, partida nueva en Normal, pedido de audiencia aceptado, compromiso visible en «Tu palabra», agenda descontada, sin errores en la consola.

## 13. Resultados reales de las pruebas

Tres semillas, 20 años cada una, sin jugador. El presidente lo maneja la computadora.

| Año | Inflación mensual | Pobreza | Aprobación | Mandatos | Elecciones | Leyes | Eventos (el más repetido) | Compromisos cumplidos / rotos | Audiencias | Crisis de gabinete | Críticas | Tiempo por año | Partida guardada |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1,5–1,8 % | 34 % | 50–53 % | 1 | 0 | 3 | 13–17 (×1) | ~19 / ~5 | 35–42 | 0 | 10–17 | 1,2–1,6 s | 1,0 MB |
| 5 | 2,0–2,1 % | 34–36 % | 40–52 % | 1–2 | 3–4 | 12–18 | 53–64 (×3–4) | ~64 / ~35 | 120–179 | 0–7 | 83–90 | 1,1–1,4 s | 3,3–3,7 MB |
| 10 | 1,9–9,2 % | 34–41 % | 14–56 % | 2–3 | 8–9 | 26–49 | 95–118 (×7) | ~130 / ~89 | 260–351 | 4–23 | 177–194 | 1,5–1,6 s | 6,2–6,8 MB |
| 20 | 11,3–11,7 % | 40 % | 27–48 % | 3–4 | 19 | 103–145 | 218–242 (×11–16) | ~212 / ~316 | 486–802 | 21–40 | 250–295 | 4,1–4,9 s | 14,2–15,0 MB |

**Qué se comprobó:**
- ✅ **Ningún indicador absurdo:** inflación, pobreza, desempleo, reservas, riesgo, deuda, aprobación, salario real, paz social y gobernabilidad quedaron dentro de rangos plausibles los 20 años, en las tres semillas.
- ✅ **Guardar y seguir da lo mismo:** se comprobó en los cortes de 1, 5, 10 y 20 años (copia guardada y cargada, 30 días más, estado idéntico).
- ✅ **Elecciones y sucesiones:** 19 elecciones (presidenciales y legislativas) y 3 o 4 presidentes en 20 años. Hubo una sucesión institucional: Ignacio Barreiro, el jefe de Gabinete.
- ✅ **Eventos sin repetición excesiva:** el más repetido aparece 16 veces en 20 años, menos de una por año.
- ✅ **Memoria persistente:** entre 43 y 66 recuerdos de más de 3 años siguen vivos al año 20. La memoria no se borra al cambiar de gobierno.
- ✅ **El país evoluciona solo:** pedidos, crisis, críticas, leyes y elecciones, sin el jugador.
- ⚠ **Rendimiento y peso:** ver la sección 14.
- ⚠ **La economía se deteriora en el largo plazo:** inflación del 11 % mensual al año 20, con gobiernos que la computadora maneja de forma pasiva. Es plausible, pero conviene que ChatGPT lo mire con `npm run largo`.
- No se pudo probar que las instituciones respeten la época, que los partidos aparezcan cuando corresponde ni la coherencia de la historia alternativa: los escenarios históricos no son jugables todavía (sección 17). Se comprobó a nivel de datos, con tests: cada escenario arranca con quien gobernaba ese día y con instituciones que existían ese año, y no hay radio antes de 1920 ni televisión antes de 1951.

## 14. Errores encontrados

Durante el desarrollo:
1. Un presidente manejado por la computadora prometía fondos y nunca cumplía.
2. En 400 días no había ninguna crisis de gabinete: la desconfianza sola no alcanzaba para amenazar con renunciar.
3. Los pedidos de audiencia frenaban el reloj en la primera semana de la partida.
4. Los pedidos pospuestos superaban el tope de la agenda.
5. Los títulos decían «MotivoAudiencia» y las provincias aparecían por su código, no por su nombre.
6. En la historia, los ejes ideológicos mostraban su nombre interno.
7. El escenario de 1976 empezaba el 24 de marzo con Videla, que asumió el 29.

En las pruebas largas:
8. Desde el año 10, cada año simulado tarda más (4–5 s al año 20) y la partida guardada pasa de 1 a 15 MB. La medición con el perfilador da que casi todo el tiempo extra se va en la iniciativa automática del Congreso (`congreso/control.ts`: `motivosMocion`, `antecedentes`; `legislativo.ts`: `yaPropuesta`, `aportesIniciativa`), que recorre todos los proyectos acumulados desde el principio. Lo que crece en la partida es el núcleo (registro de hechos y de cambios: 8 MB al año 15) y `congreso` (1,4 MB). Los sistemas de esta etapa ocupan menos de 50 KB y no aparecen en el perfil.
9. Con los años se rompen más compromisos de los que se cumplen: los presidentes nuevos son menos honestos que el inicial, y los compromisos del que se va quedan sin cumplir. Es coherente (se recuerdan), pero hay que calibrarlo.

## 15. Errores corregidos

Del 1 al 7, todos:
1. La computadora ahora cumple según la honestidad del personaje.
2. La desconfianza sola ya alcanza para irse; las ideas solas, para quejarse en público.
3. Hay 30 días de gracia al asumir.
4. Lo pospuesto vuelve solo si hay lugar en la agenda.
5. Los textos están corregidos.
6. Los ejes se muestran con su nombre.
7. El escenario empieza el 29 de marzo.

El 8 no lo corregí: es código del Congreso (de ChatGPT). Va en la sección 18 con propuestas concretas.

## 16. Problemas pendientes

- **Rendimiento del Congreso en partidas largas (error 8):** se propone archivar los proyectos terminados de más de dos años en un resumen, y que `yaPropuesta` y `antecedentes` consulten un índice en lugar de recorrer la lista.
- **Crecimiento del registro de hechos del núcleo:** se propone compactar los hechos de importancia 1 o 2 de más de cinco años.
- **Calibración:** todos los números de esta etapa están «a calibrar». En particular, la cantidad de pedidos de audiencia (~40 por año) y de críticas (~15 por año) para un jugador humano, y el balance de compromisos rotos en partidas largas.
- **Datos históricos:** `doctrinas.yaml` y `escenarios.yaml` siguen «a verificar» con fuentes.

## 17. Funcionalidades incompletas

| Funcionalidad | Estado | Por qué |
|---|---|---|
| Escenarios históricos jugables (1835–2023) | 📐 🔗 | El motor necesita las instituciones de cada época: sin Congreso antes de 1854, sin Corte antes de 1863, sin voto secreto antes de 1912. |
| Dificultad «Histórico» con restricciones de época | 🔶 🔗 | Hoy se comporta como Realista con más rencor; las restricciones llegan con los escenarios. |
| Historia alternativa coherente después de 1835 | 📐 🔗 | Depende de lo anterior. El motor ya no fuerza nada: los eventos tienen condiciones, no fechas. |
| Expresidente con acciones de opositor | 🔶 | Pierde todas las facultades y puede volver a hacer campaña (probado), pero no tiene acciones propias de dirigente sin cargo. |
| Cambios de afiliación individuales y partidos nuevos | ⏳ | Mover a un legislador de partido toca los bloques del Congreso. |
| Elecciones municipales | ⏳ | No hay municipios modelados. |
| Efectos económicos de una ley según su ejecución | 📐 | Ver la sección 18. |
| Fichas ideológicas con datos propios de los 66 gobiernos | 🔶 | Las que faltaban se completan con su corriente; la ficha individual de muchos gobiernos breves sigue corta. |
| Catálogo de imágenes para Gemini | 🔗 | Falta la decisión del director (sección 20). |

## 18. Sistemas que necesitan coordinación con ChatGPT

1. **Regímenes e instituciones por época:** ¿qué sistemas se apagan o cambian en cada período? Congreso, Corte, elecciones, medios, coparticipación. Lo necesitan los escenarios históricos y la dificultad Histórico. Mi parte de los datos está lista: `historia/escenarios.yaml`, `epocas.yaml` (instituciones con año) y `doctrinas.yaml` (medios con año).
2. **Ejecución de las leyes:**
   - Hoy los efectos económicos de una ley se aplican el día de la promulgación.
   - Propuesta: escalar esos efectos con `avanceDe(estado, ley)`, de 0 a 1, en el motor económico.
   - Por ahora, solo las leyes de `content/gestion/gestion.yaml` pasan por la burocracia.
3. **Rendimiento del Congreso en partidas largas:** ver las secciones 14 y 16. Es lo único que hace lento al juego después de 10 años.
4. **Archivo y libro de la partida:** `legados(sim)` en `@chorichanta/vista` devuelve cada mandato con áreas, sectores, cuentas y síntesis. La señal `legado.cierre` marca el fin de cada mandato.
5. **Agenda en la interfaz:** los pedidos llegan como decisiones del Escritorio (`tipo: audiencia:<motivo>:<persona>`), con la descripción completa. Si se quiere una vista de agenda aparte, `(estado.audiencias).esperando` y `.respuestas` tienen todo.
6. **Gobierno de facto en el legado:** se detecta por `modos.modo === 'dictadura'`. Si los regímenes pasan a tener otra marca, hay que ajustar `legado/index.ts`.
7. **Expresidente:** si el sistema de sucesiones le da un rol (`expresidente`), le puedo agregar acciones propias en `carrera`.

## 19. Instrucciones exactas para integrar

```powershell
git fetch origin
```

```powershell
git switch interfaz-centro-de-gobierno
```

```powershell
git merge --no-ff origin/claude/pais-vivo
```

```powershell
npm.cmd run verificar
```

Si también se quiere `main` actualizado, primero hay que unir `interfaz-centro-de-gobierno` a `main` (lo decide el director). `claude/pais-vivo` ya contiene esa rama hasta `1a3957f`.

Después de unir, conviene correr las pruebas largas:

```powershell
npm.cmd run largo
```

## 20. Recursos visuales necesarios para Gemini

Todavía no hay catálogo, a propósito: el punto 28 pide definir primero personajes y sistemas.

- **Los escenarios históricos** necesitarían retratos de gobernantes reales (Rosas, Perón, Alfonsín…). Eso choca con la regla vigente: «ninguna imagen se parece a una persona real». El director tiene que decidir si la historia es una excepción. Si lo es, el catálogo se arma con los 66 gobernantes, en estilo de grabado de época y no caricatura, para no satirizar a víctimas ni a gobiernos de facto.
- **Fondos de época:** 5 imprescindibles (1835, 1880, 1946, 1983, 2023) y el resto opcionales. Van en un catálogo aparte cuando los escenarios sean jugables.
- **Los sistemas nuevos** (audiencias, gabinete, críticas) usan los retratos y las escenas que ya existen: no necesitan imágenes nuevas.

## 21. Próximas prioridades recomendadas

1. **Rendimiento del Congreso y del registro de hechos en partidas largas** (ChatGPT): es lo que más pesa hoy.
2. **Regímenes por época:** coordinar con ChatGPT lo que destraba los escenarios históricos.
3. **Calibrar con `npm run balance` y `npm run largo`:** frecuencia de pedidos, críticas y crisis según el estilo de juego.
4. **Ejecución gradual de las leyes** en el motor económico.
5. **Pantalla del legado** en el archivo histórico.
6. **Carrera después de la presidencia:** rol y acciones de expresidente y de dirigente opositor.
7. **Verificar `doctrinas.yaml` y `escenarios.yaml`** con un historiador o con fuentes, como se hizo con la cronología en la 13A.

---

## Punto 32: orden de prioridades, cómo quedó

| Prioridad | Contenido | Estado |
|---|---|---|
| 1. Base histórica y política | Inspección, cronología, ideologías, personajes, partidos, memoria | ✅ salvo cambios de afiliación (⏳) |
| 2. Simulación del país | Eventos, federalismo, sociedad, grupos, simulación autónoma, integración | ✅ (existía y se amplió con audiencias y críticas) |
| 3. Profundidad gubernamental | Medios, críticas, corrupción, justicia, promesas, gabinete, agenda, burocracia | ✅ |
| 4. Continuidad histórica | Elecciones, sucesiones, diplomacia, encuestas, carrera, legado | ✅ legado; 🔶 carrera; elecciones y sucesiones ya existían |
| 5. Calidad y presentación | Dificultad, tutorial, rendimiento, pruebas largas, documentación, catálogo | ✅ salvo el catálogo (🔗) |

## Punto 34: cómo se cumple la instrucción final

- **País vivo:** sin el jugador, en un año hay pedidos, compromisos, críticas, crisis y leyes. Ver la sección 13.
- **Ambiciones, intereses, autonomía y límites:** salen de rasgos, objetivos, ideología y memoria, no del azar solo. Las instituciones tienen sus propias reglas, como los controles de legalidad que citan artículos.
- **Gobiernos de facto:** se marcan como tales. El terrorismo de Estado nunca es una recompensa: el legado de un gobierno de facto es −1 en instituciones y en derechos, y el escenario de 1976 no se juega desde el gobierno.
- **Sin botones decorativos:** cada acción nueva (reglamentar, renegociar) cambia la simulación.
- **Sin historia inventada:** lo no verificado dice «a verificar», y las ubicaciones ideológicas de los gobiernos dicen «estimación».
- **Nada incompleto presentado como terminado:** ver la sección 17.
- **Sin reconstruir:** se agregaron módulos; no se borró ni se reemplazó nada.
