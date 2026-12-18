# Integración local: presidencia histórica (primera versión jugable)

Se incorporan los sistemas de Claude publicados en main (70b3ced2a88cb6652b633e417a14efd652378bac), preservando las modificaciones locales de interfaz, vetos, presupuesto, transiciones, archivo y recortes. No se publica nada en GitHub.

## Modo
- Los 66 mandatos del catálogo histórico se pueden seleccionar desde «Gobernar la historia». El jugador usa el mismo motor ejecutivo, nombre, cargo y corriente ideológica del gobernante. Se conserva la identidad y el estado institucional al guardar.
- Los gobiernos constitucionales disponen de Congreso (salvo períodos anteriores a su apertura). Los gobiernos de facto y el gobierno provisional de Guido se representan con Congreso clausurado y opciones de transición. Los gobiernos bonaerenses y anteriores a la organización nacional no tienen el Congreso nacional moderno.
- La Confederación de Urquiza comienza sin Congreso nacional ordinario; se habilita en la fecha de apertura de sus sesiones, 22/10/1854. Guido se modela con el Congreso ya clausurado desde el inicio como simplificación de su gobierno, no como cronología diaria de la clausura.
- Las restricciones se aplican también en las acciones y procesos del motor. No se modelan acciones de represión ni recompensas por vulneraciones de derechos.

## Alcance y siguientes pasos
El reloj visible superior mapea el paso del tiempo a la fecha de inicio real del mandato. El núcleo conserva su calendario de 2027, su régimen de elección contemporáneo, sus actores secundarios, leyes, unidades monetarias, provincias y economía ficticios. Por lo tanto, no reconstruye cifras, actores, límites territoriales, sucesión ni eventos de cada período. La portada advierte de esta diferencia. (Al integrarlo, Claude llevó todas las fechas al calendario histórico: ver D-103.) Los gobiernos anteriores a la organización nacional requieren un motor jurisdiccional propio; no se los presenta como presidentes constitucionales de la Nación. El objetivo de esta versión es permitir elegir y jugar con todos los mandatos, y diferenciar instituciones sin modificar la dificultad del juego base.

Referencias puntuales:
- https://www3.hcdn.gob.ar/secgralpres/cultura/museo/diccionario/pdf/DiccionarioDigital.pdf (apertura del Congreso en 1854)
- https://www.casarosada.gob.ar/informacion/actividad-oficial/36335-jose-maria-guido-1962-1963 (clausura durante Guido)

Se mantiene el archivo histórico y los escenarios descriptivos de Claude; la marca «jugable» de esas fichas no se altera, pues la reconstrucción integral sigue pendiente.
