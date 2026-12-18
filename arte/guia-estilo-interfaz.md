# Guía de estilo — CHORICHANTA

**Dirección de arte:** «Despacho en crisis». La interfaz es el despacho presidencial: madera oscura, paño bordó, papeles cálidos y herrajes discretos. La sátira queda en las noticias, los personajes y los acontecimientos; los datos y las instituciones se presentan con seriedad.

## 1. Sensación

Entrar a CHORICHANTA debe sentirse como sentarse en el despacho de un presidente que tiene demasiados asuntos urgentes y poco margen político. La tensión está en el contraste entre un espacio solemne y el flujo incesante de expedientes, indicadores y noticias.

## 2. Paleta

| Color | Hex | Uso |
|---|---|---|
| Madera profunda | `#241018` | Marco, fondo y zonas de máxima jerarquía |
| Madera cálida | `#3A1B29` | Barra superior, controles y superficies de madera |
| Terciopelo | `#552838` | Acentos bordó y fondos institucionales |
| Papel | `#FBF7EF` | Expedientes, fichas, paneles y ventanas |
| Piso | `#E9E0D7` | Superficie central de trabajo |
| Tinta | `#2B1A1D` | Texto principal |
| Azul institucional | `#263F70` | Acciones principales, selección y navegación activa |
| Oro | `#D9A83D` | Fechas, alertas pendientes y detalles de latón |
| Peligro | `#9D2932` | Riesgos, ilegalidad y alarmas |
| Éxito | `#28664B` | Cumplimientos y resultados favorables |

Los colores de los partidos son datos y no se sustituyen por esta paleta: violeta claro (LLA), amarillo (PRO), rojo (UCR), celeste (Peronismo), azul (Unión por la Patria), bordó (izquierda) y verde petróleo (CRE).

## 3. Tipografía

- **Archivo Variable** (ya incluida en el proyecto): títulos, navegación y texto general.
- **Archivo Variable con cifras tabulares**: indicadores, fechas, porcentajes, votos y montos. Usar `font-variant-numeric: tabular-nums` para que los dígitos no salten al actualizarse.

No incorporar una segunda familia tipográfica: la jerarquía se consigue con peso, tamaño, espaciado y color.

## 4. Componentes

- **Botón:** papel esmaltado, borde fino y sombra inferior de 3 px. Al pasar el mouse aumenta apenas el brillo; al presionar baja 3 px y pierde la sombra. Desactivado: opacidad reducida, sin movimiento. El botón principal es azul institucional; peligro es rojo.
- **Expediente:** carpeta celeste grisácea con pestaña y hoja cálida. El vencimiento vive en la pestaña. Los urgentes llevan pestaña oro. La hoja conserva texto oscuro y acciones claras.
- **Indicador:** placa pequeña de papel con rótulo discreto, cifra tabular destacada y evolución breve. Una alarma usa rojo, nunca solo un cambio de tamaño.
- **Pestaña:** pestañas contiguas sobre una línea azul; la activa tiene fondo azul y texto claro. Hover aclara el papel; pulsación no desplaza el contenido.
- **Ventana de acontecimiento:** papel claro elevado, filete superior azul y escena ilustrada existente como protagonista. El dilema y sus opciones permanecen legibles; no se agregan adornos que compitan con la decisión.
- **Aviso de legalidad:** sello de estado con borde lateral y fondo suave. Verde para permitido, oro para advertencia y rojo para ilegal/inconstitucional. El fundamento jurídico se mantiene visible y legible.
- **Panel lateral:** papel cálido, pestañas de «Qué pasó» y «Los números». Las noticias se agrupan por fecha, como un teletipo editorial; los datos se agrupan por tema.
- **Menú de secciones:** panel claro con textura visual de madera/papel; grupos en versales pequeñas. La sección activa es una placa azul con detalle oro.
- **Barra temporal:** madera oscura; velocidades como controles físicos. El estado elegido usa oro. El mandato se representa como regla grabada, con elecciones marcadas.

## 5. Composición de pantallas

### Inicio
Fondo a pantalla completa con la ilustración existente del despacho. Degradado oscuro a la izquierda para asegurar contraste. Título grande y menú vertical a la izquierda; sonido arriba a la derecha. Los botones son placas de papel con filete oro. Las pantallas de nueva partida, guardadas e historia se presentan como documentos sobre una mesa clara.

### Escritorio
Marco superior de madera con retrato, cargo, fecha, controles de tiempo y acciones de partida. Debajo, seis indicadores en una tira oscura. La columna izquierda contiene las secciones agrupadas en «Tu despacho», «El poder» y «El país». El centro es la mesa de trabajo con portada contextual, expedientes, «Tu rumbo» y objetivos. A la derecha, el panel de novedades y cifras.

### Gobernar
Mantener el buscador y los grupos de medidas arriba. Las medidas se presentan como fichas de catálogo; la medida seleccionada ocupa una hoja principal. El examen de legalidad aparece como sello claro y el acto de firma como acción principal.

### Congreso
El hemiciclo ocupa el centro visual. La composición de bancas conserva los colores partidarios. El proyecto en tratamiento y el recuento de votos se ubican junto al recinto, sin reducir el tamaño de las bancas a un detalle decorativo.

### Provincias
Mapa como documento desplegado sobre la mesa. La provincia seleccionada se acompaña de una ficha con gobernador, caja, postura y relación fiscal. Las leyendas deben identificar cada escala además del color.

### Medios
Tapas ficticias como recortes de prensa, con logos inventados ya existentes. Televisión y radio se distinguen como fuentes; titulares favorables, neutros y críticos conservan códigos de lectura consistentes.

### Acontecimiento
La escena ilustrada ocupa el área superior y tiene el mayor peso visual. Debajo, dilema, contexto y dos o tres respuestas en botones de papel. La pausa del juego se indica sin tapar la escena.

### Elecciones
Resultados y barras partidarias en el centro, con escrutinio progresivo por mesa. El búnker se representa con titulares y retratos existentes, sin convertir los números en decoración. Diferenciar resultado provisorio de resultado definitivo.

### Historia
Una regla cronológica horizontal permite recorrer los años. La ficha del año seleccionado muestra autoridad, régimen, instituciones, partidos y hechos. Los gobiernos de facto se distinguen con un tratamiento sobrio de advertencia, sin símbolos celebratorios.

## 6. Sonido

Los clics son secos y breves, como un botón mecánico; la llegada de expedientes suena a papel apoyado sobre madera. Las alarmas son cortas, reconocibles y reservadas para asuntos que requieren atención. Música y efectos conservan controles independientes.

## 7. Evitar

- Estética de dashboard SaaS: tarjetas blancas idénticas, bordes redondeados excesivos y grandes espacios vacíos.
- Texturas fotográficas ruidosas detrás de textos o indicadores.
- Tipografía ornamental, cifras estrechas o números que cambien de ancho.
- Animaciones largas, parallax o efectos que ralenticen la gestión.
- Banderas, escudos, logos partidarios o retratos de personas reales no autorizados.
- Usar el color como único indicador de estado.
- Chistes visuales en controles institucionales, indicadores, textos constitucionales o avisos de legalidad.
- Eliminar controles o información ya presentes: el rediseño cambia su jerarquía y presentación, no las reglas del juego.
