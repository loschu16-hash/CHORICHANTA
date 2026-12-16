# CHORICHANTA — Tiempo y calendario argentino

> Cómo funciona el tiempo (D-001, TMP-01 a TMP-03) y qué fechas reales usa el juego. Los datos viven en `content/calendario/` y `content/escenarios/`. Las fechas marcadas **⚠** se confirman antes de que un sistema dependa de ellas.

## 1. Modelo de tiempo
- **Un paso = un día.** La fecha es un entero (días desde el 01/01/1970). La aritmética está en `core/calendar.ts`.
- Los procesos declaran su frecuencia: diaria, semanal, mensual, trimestral, anual o por condición sobre la fecha (ver [02-ARQUITECTURA.md §2.2](02-ARQUITECTURA.md)).
- **Control del tiempo** (en la interfaz, Etapa 10): pausa, velocidades, pausa automática ante decisiones del jugador y "avanzar hasta…". El motor expone `avanzar(n)`, que se detiene solo si aparece una decisión pendiente.
- **Días hábiles:** son los lunes a viernes que no son feriado ni día no laborable. Los plazos constitucionales en "días útiles" (por ejemplo, los 10 del art. 80) se cuentan con esta función.

## 2. Feriados nacionales (Ley 27.399)

| Tipo | Fechas |
|---|---|
| **Inamovibles** | 1/1 Año Nuevo · Carnaval (lunes y martes, 48 y 47 días antes de Pascua) · 24/3 Día Nacional de la Memoria por la Verdad y la Justicia · 2/4 Veteranos y Caídos en Malvinas · Viernes Santo · 1/5 Día del Trabajador · 25/5 Revolución de Mayo · 20/6 Paso a la Inmortalidad de Belgrano · 9/7 Día de la Independencia · 8/12 Inmaculada Concepción · 25/12 Navidad |
| **Trasladables** | 17/6 Güemes · 17/8 San Martín · 12/10 Diversidad Cultural · 20/11 Soberanía Nacional. Regla general (art. 6): si caen **martes o miércoles**, pasan al **lunes anterior**; si caen **jueves o viernes**, al **lunes siguiente**. ⚠ El 17/6 tiene una regla especial en la ley; confirmar. |
| **Día no laborable** | Jueves Santo |
| **Con fines turísticos** | El Ejecutivo puede fijar hasta 3 días no laborables por año (art. 7). En el juego será una **acción del Ejecutivo** (Etapa 3), no un dato fijo. |

## 3. Calendario institucional

| Fecha | Qué pasa | Norma |
|---|---|---|
| 1/3 | Apertura de sesiones ordinarias; discurso presidencial ante la Asamblea Legislativa | CN arts. 63, 99 inc. 8 |
| 1/3 – 30/11 | Período de sesiones ordinarias | CN art. 63 |
| Dic – Feb | Receso: solo extraordinarias convocadas por el Ejecutivo | CN art. 99 inc. 9 |
| Semanal (miércoles en Diputados, jueves en el Senado ⚠ práctica) | Sesiones en las que se votan los proyectos del Orden del Día (Etapa 5A); en el receso, solo los del temario de las extraordinarias | Reglamentos ⚠ |
| 10 días útiles desde la sanción | Plazo del Ejecutivo para promulgar o vetar; después, promulgación tácita | CN arts. 80 y 83 |
| 10 días hábiles desde el DNU | Plazo de la Comisión Bicameral para dictaminar; vencido, las Cámaras lo tratan de oficio (⚠ se supone que el Jefe de Gabinete lo remite el mismo día) | Ley 26.122 arts. 19 y 20 |
| Hasta el último día de febrero | Extraordinarias que abre una intervención federal decretada en el receso | CN art. 99 inc. 20 |
| Mensual | Informe del Jefe de Gabinete, alternando entre Cámaras | CN art. 101 |
| Antes del 15/9 | El Ejecutivo presenta el proyecto de Presupuesto | Ley 24.156 art. 26 |
| 31/12 | Sin presupuesto aprobado, se prorroga el anterior | Ley 24.156 art. 27 |
| 60 días antes de la elección presidencial | Cierre de listas: quedan firmes las fórmulas | Ley 19.945 art. 60 |
| 28 días después de la primera vuelta | Balotaje, si hace falta (la Constitución da 30 días) | CN art. 96 |
| 10 de diciembre (años impares) | Asumen los legisladores electos y, cada cuatro años, el presidente y el vice | CN arts. 50, 56, 90 y 91 |
| 2.º domingo de agosto (años impares) | PASO, **si el escenario las tiene vigentes** | Ley 26.571 ⚠ |
| 4.º domingo de octubre (años impares) | Elecciones generales nacionales | Código Electoral ⚠ |
| ≈ 4 semanas después de las generales | Segunda vuelta presidencial, si corresponde | CN art. 96 (dentro de 30 días) |
| 10/12 | Asunción de autoridades nacionales | CN arts. 90–91; práctica |

**Elecciones del escenario principal (D-018):** el mandato arranca el 10/12/2027, hay legislativas el **28/10/2029** y presidenciales y legislativas el **26/10/2031**. El calendario las **calcula**; no están escritas a mano.

**Elecciones provinciales:** cada provincia fija su propio calendario y puede desdoblar o unificar con la elección nacional (CN art. 122). Se cargan como datos de cada provincia en la Etapa 2.

## 4. Calendario económico y social

| Cuándo | Qué | Uso previsto |
|---|---|---|
| 30/6 y 18/12 | Aguinaldo (SAC) en dos cuotas | Pico de gasto, de demanda de pesos y de consumo |
| Mar – May | Temporada principal de paritarias | Negociaciones salariales sector por sector |
| Feb – Mar | Paritaria docente e inicio de clases (varía por provincia) | Conflicto docente |
| Abr – Jul | Cosecha gruesa (soja, maíz): pico de liquidación de divisas | Ingreso de dólares y reservas |
| Nov – Ene | Cosecha fina (trigo) | Ingreso de dólares |
| Jun – Ago | Invierno: pico de demanda de gas e importación de energía | Salida de divisas, cortes |
| Dic – Feb | Verano: pico de demanda eléctrica | Apagones |
| 9/1 y 9/7 | Vencimientos típicos de bonos en dólares (perfil posterior a 2020) | ✅ Etapa 4C: la deuda del escenario fija sus fechas (bonos 9/1 y 9/7, FMI trimestral, organismos marzo y septiembre) |
| ≈ día 12–15 de cada mes | El INDEC publica el IPC del mes anterior | Indicador publicado con rezago (D-010) |
| Trimestral (≈ 80 días de rezago) | Desocupación (EPH) y PBI | Indicadores con rezago |
| Semestral (marzo y septiembre) | Pobreza e indigencia del semestre anterior | Indicador con rezago |

Estas fechas son **datos**: cada sistema que llegue en su etapa se suscribe a ellas. **Desde la Etapa 4A** la economía reacciona a la cosecha gruesa y fina, al invierno energético, a las paritarias y al aguinaldo. Las estadísticas del INDEC se publican según `content/informacion/indicadores.yaml` (D-030), que reemplaza las fechas aproximadas de esta tabla. Los vencimientos de deuda llegan en la 4B.

## 5. Señales del sistema `calendario` (implementado en la Etapa 0)

| Señal | Cuándo | Datos |
|---|---|---|
| `calendario.nuevoAnio` | 1/1 | `anio` |
| `calendario.nuevoMes` | día 1 de cada mes | `anio`, `mes` |
| `calendario.feriado` | cada feriado o día no laborable | `id`, `nombre`, `tipo`, `fechaOriginal` (si se trasladó) |
| `calendario.fechaInstitucional` | cada fecha de `institucional.yaml` | `id`, `nombre`, `fuente`, `etiquetas` |
| `calendario.periodoInicia` | primer día dentro del período | `id`, `nombre` |
| `calendario.periodoTermina` | **primer día fuera** del período | `id`, `nombre` |

Variables legibles en condiciones: `calendario.esFeriado`, `calendario.esDiaHabil`, `calendario.feriadoHoy` y `calendario.periodos.<id>`. El servicio `CalendarioAR` (`ctx.servicio('calendario')`) ofrece `esFeriado`, `esDiaHabil`, `sumarDiasHabiles`, `fechasInstitucionales`, `proximaFecha` y `periodosActivos`.
