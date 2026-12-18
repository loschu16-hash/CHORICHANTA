# Ambientación histórica jugable — ampliación local

Complemento de la integración de 66 mandatos y del trabajo previo de Claude. No modifica el escenario habitual ni los parámetros de dificultad generales.

## Implementado
- 24 perfiles económicos iniciales según época: inflación, actividad, empleo, pobreza, confianza, riesgo, reservas, deuda, fiscalidad y estructura productiva.
- Los datos de esos perfiles son calibraciones ficticias de simulación. No son series oficiales. Las magnitudes monetarias internas se mantienen en unidad normalizada y se informa la moneda histórica en pantalla.
- Contexto institucional y político, partidos y corrientes de la época, prioridades y referentes históricos en el escritorio.
- Disponibilidad por fecha de medios, ciertos impuestos, BCRA, FMI, organismos, instrumentos legales, jurisdicciones y gabinete; las medidas se bloquean también en el motor, no solo en la navegación.
- Tres expedientes económicos recurrentes y doce coyunturas inspiradas en circunstancias históricas, con elecciones que afectan el estado económico y fiscal. La cronología real se registra como referencia, no se fuerza a repetirla.
- Calendarios electorales presidenciales de cuatro o seis años según el inicio del escenario, restricciones aproximadas de reelección y participación, y adaptación del calendario visible.
- Indicadores y gráficos históricos expresados como índices normalizados donde corresponde, y registro de decisiones.
- Conservación de partidas anteriores por medio de campos opcionales.

## Alcance pendiente
No es una reconstrucción econométrica ni jurídico-electoral exacta: faltan series verificadas por año, cambios de denominación monetaria efectivos, geometría territorial histórica, reglas electorales completas, composiciones legislativas exactas, transiciones constitucionales de cada mandato y sucesiones alternativas detalladas. Los referentes históricos informan el contexto; el reparto secundario sigue siendo ficticio. Las crisis y conflictos históricos no reproducen actos de violencia estatal como decisiones premiadas.

## Referencias de contexto
- Banco Central de la República Argentina: historia de la moneda y sus denominaciones.
- Fondo Monetario Internacional: ficha de membresía de Argentina.
- Constitución Nacional: texto y reforma de 1994.
- Catálogo histórico local: historia/epocas.yaml, historia/gobernantes.yaml y historia/doctrinas.yaml.

## Validación
Las pruebas de ambientación comprueban diferencias de época, restricciones institucionales, efectos fiscales, determinismo de guardado y avance de regímenes de distintos años. La validación de contenido y el chequeo TypeScript forman parte del control de entrega.
