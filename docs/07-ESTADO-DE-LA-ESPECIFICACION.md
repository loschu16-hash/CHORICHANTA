# Estado de la especificación

Qué pedían los tres documentos del 19/12/2026 (la especificación UX, el documento maestro y la especificación unificada), qué había, qué se hizo y qué falta. Rama `claude/poder-y-experiencia`, sobre `claude/despacho-decretos-crisis`. Ninguna de las dos está en `main`.

- **Verificado:** hay una prueba automática que lo cubre, o se vio funcionando en el navegador.
- **Parcial:** funciona, pero le falta algo de lo pedido. Se dice qué.
- **Ausente:** no está hecho.
- **No verificable:** depende de algo que no está en esta computadora o que no se puede comprobar acá.

## Tus dos pedidos primero

| Pedido | Estado | Dónde |
|---|---|---|
| Los gobiernos de facto tienen el poder supremo durante su mandato | Verificado | D-116, `poder-supremo.test.ts` (12 pruebas) |
| Rosas también, por las facultades extraordinarias y la suma del poder público | Verificado | Manda en Buenos Aires, no en las otras provincias |
| El mapa, sin la Patagonia antes de Roca | Verificado | D-117, `mapa.test.ts` y pantalla (Rosas 1835, Derqui 1860) |

## Qué existía y se reutilizó

El juego ya tenía 38 sistemas. No se reemplazó ninguno. Se agregaron cuatro (`registro`, `hitos`, `inteligencia` y `salud`), que se apoyan en los anteriores: las decisiones pendientes, el registro de hechos, las acciones del presidente y la línea de sucesión.

## Especificación UX

| Punto | Estado | Detalle |
|---|---|---|
| 2.1 Turnos y confirmaciones | Verificado | Una confirmación, una ejecución, también con doble clic y después de cargar. «Tengo que pulsar tres días» se reprodujo y se corrigió (D-118) |
| 2.2 Presupuesto y recortes | Verificado | El recorte baja una partida; la reasignación conserva el total |
| 2.2 Impuestos | Verificado | Tasa inicial y final, proporción y no puntos, piso y proyectos duplicados (D-119) |
| 2.2 Dólar y riesgo país | Verificado | Causas a la vista. Sin decisiones, el riesgo de la partida normal no sube solo |
| 2.2 Crédito, comprometido y ejecutado por separado | Parcial | Se ve el gasto mensual y el ahorro proyectado. No se modela lo comprometido por contrato |
| 2.3 Milei y Menem | Verificado | Mayorista de $ 364,41 el día anterior; Menem empieza con 114,5 % mensual |
| 2.3 Cobertura de datos | Parcial | Inflación, dólar, reservas y sociales donde hay fuente. Antes de 1943 casi todo es estimación, y lo dice |
| 3.1 Reglas por fecha | Parcial | Motor y pantalla consultan la misma regla. Falta el catálogo de textos constitucionales versión por versión (1853, 1860, 1866, 1898, 1949, 1957, 1994) |
| 3.1 Reforma del jugador | Parcial | Se redacta, se declara, hay Convención y se aplica. Pocos efectos tienen consecuencias propias |
| 3.2 Rosas, López y Planes, Urquiza | Verificado | López no hereda los poderes de Rosas. Congreso desde el 22/10/1854, en la misma partida |
| 3.2 Escena de Alberdi | Verificado | Salteable, por carta, sin encuentro. Es una decisión con texto, no un video |
| 3.2 Convención de 1957 | Verificado | Con proscripción o sin ella; el 14 bis solo llega si hubo Convención |
| 3.3 Mapa y territorios | Verificado | Territorio de los Andes (1900–1943), gobernadores que nombra el Presidente, Tierra del Fuego hasta 1990. Los contornos son los actuales, y lo dice |
| 4.1 Votaciones | Verificado | Escena con quórum, mayoría y votos con su razón (D-120) |
| 4.2 Decretos sin Congreso | Verificado | Redactar, ensayar, modificar y derogar (D-111) |
| 5 Crisis y corrupción | Verificado | Expedientes, sanciones que se cumplen y terminan, conspiraciones con dos avisos (D-113). No se tocó la Justicia jugable |
| 6 Aprender a jugar | Verificado | Ejercicio 100/110, deuda, emisión, veto y competencias. Falta probarlo con una persona que nunca jugó |
| 6 Ayuda por acción | Verificado | Toda medida de la Presidencia tiene la suya: lo exige una prueba |
| 6 Portada | Parcial | El menú y el fondo son los aprobados. `CHORICHANTA-Estilizado-Fondo.mp4` no está en esta computadora |
| 6 Imágenes de Gemini | Parcial | [Inventario hecho](08-INVENTARIO-DE-IMAGENES.md). No se rehizo ninguna: no hay con qué dibujarlas en esta sesión |
| 8 Hallazgos P0 y P1 | Verificado | Ensayo, confirmación, recibo, fechas de cada dato y «Modificar por ley» |
| 8 Hallazgos P2 | Verificado | Último guardado legible, sin «Presidencia» repetida, dificultad explicada, 1024 × 640 sin cortes |

## Documento maestro

| Punto | Estado | Detalle |
|---|---|---|
| 3 Cronología 1835–2026 | Verificado | 66 mandatos jugables y 53 hechos fechados que se deciden. No hay nada anterior a 1835 |
| 4 Historia alternativa | Verificado | Un hecho que la partida volvió imposible no ocurre y queda escrito por qué |
| 5 Gabinete y remociones | Verificado | Motivos, procedimiento y reacción (D-101, D-111) |
| 6.1–6.4 Congreso, leyes y veto | Verificado | Comisiones, enmiendas, insistencia y veto parcial |
| 6.2 Leyes con texto propio | Parcial | El texto es libre y los efectos salen de medidas elegidas. Faltan leyes de salud, educación, vivienda, ambiente y defensa con efecto propio |
| 6.5 Reforma constitucional | Parcial | Ver 3.1 |
| 7 Economía | Verificado | Ver la especificación UX |
| 8 Provincias | Parcial | Gobernador, cuentas, legisladores, alineamiento y reclamos. Faltan infraestructura, escuelas y hospitales por provincia |
| 9 Partidos y grupos | Verificado | Internas, rupturas, candidaturas y medidas de fuerza |
| 10–11 Sociedad y memoria | Verificado | Grupos con reclamos; los personajes recuerdan agravios y favores |
| 12 Medios | Verificado | Medios de cada época, entrevistas, conferencias y críticas con fundamento |
| 13 Corrupción | Verificado | Acusación, sospecha, prueba y condena se distinguen. Nunca sobre personas reales (D-108) |
| 14 Encuestas | Parcial | Por provincia y por nivel de ingresos, con margen de error. Faltan edad, ocupación y tema |
| 15 Legitimidad y estabilidad | Verificado | Gobernabilidad, paz social, legitimidad y confianza |
| 16 Despacho | Parcial | Agenda, audiencias y compromisos funcionan. Falta un despacho del siglo XIX: el escritorio usa la misma imagen en todas las épocas |
| 17 Instituciones | Parcial | Corte, Congreso y controles por época. No hay gobiernos municipales |
| 18 Gobiernos de facto | Verificado | Poder supremo, y lo que se paga después. La represión nunca es una ventaja: lo exige una prueba |
| 19 Diplomacia | Verificado | Embajadas, tratados, sanciones, FMI y conflictos |
| 20 Informes reservados | Verificado | Fuente, nivel de certeza, errores y verificación (D-122) |
| 21 Acontecimientos | Verificado | Salen del estado de la partida |
| 22 Elecciones | Parcial | Presidenciales, legislativas y provinciales, con campaña y debates. Faltan las municipales |
| 23 Sucesión | Verificado | Muerte, incapacidad, renuncia y juicio político (D-123). Las enfermedades no se aplican a personas reales |
| 24 Dificultad | Verificado | Tres niveles que cambian cómo se comporta la gente. Los números no se tocaron |
| 26 Archivo | Verificado | Más de cuarenta tipos de hecho, con buscador |
| 27 Legado | Verificado | Por áreas y por sectores, sin puntaje único |
| 28 Libro de la partida | Verificado | Un capítulo por gobierno y lo que fue distinto de la historia real |
| 31 Fuentes | Parcial | Lo que no se pudo comprobar dice «a verificar» |
| 32 Imágenes | No verificable | El documento pide no generarlas todavía |
| Ideologías de cada gobierno | Verificado | Declarada, efectiva y contexto, en cada ficha (D-099, D-100) |

## Pendiente

1. **Catálogo constitucional** versión por versión, y más artículos con consecuencias.
2. **Leyes con efecto propio** en salud, educación, vivienda, ambiente y defensa.
3. **Encuestas** por edad, ocupación y tema.
4. **Elecciones y gobiernos municipales.**
5. **Gabinetes históricos completos:** los ministros sin documentar siguen siendo ficticios.
6. **Datos anteriores a 1943** y series comparables de pobreza.
7. **Imágenes:** rehacer las de Gemini y sumar versiones de época.
8. **Calibrar** con partidas completas: hitos, informes, salud, expedientes y gobierno de facto.
9. **Cotejar** los 53 hechos con una fuente cada uno. Las fechas son las conocidas, pero el archivo dice `a_verificar`.
10. **Probar la primera partida** con alguien que no conozca el juego.

⚠ En las partidas históricas difíciles (Milei, Menem, 1955), no tomar ninguna decisión termina mal: las reservas se agotan o hay un golpe. Es la dificultad de siempre. No se cambió.

## Pruebas del 19/12/2026

**Automáticas**, sobre el commit `9f99c8d` (lo que siguió es documentación):

- Suite completa: 905 de 905, en 85 archivos. Tipos y contenido, sin errores.
- Dificultad: partidas de un año sin tomar decisiones, en Realista (cuatro semillas) y en Histórico (tres). Gobernabilidad, aprobación, inflación, paz social y legitimidad dan igual que en `main`. El nivel Normal no se comparó.
- Guardados: dos partidas de la versión anterior (Milei 2023 y 2027) cargan, firman una ley y avanzan 45 días. Guardar en el medio no cambia el resultado.

**A mano, en el navegador** (1440 × 900 y 1024 × 640): portada, ejercicio del tutorial, escena de Alberdi, informe reservado con su recibo, libro, mapa de 1916 con Los Andes, economía de Milei, ensayo de un impuesto y escena de votación. Sin errores en la consola.

**Sin comprobar:** el ejecutable de Windows de esta rama no se armó. El instalador y el acceso directo «Chorichanta (version nueva)» siguen con la versión anterior.

## Archivos

`git diff --stat 57aace0..claude/poder-y-experiencia` da la lista completa. Lo principal:

- **Motor:** `core/regimen.ts`, `core/jurisdicciones.ts` y `sistemas/{registro,hitos,inteligencia,salud,historia,congreso,fiscal,economia,ejecutivo,justicia}`.
- **Contenido:** `historia/hitos.yaml`, `inteligencia/informes.yaml`, `ejecutivo/salud.yaml` y `ayuda/medidas.yaml`.
- **Vista:** `registro.ts`, `libro.ts`, `ensayo.ts`, `economia.ts`, `congreso.ts` y `archivo-partida.ts`.
- **Pantallas:** `Registro`, `Votacion`, `Informes`, `ArchivoPartida`, `Provincias`, `Economia`, `Tutorial`, `Inicio` y `Despacho`.

## Cómo reproducirlo

```powershell
npm.cmd test
```

```powershell
npm.cmd run typecheck
```

Para ver los hitos: Argentina histórica → Urquiza (1852–1854) → avanzar hasta el 22 de julio de 1852. El libro está en Archivo → Libro de la partida.
