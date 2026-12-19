# Inventario de imágenes

Estado al 19/12/2026, en la rama `claude/poder-y-experiencia`. **No se reemplazó ninguna imagen.** Esta sesión no tiene con qué dibujarlas en el estilo aprobado: el listado dice cuáles conviene rehacer y cuáles no se tocan.

La procedencia sale del historial de git y de las decisiones escritas (D-096, D-097, D-098, D-110), no del estilo de la imagen. Donde eso no alcanza, dice «sin confirmar».

## Hechas con Gemini, confirmadas: se pueden rehacer

D-096 y D-098 dicen que son imágenes que hiciste con Gemini el 17/12/2026. Entraron en los commits `a0c4d98`, `30e1d15` y `a1b1035`.

Todas las rutas empiezan en `apps/web/src/arte/`.

### Fondos grandes (16:9, 1920 × 1080)

| Archivo | Dónde se ve | Propuesta |
|---|---|---|
| `escenas/inicio.jpg` | Fondo de Nueva partida, Guardadas, Configuración e Historia, y cabecera del Escritorio | Rehacer primero: es la que más se ve y no combina con la portada |
| `escenas/victoria.jpg` | Escritorio de quien no gobierna, noche de elección, pactos de campaña | Rehacer segundo |
| `escenas/derrota.jpg` | Noche de elección perdida | Rehacer |
| `escenas/salida.jpg` | Fin del gobierno | Rehacer |

### Láminas de acontecimientos (16:9, 1280 de ancho)

| Archivo | Qué ilustra |
|---|---|
| `escenas/apagon.jpg` | Apagón, falta de gas |
| `escenas/asado.jpg` | La foto del asado, fiestas |
| `escenas/campo.jpg` | Tractores en la ruta, reclamos del campo |
| `escenas/carpincho.jpg` | Los carpinchos |
| `escenas/congreso.jpg` | Votos, interpelaciones, la ley con errata |
| `escenas/cumbre.jpg` | Cumbres, invitaciones, conflictos con otros países |
| `escenas/dengue.jpg` | Dengue |
| `escenas/dolar.jpg` | El dólar de domingo, el token presidencial |
| `escenas/escandalo.jpg` | Audios filtrados, preguntas de la prensa |
| `escenas/facultades.jpg` | Tomas de facultades, docentes |
| `escenas/fondo.jpg` | La misión del Fondo, pedidos de plata, ministros peleados |
| `escenas/futbol.jpg` | La copa, los campeones |
| `escenas/incendios.jpg` | Incendios |
| `escenas/inundacion.jpg` | Inundaciones |
| `escenas/justicia.jpg` | Jueces, procesos, la valija |
| `escenas/sequia.jpg` | Sequía y lluvia |
| `escenas/supermercado.jpg` | Remarcación, góndolas, saqueos |

⚠ Las mismas láminas aparecen en partidas de 1835 o 1916, donde un supermercado o un micrófono no corresponden. Al rehacerlas conviene una versión de época para `congreso`, `cumbre`, `campo` y `justicia`.

### Logos y emblemas (cuadrados, 192 × 192)

| Archivo | Dónde se ve |
|---|---|
| `medios/canal_shock.png`, `el_dato_ya.png`, `la_tribuna.png`, `pagina_par.png`, `radio_nacion_profunda.png`, `telefederal.png` | Noticias |
| `partidos/arc.png`, `cre.png`, `fcor.png`, `fl.png`, `iut.png`, `mnp.png`, `mnp_orga.png`, `mpf.png`, `pro.png`, `un.png` | Congreso, Provincias, Elecciones |

⚠ Varios emblemas llevan la sigla anterior del partido (ARC, FL, MNP, IUT). Es un motivo más para rehacerlos.

## No se tocan

| Recurso | Por qué |
|---|---|
| `escenas/despacho-estilizado.jpg` y `.mp4` | Es el fondo de la portada que aprobaste (D-110, commit `d8f4453`) |
| `mapas-historicos/*.png` (5) | Cartografía de referencia del IGN, integrada en `eaed58a` y `718f29d` |
| `retratos/historico_*.jpg` (58) | Retratos de gobernantes, integrados en `eaed58a`. Pediste conservarlos |
| 81 retratos ficticios | Los primeros eran de Gemini (`b12feeb`, `a0c4d98`, `30e1d15`), y los reemplazó la versión redibujada en `dc111a8`. Son los aprobados |
| Íconos de modos y secciones | Son código (`Icono.tsx`), no imágenes |

## Sin confirmar

- **Video de portada.** La especificación nombra `CHORICHANTA-Estilizado-Fondo.mp4` como versión limpia. Ese archivo no está en esta computadora. El que se usa es `despacho-estilizado.mp4`. Si tenés el otro, reemplazarlo es copiar un archivo.
- **Retratos históricos.** El historial dice quién los integró, no con qué herramienta se hicieron. Quedan en revisión, sin cambios.

## Cómo reemplazar una

1. Guardar la imagen nueva con el mismo nombre, la misma proporción y un tamaño igual o mayor.
2. `npm.cmd run arte` la achica y la deja en su lugar.
3. Si falta un archivo, el juego muestra el color de fondo: no se rompe nada.
