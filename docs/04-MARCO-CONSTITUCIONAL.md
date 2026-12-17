# CHORICHANTA — Marco constitucional y normativo

> El catálogo de **reglas verificables** que el juego tiene que respetar (INS-10). Cada regla tiene un identificador que el código cita (`fuente: 'CN-099-3'`) y un test con su caso permitido y su caso prohibido cuando se implemente.
>
> **Estado del dato:**
> - **CN:** surge del texto de la Constitución Nacional (reforma de 1994).
> - **Ley:** surge de una ley vigente.
> - **⚠ A verificar:** hay que confirmarlo contra la norma vigente antes de implementarlo (puede haber cambiado o tener matices). Ninguna regla marcada así se implementa sin verificarla primero.
>
> **Etapa:** cuándo se implementa (ver [03-HOJA-DE-RUTA.md](03-HOJA-DE-RUTA.md)). Hasta entonces, la regla es **solo especificación**.

---

## 1. Poder Ejecutivo

| ID | Norma | Regla | Uso en el juego | Etapa | Dato |
|---|---|---|---|---|---|
| CN-090 | CN art. 90 | Mandato de 4 años; una reelección inmediata; después, un período de intervalo. | Elegibilidad del candidato presidencial; final "reelecto". | 5/7 | CN |
| CN-094 | CN arts. 94–98 | Elección directa en doble vuelta. Gana en primera vuelta quien supera el 45 % de los votos afirmativos válidos (art. 97), o quien obtiene al menos el 40 % con más de 10 puntos de diferencia sobre el segundo (art. 98). Si no, segunda vuelta entre las dos fórmulas más votadas dentro de los 30 días (art. 96). | Escrutinio presidencial. | 5/7 | CN |
| CN-088 | CN art. 88; Ley 20.972 | Acefalía: asume el vicepresidente. Si la acefalía es total, el Congreso designa un reemplazante según la ley de acefalía. | Renuncia o destitución del presidente. | 3 | CN · ✔ Ley 20.972, texto actualizado por la Ley 25.716 |
| CN-099-2 | CN art. 99 inc. 2 | Reglamentos para la ejecución de las leyes, sin alterar su espíritu. | Decretos reglamentarios; alterar el espíritu de la ley es "gris" o inconstitucional. | 3 | CN |
| CN-099-3 | CN art. 99 inc. 3 | **DNU:** solo ante circunstancias excepcionales que hagan imposible el trámite ordinario de las leyes. **Prohibidos** en materia penal, tributaria, electoral o de régimen de partidos. Se deciden en acuerdo general de ministros, con refrendo de estos y del Jefe de Gabinete, que debe someterlos a la Comisión Bicameral Permanente dentro de los 10 días. | Control de legalidad de cada DNU; los ministros (personajes) pueden negarse a firmar. | 3 | CN |
| CN-099-4 | CN art. 99 inc. 4 | Jueces de la Corte: nombramiento con acuerdo del Senado por **dos tercios de los miembros presentes**, en sesión pública. Jueces inferiores: terna vinculante del Consejo de la Magistratura y acuerdo del Senado. Al cumplir 75 años, los jueces necesitan un nuevo acuerdo para seguir (por 5 años, renovable). | Vacantes, pliegos, edad de los jueces. | 6 | CN |
| CN-099-5 | CN art. 99 inc. 5 | Indultos y conmutación de penas por delitos federales, **excepto** en casos de acusación por la Cámara de Diputados. | Acción "indultar"; ilegal sobre condenados por juicio político. | 6 | CN |
| CN-099-7 | CN art. 99 inc. 7 | Embajadores y ministros plenipotenciarios con acuerdo del Senado; Jefe de Gabinete y ministros, libremente. | Nombramientos: el gabinete no necesita al Senado, las embajadas sí. | 3/8 | CN |
| CN-099-8 | CN art. 99 inc. 8 | El presidente abre anualmente las sesiones del Congreso e informa el estado de la Nación. | Discurso del 1.º de marzo (evento fijo del calendario). | 0/3 | CN |
| CN-099-9 | CN art. 99 inc. 9 | Prorroga las sesiones ordinarias o convoca a extraordinarias. | Acción del Ejecutivo; fuera del período ordinario el Congreso solo trata lo que habilita el Ejecutivo. | 5 | CN |
| CN-099-11 | CN art. 99 inc. 11 | Concluye y firma tratados. | Diplomacia (los tratados requieren aprobación del Congreso: CN-075-22). | 8 | CN |
| CN-099-19 | CN art. 99 inc. 19 | Nombramientos **en comisión** durante el receso del Senado, que expiran al final de la siguiente legislatura. | Jueces o embajadores "en comisión": legal pero de alto costo político. | 6 | CN |
| CN-100 | CN art. 100 | Los actos del presidente requieren refrendo ministerial; sin él, carecen de eficacia. | Ministros con IA pueden negarse a firmar o renunciar. | 3 | CN |
| CN-101 | CN art. 101 | El Jefe de Gabinete concurre al Congreso **al menos una vez por mes**, alternando entre las Cámaras. Puede ser interpelado para una moción de censura por mayoría absoluta de la totalidad de los miembros de cualquiera de las Cámaras, y removido por mayoría absoluta de los miembros de cada una de ellas. | Obligación mensual (incumplirla cuesta legitimidad); moción de censura. | 3/5 | CN |
| CN-076 | CN art. 76 | Delegación legislativa **prohibida**, salvo en materias de administración o de emergencia pública, con plazo fijado y bases establecidas por el Congreso. | Ley de emergencia con facultades delegadas: tiene vencimiento y límites. | 3/5 | CN |
| CN-029 | CN art. 29 | El Congreso no puede conceder facultades extraordinarias ni la suma del poder público. Esos actos son nulos de nulidad insanable. | Límite duro a "superpoderes". | 3 | CN |
| CN-036 | CN art. 36 | La Constitución mantiene su imperio aun si se interrumpe su observancia por actos de fuerza. | Final por ruptura del orden institucional. | 3 | CN |

## 2. Poder Legislativo

| ID | Norma | Regla | Uso en el juego | Etapa | Dato |
|---|---|---|---|---|---|
| CN-045 | CN art. 45; Ley 22.847 | Diputados elegidos por distrito en proporción a la población. Hoy son **257** bancas (ver tabla §6). | Composición de la Cámara. | 2/5 | CN · Ley |
| CN-050 | CN art. 50 | Mandato de 4 años; la Cámara se renueva **por mitades** cada bienio. | Elecciones legislativas cada 2 años. | 5 | CN |
| CN-054 | CN art. 54 | Senado: 3 senadores por provincia y 3 por la CABA; 2 bancas para el partido con más votos y 1 para el segundo. | Escrutinio de senadores. | 5 | CN |
| CN-056 | CN art. 56 | Mandato de 6 años; el Senado se renueva **por tercios** (de distritos) cada 2 años. | Grupos de renovación (§6). | 5 | CN |
| CN-057 | CN art. 57 | El vicepresidente preside el Senado y vota solo en caso de empate. | Desempate; un vicepresidente con IA propia puede jugar en contra. | 5 | CN |
| CN-063 | CN art. 63 | Sesiones ordinarias del 1.º de marzo al 30 de noviembre. | Calendario legislativo. | 0/5 | CN |
| CN-064 | CN art. 64 | Quórum: mayoría absoluta de los miembros (129 en Diputados, 37 en el Senado). | Sin quórum no hay sesión. | 5 | CN |
| CN-070 | CN arts. 69–70 | Inmunidad de arresto; desafuero por dos tercios de votos. | Causas contra legisladores. | 6 | CN |
| CN-071 | CN art. 71 | Cada Cámara puede llamar a los ministros para pedirles explicaciones (interpelación). | Control del Ejecutivo. | 5 | CN |
| CN-052 | CN art. 52 | Iniciativa exclusiva de Diputados en leyes sobre **contribuciones** y reclutamiento de tropas. | Las leyes tributarias entran por Diputados. | 5 | CN |
| CN-039 | CN arts. 39–40 | Iniciativa popular y consulta popular, iniciadas en Diputados. | Mecanismos de participación (posible modo o evento). | 5+ | CN |
| CN-077 | CN art. 77 | Las leyes que modifican el régimen electoral y de partidos requieren mayoría absoluta del **total de miembros** de cada Cámara. | Mayoría especial. | 5 | CN |
| CN-078 | CN arts. 78–82 | Formación y sanción de leyes: cámara de origen y revisora; las modificaciones de la revisora vuelven a origen con las mayorías del art. 81; un proyecto **desechado totalmente** no puede repetirse en las sesiones de ese año; la sanción tácita está prohibida (art. 82). | Ciclo completo de un proyecto. | 5 | CN |
| CN-080 | CN art. 80 | Promulgación tácita si el Ejecutivo no devuelve el proyecto en **10 días útiles**. Veto parcial: lo no observado solo puede promulgarse si tiene autonomía normativa y no altera el espíritu ni la unidad del proyecto. | Plazos en días hábiles (sirve el turno diario). | 5 | CN |
| CN-083 | CN art. 83 | Veto: el proyecto vuelve a la cámara de origen. Si ambas Cámaras insisten por **dos tercios de votos**, es ley. Si no, no puede repetirse ese año. | Veto e insistencia. | 5 | CN |
| CN-085 | CN arts. 85–86 | Auditoría General de la Nación (la preside la oposición) y Defensor del Pueblo. | Controles que generan informes y denuncias. | 6+ | CN |
| CN-053 | CN arts. 53, 59, 60 | **Juicio político:** Diputados acusa por dos tercios de los miembros presentes; el Senado juzga y condena por dos tercios de los miembros presentes (si el acusado es el presidente, preside la sesión el presidente de la Corte). El fallo solo destituye e inhabilita; el resto queda para la justicia ordinaria. | Juicio político al presidente, ministros y jueces de la Corte. | 5/6 | CN |
| CN-030 | CN art. 30 | Reforma constitucional: necesidad declarada por el Congreso con al menos **dos tercios de sus miembros**; la reforma la hace una convención elegida a tal efecto. | Escenario "reforma para la re-reelección". | 5+ | CN |
| CN-066 | CN art. 66 | Cada Cámara puede corregir, remover o excluir a sus miembros por dos tercios de votos. | Escándalos de legisladores. | 5+ | CN |

## 3. Leyes de procedimiento y finanzas

| ID | Norma | Regla | Uso en el juego | Etapa | Dato |
|---|---|---|---|---|---|
| L-26122 | Ley 26.122 | Régimen de los DNU: Comisión Bicameral Permanente (8 diputados y 8 senadores en proporción a los bloques; dictamen con la firma de la mayoría absoluta de sus miembros dentro de los 10 días hábiles; trabaja aun en el receso). Cada Cámara aprueba o rechaza por mayoría absoluta de los presentes, sin enmiendas; para derogar un DNU hace falta el **rechazo de ambas Cámaras**, con los derechos adquiridos a salvo; el silencio no lo deroga. | Control parlamentario de DNU. | 5 | Texto de 2006 verificado (Biblioteca AFIP). ⚠ La reforma de 2025 no consta como sancionada: confirmar si cambió. |
| CN-075-2 | CN art. 75 inc. 2; Ley 23.548 | Coparticipación: ley-convenio con el **Senado como cámara de origen**, mayoría absoluta de la totalidad de los miembros de cada Cámara; no puede modificarse unilateralmente; distribución automática. | Transferencias diarias automáticas a las provincias; cambiar el régimen es casi imposible. | 4 | CN · ✔ arts. 3 y 4 verificados en el texto oficial (Etapa 4B); ⚠ CABA y Tierra del Fuego |
| CN-075-3 | CN art. 75 inc. 3 | Asignaciones específicas de recursos coparticipables por ley especial, con mayoría absoluta de la totalidad de los miembros de cada Cámara. | Mayoría especial. | 4/5 | CN |
| ATN | Ley 23.548 arts. 3 y 5 | Fondo de Aportes del Tesoro Nacional (1 % de la masa coparticipable) para emergencias y desequilibrios financieros provinciales; lo asigna el Ministerio del Interior. | Herramienta de negociación con gobernadores: legal ante desequilibrio, gris si no; queda registrada (regla L-23548-5). | 4 | Ley · ✔ art. 5 verificado · ⚠ uso y controles actuales |
| CN-075-7 | CN art. 75 inc. 7 | El Congreso arregla el pago de la deuda interior y exterior. | Operaciones de deuda. | 4/8 | CN |
| L-27612 | Ley 27.612 art. 2 | Los programas de financiamiento con el FMI requieren una **ley del Congreso** que los apruebe expresamente. | Acuerdo con el FMI por DNU: ilegal. | 4/8 | Ley · ✔ art. 2 (Etapa 4D) · ⚠ en 2025 se aprobó un acuerdo por el DNU 179/2025, cuya validez se discutió |
| CN-075-8 | CN art. 75 inc. 8; Ley 24.156 | Presupuesto por ley. El Ejecutivo lo presenta **antes del 15 de septiembre** (Ley 24.156 art. 26). Si no se aprueba, se prorroga el del año anterior (art. 27). | Ciclo presupuestario anual. | 4 | CN · Ley · ✔ arts. 26, 27, 29, 37 y 60 verificados en el texto vigente (Etapa 4C) |
| CN-075-1 | CN arts. 4, 75 inc. 1 y 2 | Los tributos (incluidos los derechos de exportación) son materia del Congreso. | Retenciones por decreto: gris con emergencia que delegue (CN art. 76), inconstitucional sin ella ("Camaronera Patagónica", CSJN 2014). | 4 | CN · ✔ fallo verificado (Etapa 4D) · ⚠ jurisprudencia posterior |
| L-27833 | Ley 27.833; Ley 24.144 art. 4 | El BCRA no recibe instrucciones del Ejecutivo; la reforma de 2026 eliminó los adelantos transitorios al Tesoro. | Emisión para el Tesoro: ilegal. | 4 | Ley · ✔ art. 4 · ⚠ texto oficial de la Ley 27.833 no leído |
| CN-017 | CN art. 17 | Expropiación solo por causa de utilidad pública calificada **por ley** y previamente indemnizada. | Estatizar por decreto es inconstitucional. | 3/4 | CN |
| CN-075-22 | CN art. 75 inc. 22 y 24 | Los tratados los aprueba el Congreso. Los de derechos humanos con jerarquía constitucional solo se denuncian con dos tercios de la totalidad de los miembros. Los de integración con Estados latinoamericanos requieren mayoría absoluta de la totalidad de cada Cámara; con otros Estados, un procedimiento en dos pasos. | Tratados comerciales y de integración. | 8 | CN |

## 4. Poder Judicial

| ID | Norma | Regla | Uso en el juego | Etapa | Dato |
|---|---|---|---|---|---|
| CN-108 | CN arts. 108–110 | Corte Suprema y tribunales inferiores; jueces inamovibles mientras dure su buena conducta; sus sueldos no pueden reducirse. | El Ejecutivo no puede echar jueces. | 6 | CN |
| L-26183 | Ley 26.183 | La Corte Suprema tiene **5** miembros. | Cambiar el número requiere ley ("ampliar la Corte"). | 6 | Ley |
| CN-114 | CN arts. 114–115 | Consejo de la Magistratura: concursos, ternas vinculantes, acusación de jueces inferiores; el Jurado de Enjuiciamiento los remueve. | Carrera judicial; jueces "propios" cuesta tiempo y legitimidad. | 6 | CN |
| CN-116 | CN arts. 116–117 | Competencia federal; la Corte tiene competencia **originaria** en las causas en que una provincia es parte. | Provincias que demandan a la Nación. | 6 | CN |
| CN-043 | CN art. 43 | Amparo contra actos u omisiones de autoridad pública con arbitrariedad o ilegalidad manifiesta; el juez puede declarar inconstitucional la norma en que se funda. | Vía para frenar decretos y medidas. | 6 | CN |
| JUR-CC | Práctica constitucional | Control de constitucionalidad **difuso**, en caso concreto y con efectos entre las partes (con excepciones). | Un fallo no deroga una norma: la vuelve inaplicable al caso (a veces con efecto expansivo). | 6 | ⚠ matices jurisprudenciales |
| L-26854 | Ley 26.854 | Medidas cautelares contra el Estado: plazos y requisitos especiales. | Velocidad de la Justicia para suspender medidas. | 6 | Ley · ✔ arts. 4, 5 y 13 verificados en argentina.gob.ar |
| CP-239 | Código Penal art. 239 | Desobediencia a una orden judicial. | Ignorar fallos abre causas y erosiona la legitimidad (INS-09). | 6 | Ley |

## 5. Federalismo y emergencias

| ID | Norma | Regla | Uso en el juego | Etapa | Dato |
|---|---|---|---|---|---|
| CN-121 | CN arts. 121–123 | Las provincias conservan todo el poder no delegado, dictan su constitución y eligen a sus autoridades **sin intervención del Gobierno federal**; deben asegurar la autonomía municipal. | Autonomía provincial (FED-03): calendarios electorales propios, leyes propias. | 2/3 | CN |
| CN-124 | CN art. 124 | Las provincias pueden crear regiones; tienen el **dominio originario de los recursos naturales** de su territorio. | Litio, petróleo, minería: hay que negociar con la provincia. | 3/4 | CN |
| CN-125 | CN arts. 125–126 | Pueden celebrar tratados parciales; no pueden celebrar tratados de carácter político ni emitir moneda (salvo autorización del Congreso). | Límites provinciales; "cuasimonedas" como crisis. | 3/4 | CN |
| CN-128 | CN art. 128 | Los gobernadores son agentes naturales del Gobierno federal para hacer cumplir la Constitución y las leyes de la Nación. | Conflictos por incumplimiento provincial. | 3 | CN |
| CN-129 | CN art. 129 | La Ciudad de Buenos Aires tiene un régimen de gobierno autónomo y un jefe de Gobierno elegido por el pueblo. | CABA como jurisdicción autónoma. | 2/3 | CN |
| CN-006 | CN arts. 6, 75 inc. 31, 99 inc. 20 | Intervención federal: la dispone el Congreso; el Ejecutivo puede decretarla durante el receso, convocando simultáneamente al Congreso. | Remedio extremo en conflictos federales. | 3/5 | CN |
| CN-023 | CN arts. 23, 61, 75 inc. 29, 99 inc. 16 | Estado de sitio por conmoción interior o ataque exterior. Por conmoción interior lo declara el Congreso (el Ejecutivo solo durante el receso); por ataque exterior, el Ejecutivo con acuerdo del Senado. El presidente no puede condenar ni aplicar penas; solo arrestar o trasladar personas, con opción de salir del país. | Respuesta a crisis graves, con costo de legitimidad. | 3/5 | CN |
| CN-014B | CN arts. 14, 14 bis | Derecho de peticionar, de reunión implícito, y de **huelga** garantizado a los gremios. | Las protestas y huelgas son legítimas; reprimirlas tiene costos legales. | 7 | CN |

## 6. Datos institucionales de base

### Diputados por distrito (Ley 22.847) — 257 bancas
| Distrito | Bancas | Distrito | Bancas |
|---|---|---|---|
| Buenos Aires | 70 | San Juan | 6 |
| CABA | 25 | Jujuy | 6 |
| Santa Fe | 19 | Río Negro | 5 |
| Córdoba | 18 | Neuquén | 5 |
| Mendoza | 10 | Formosa | 5 |
| Tucumán | 9 | Chubut | 5 |
| Entre Ríos | 9 | San Luis | 5 |
| Salta | 7 | Catamarca | 5 |
| Chaco | 7 | La Rioja | 5 |
| Corrientes | 7 | La Pampa | 5 |
| Misiones | 7 | Santa Cruz | 5 |
| Santiago del Estero | 7 | Tierra del Fuego | 5 |

En cada bienio, cada distrito renueva la mitad de sus bancas; los distritos con un número impar alternan entre la mitad redondeada hacia arriba y hacia abajo. ✔ **Verificado (Etapa 2):** la cantidad que renueva cada distrito en los años del ciclo 2023/2027 (130 bancas) y del ciclo 2025/2029 (127 bancas) está en `content/provincias/jurisdicciones.yaml`, con su fuente.

### Grupos de renovación del Senado (por tercios)
| Grupo | Distritos | Elecciones |
|---|---|---|
| A | Catamarca, Chubut, Córdoba, Corrientes, La Pampa, Mendoza, Santa Fe, Tucumán | 2027, 2033… |
| B | Buenos Aires, Formosa, Jujuy, La Rioja, Misiones, San Juan, San Luis, Santa Cruz | 2029, 2035… |
| C | CABA, Chaco, Entre Ríos, Neuquén, Río Negro, Salta, Santiago del Estero, Tierra del Fuego | 2031, 2037… |

✔ **Verificado (Etapa 2)** con las renovaciones de 2023 (grupo B) y 2025 (grupo C); el grupo A es el resto, y eligió en 2021.

### Sistema electoral nacional
| ID | Norma | Regla | Dato |
|---|---|---|---|
| E-FECHA | Código Electoral Nacional (Ley 19.945) | Elecciones generales nacionales el **cuarto domingo de octubre** de los años impares. | Ley · ✔ art. 53, verificado en argentina.gob.ar; ✅ implementado (Etapa 5E) |
| E-DHONDT | Ley 19.945 | Diputados: sistema D'Hondt por distrito, con un umbral del 3 % del padrón electoral del distrito. Los cocientes iguales se ordenan por el total de votos de cada lista y, si persiste el empate, por sorteo. | Ley · ✅ implementado en `comun/electoral.ts` (Etapa 2). El umbral se mide sobre el padrón (art. 160) desde la Etapa 5E; en las elecciones anteriores a la partida, sobre votos válidos, y el sorteo se reemplaza por un orden fijo determinista. |
| E-SEN | CN art. 54 | Senado: 2 bancas para la lista más votada y 1 para la segunda. | CN · ✅ implementado (Etapa 2) |
| E-PASO | Ley 26.571 | Primarias abiertas, simultáneas y obligatorias el segundo domingo de agosto. | ⚠ **A verificar:** se suspendieron para 2025 y hay iniciativas para eliminarlas. En el juego es un **parámetro del escenario**. |
| E-BUP | Boleta Única de Papel | Se usa en elecciones nacionales desde 2025. | ⚠ verificar el número de ley y su alcance |
| E-ASUN | CN arts. 90–91; práctica institucional | Asunción presidencial y recambio legislativo el **10 de diciembre**. | CN (plazos) · práctica (fecha) |

---

## 7. Estado de implementación

| Regla | Qué está implementado | Desde | Lo que falta |
|---|---|---|---|
| CN-099-3 | Control: DNU en materia vedada → inconstitucional | Etapa 3 | — |
| JUR-VERROCCHI | Control: DNU con el Congreso sesionando y sin emergencia que cubra la materia → gris | Etapa 3 | ⚠ verificar el alcance de la doctrina |
| CN-100 | Refrendo: decreto sin firma del ministro del ramo (o de todo el Gabinete si es DNU) → sin eficacia | Etapa 3 | — |
| CN-006 | Control y acción: intervención federal por decreto, legal en receso e inconstitucional en sesiones. La del receso convoca a extraordinarias y el Congreso puede revocarla | Etapas 3 y 5B | Que el Congreso la disponga por ley (5C) |
| CN-023 | Control y acción: estado de sitio por decreto, legal en receso e inconstitucional en sesiones, con vencimiento; el del receso va al Congreso, que puede suspenderlo | Etapas 3 y 5B | Que el Congreso lo declare por ley (5C); efectos sobre protestas (Etapa 7) |
| CN-017 | Control: expropiar sin ley → inconstitucional; acción `sectores.expropiar` sobre empresas estratégicas (Etapa 4E) | Etapa 3 | Indemnización y juicios (Etapa 6). ✅ Por ley desde la 5A |
| L-27399-7 | Control y acción: hasta 3 días no laborables turísticos por año, en lunes o viernes; cambian los días hábiles | Etapa 3 | ⚠ verificar el texto vigente |
| CN-099-7 | Acción: el presidente nombra y remueve al Gabinete; la persona acepta o rechaza | Etapa 3 | Embajadores: ver la fila siguiente de la Etapa 8B |
| CN-099-8 | Obligación: discurso de apertura hasta el 1.º de marzo; si no hay, incumplimiento | Etapa 3 | — |
| CN-101 | Obligación: informe mensual del JGM durante las sesiones. Moción de censura: interpelación y remoción por mayoría absoluta del total | Etapas 3 y 5D | ⚠ práctica en meses de receso |
| CN-088 | Línea sucesoria; renuncia que el Congreso acepta o rechaza; Asamblea Legislativa que designa presidente | Etapas 3 y 5D | Presidente de la Corte (Etapa 6) |
| CN-090 / CN-089 | Restricción: edad, y no más de dos fórmulas seguidas en cualquiera de los dos cargos | Etapa 5E | ⚠ Nacimiento en el país: se supone |
| CN-094 | Doble vuelta con 45 %, o 40 % y diez puntos; balotaje a los 28 días | Etapa 5E | — |
| CN-043 / L-26854 | Cautelar con informe previo, seis meses y una prórroga | Etapa 6A | Amparo como proceso separado (tres meses) |
| CN-109 / CP-239 | El presidente acata o desacata cada fallo; desacatar es un acto inconstitucional | Etapa 6A | Causa penal por desobediencia (6C) |
| CN-117 | Restricción: solo un gobernador, por una medida que afecte a su provincia, va directo a la Corte | Etapas 6A y 6C | Conflictos entre provincias |
| CN-070 / L-25320 | La causa sigue, pero la condena espera al desafuero (dos tercios), al juicio político o al fin del cargo | Etapa 6C | Detención en flagrancia |
| CN-099-5 | Control: el indulto es inconstitucional tras la acusación de Diputados, y discutible sin condena firme o por corrupción | Etapa 6C | Conmutación de penas |
| CN-036 / CP-256 / CP-248 | Control: cobrar un retorno es ilegal; la condena firme inhabilita | Etapa 6C | Ley de ética pública |
| CN-017 / L-21499 | Indemnización por acuerdo o por sentencia, con 6 % anual | Etapa 6C | Pago previo en dinero |
| L-26215-44 | Restricción: no se publican encuestas desde ocho días antes de una elección | Etapa 7A | Registro de encuestadoras |
| CN-014 / CN-014-BIS | El derecho de huelga y el de peticionar son legales; desalojar una protesta es discutible sin estado de sitio | Etapa 7B | Orden judicial de desalojo |
| L-14786 | Restricción: conciliación solo en conflictos de trabajo, quince días y una vez | Etapa 7B | Prórroga de cinco días; arbitraje |
| L-25877-24 | Control: parar sin guardia mínima es ilegal | Etapa 7B | Comisión de Garantías |
| L-26522-75 | Control: cadena nacional legal solo con un motivo excepcional o institucional | Etapa 7C | — |
| JUR-PERFIL | Control: repartir la publicidad oficial solo entre los afines es ilegal, y la Justicia lo corrige | Etapa 7C | — |
| CN-122 | Restricción: solo el gobernador convoca, y cada provincia aplica su límite de mandatos y su balotaje | Etapa 7D | Legislaturas, municipios y ley de lemas |
| CN-099-7 (embajadores) | Acción: el presidente propone, el Senado da el acuerdo por mayoría; los que no son de carrera se van con él (Ley 20.957 art. 5) | Etapa 8B | Nombramientos en comisión |
| CN-099-18 | Control: salir del país sin permiso del Congreso es inconstitucional mientras sesiona y legal en el receso | Etapa 8B | ⚠ Si el permiso puede darse por DNU |
| CN-075-22 (tratados) | Restricción: solo rige lo que el Congreso aprueba, sin cambios. Control: denunciar por decreto es discutible | Etapa 8C | Tratados de derechos humanos; ratificación del otro país |
| CN-075-24 | Restricción: mayoría absoluta de cada Cámara y, fuera de Latinoamérica, dos pasos separados por 120 días. Control: denunciar por decreto es inconstitucional | Etapa 8C | — |
| L-22415-664 | Control: un arancel o un embargo por decreto es discutible (CN arts. 75 inc. 1 y 76) | Etapa 8D | ⚠ Arancel externo común del Mercosur |
| L-24156-60 (organismos) | Control: los créditos del Banco Mundial y del BID no necesitan ley | Etapa 8D | Dictamen del BCRA |
| L-26183 | El número de jueces lo fija una ley; decide la mayoría absoluta, y reducir no echa a nadie | Etapas 6A y 6B | — |
| CN-099-4 | Restricción: solo un jurista, para una vacante, con dos tercios del Senado; a los 75 años hace falta un nuevo acuerdo | Etapa 6B | — |
| CN-099-19 | Control: en comisión solo en el receso; discutible si la vacante ya existía | Etapa 6B | Otros empleos con acuerdo del Senado |
| CN-114 | Ternas del Consejo para los juzgados federales, con acuerdo del Senado | Etapa 6B | El Consejo como cuerpo; jurado de enjuiciamiento |
| CN-050 / CN-054 / CN-056 | Renovación por mitades y por tercios el 10/12, con las bancas 2+1 del Senado | Etapas 2 y 5E | — |
| L-19945 | Fecha, cierre de listas a 60 días, umbral del 3 % del padrón y D'Hondt | Etapa 5E | Paridad de género de las listas (art. 60 bis) |
| CN-071 | Interpelación de ministros; el que falta le cuesta legitimidad al Gobierno | Etapa 5D | ⚠ Mayoría: a verificar en los reglamentos |
| CN-053 | Juicio político: comisión, acusación y fallo por dos tercios de los presentes | Etapa 5D | Jueces de la Corte e inhabilitación (Etapa 6) |
| CN-072 | Un legislador no puede ser nombrado sin el consentimiento de su Cámara, que se vota en el recinto; al asumir deja la banca (CN art. 105) | Etapas 3 y 5C4 | ⚠ Mayoría del consentimiento: a verificar en los reglamentos |
| CN-075-2 | Coparticipación automática y diaria con los porcentajes de la Ley 23.548 (arts. 3, 4 y 6, verificados); ninguna acción puede retenerla; un régimen nuevo exige acuerdo, ley-convenio desde el Senado con mayoría absoluta del total y la aprobación de las 23 provincias | Etapas 4B y 5C4 | ⚠ Interpretación de "acuerdos" y de "aprobada por las provincias" (D-046); ⚠ coeficientes de la CABA y Tierra del Fuego |
| L-24156-26 | Obligación: enviar el proyecto de Presupuesto antes del 15/9; si no, incumplimiento | Etapa 4C | — |
| L-24156-27 | Prórroga automática el 1/1 con créditos de continuidad ajustados | Etapa 4C | ⚠ ajustes de detalle del art. 27. ✅ Aprobación por ley desde la 5A, también durante el año |
| L-24156-29 | El crédito es el límite del gasto: lo que no tiene crédito queda impago (deuda flotante) | Etapa 4C | — |
| L-24156-37 | Control: reestructuración del JGM legal hasta el 5 % del total, ilegal por encima; ampliación del total por DNU juzgada por los controles de DNU | Etapa 4C | ⚠ tope del 15 % por finalidad |
| L-24156-60 | La deuda nueva en dólares con privados se refinancia solo dentro de la autorización del presupuesto; los organismos internacionales, sin ella | Etapa 4C | ⚠ deuda en pesos sin tope |
| CN-075-1 | Control: retenciones por decreto, gris con emergencia delegante e inconstitucional sin ella; por ley, legal (5A) | Etapa 4D | — |
| L-27833 / L-24144-4 | Control: emisión para el Tesoro ilegal; las acciones monetarias recuerdan la autarquía del BCRA | Etapa 4D | Autoridades del BCRA como personajes |
| L-27612 | Control: programa con el FMI por DNU, ilegal; por ley, legal, y rige al promulgarse (5A) | Etapa 4D | — |
| L-23548-5 (ATN) | Acción del presidente (asigna el Ministerio del Interior) y control: legal ante desequilibrio provincial, gris si no lo hay | Etapa 4B | ⚠ uso y controles actuales |

| CN-052 | Restricción: los proyectos tributarios entran por Diputados (también el presupuesto, L-24156-26) | Etapa 5A | — |
| CN-064 | Restricción: sin la mayoría absoluta de los miembros presentes no se vota; los bloques muy en contra niegan el quórum | Etapa 5A | — |
| CN-077 / CN-075-2 | Mayoría absoluta del total para el régimen electoral, los partidos y la coparticipación (el Senado es origen en esta última) | Etapa 5A | Proyectos con esas materias (5C y 5E) |
| CN-078 / CN-082 | Ciclo: comisión, Orden del Día, recinto, revisora, sanción expresa | Etapa 5A | Modificaciones de la revisora (art. 81, 5B) |
| CN-080 | Promulgación expresa o tácita a los diez días útiles; veto parcial de una ley ómnibus, con refrendo de todos los ministros (CN art. 100 inc. 13) y control de la Bicameral | Etapas 5A y 5C3 | — |
| CN-081 | Restricción: un proyecto desechado no se repite en el año; los cambios de la revisora vuelven a origen, que elige el texto | Etapas 5A y 5C3 | — |
| CN-083 | Acción `congreso.vetar` dentro del plazo; insistencia por dos tercios en votación nominal por sí o por no en las dos Cámaras; si difieren, no se repite en el año; después de insistir, no hay segundo veto | Etapa 5B | — |
| L-26122 | Cada DNU eficaz pasa a la Bicameral y a las dos Cámaras; solo el rechazo de ambas lo deroga | Etapa 5B | Decretos delegados y de promulgación parcial |
| REG-CAMARAS | Tratamiento sobre tablas por dos tercios ⚠ | Etapa 5B | Verificar en los reglamentos |
| CN-057 | El vicepresidente desempata en el Senado | Etapa 5A | — |
| CN-099-9 | Acción: sesiones extraordinarias con temario; con ellas el Congreso sesiona (D-040) | Etapa 5A | — |
| REG-CAMARAS | Mayoría de los votos emitidos, plazo de observaciones, dictamen de mayoría, voto del presidente de Diputados | Etapa 5A | ⚠ A verificar: no se pudo leer el texto oficial de los reglamentos |

## 8. Cómo se implementa una regla (contrato)

Cada regla de este documento, cuando llega su etapa, se convierte en:
1. Un **control de legalidad** (`sistemas/constitucion/reglas/*.ts`) o una **restricción de procedimiento** del sistema que corresponda (por ejemplo, las mayorías del Congreso).
2. Un **dato** con su `fuente` (el ID de esta tabla) y sus artículos, que se le muestran al jugador en el veredicto.
3. **Tests:** al menos un caso permitido y un caso prohibido.
4. Una fila actualizada en la columna **Etapa / Dato** de este documento.
