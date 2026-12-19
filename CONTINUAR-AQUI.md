# Continuar aquí

Traspaso del 19/12/2026 para quien siga el proyecto desde otra cuenta, sea persona o IA. No hace falta haber visto las conversaciones anteriores.

## Primer mensaje para la cuenta nueva

Pegá esto al empezar:

> Seguí el proyecto CHORICHANTA: https://github.com/loschu16-hash/CHORICHANTA
> La rama más avanzada es `claude/poder-y-experiencia`, no `main`. Cloná el repositorio, pasate a esa rama y leé primero `CONTINUAR-AQUI.md` y `REGLAS-PARA-IAS.md`. Después decime en pocas líneas qué entendiste y qué harías primero. No cambies nada hasta que te confirme, y no fusiones a `main`.

## Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Lo más avanzado | Rama `claude/poder-y-experiencia`. El último código probado es `a934e77`; después solo hay documentación |
| Lo aprobado por el dueño | Rama `main` (`57aace0`). No incluye las dos últimas tandas (D-110 a D-124) |
| Tanda intermedia | `claude/despacho-decretos-crisis`, ya incluida en la más avanzada |
| Reglas de trabajo | [REGLAS-PARA-IAS.md](REGLAS-PARA-IAS.md) |
| Qué está hecho y qué falta, punto por punto | [docs/07-ESTADO-DE-LA-ESPECIFICACION.md](docs/07-ESTADO-DE-LA-ESPECIFICACION.md) |
| Por qué se hizo cada cosa | [docs/01-DECISIONES.md](docs/01-DECISIONES.md). La próxima es D-125 |
| Historia por etapas | [docs/03-HOJA-DE-RUTA.md](docs/03-HOJA-DE-RUTA.md) |
| Origen de las imágenes | [docs/08-INVENTARIO-DE-IMAGENES.md](docs/08-INVENTARIO-DE-IMAGENES.md) |

Las otras ramas son trabajo viejo que se conserva como historia.

## Preparar la computadora

Hace falta Node.js 22 o superior. En PowerShell va `npm.cmd`, porque `npm` a secas está bloqueado.

```powershell
git clone https://github.com/loschu16-hash/CHORICHANTA.git
```

```powershell
git switch claude/poder-y-experiencia
```

```powershell
npm.cmd ci
```

```powershell
npm.cmd run verificar
```

La suite completa tiene 905 pruebas y tarda varios minutos. Se puede partir en cuatro con `npx.cmd vitest run --shard=1/4`.

Para ver el juego: `npm.cmd run web:probar`, en el puerto 5180. **No uses el 5173** en la computadora del dueño: ahí tiene partidas. Para el instalador: `npm.cmd run escritorio:armar`.

## En qué quedó

1. Se implementaron los tres documentos del 19/12: la especificación UX, el documento maestro y la especificación unificada. Lo que falta está en el documento de estado.
2. Se armó el instalador de `a934e77` y se probó en Windows el juego que trae adentro.
3. **El dueño lo está jugando.** Pidió jugar antes de corregir el mapa y a Guido. Lo próximo es preguntarle qué encontró.

### Resultado de la prueba en Windows

Anduvo bien: crear, guardar, cargar, cerrar y reabrir; una medida con doble clic se aplicó una sola vez y dejó recibo; recortar Subsidios un 10 % no cambió ninguna otra partida.

Quedaron dos detalles sin corregir:

- Una vez, un clic sobre «Devaluar» en Gobierno no abrió la medida hasta el segundo intento. No se repitió en seis pruebas. La causa se desconoce.
- Con la ventana más chica, el numerito de pendientes tapa el final de «Escritorio».

No se probó: el asistente de instalación, partidas viejas dentro del ejecutable, el cierre de mes después de un recorte, ni los escenarios históricos en el ejecutable.

## Qué sigue, en orden

Propuesto por Claude a partir de una revisión de ChatGPT. El dueño todavía no aprobó los pasos 2 a 6.

1. **Lo que el dueño encuentre jugando.**
2. **Mapa y Guido**, en un commit aparte, con pruebas:
   - La Ley 576 (11/10/1872) organizó el gobierno del Chaco y la Ley 954 (9/10/1878) creó la Gobernación de la Patagonia. El juego las trata como territorios recién desde 1884. Hay que mostrar por separado la jurisdicción formal y el control real. El dueño pidió que la Patagonia no figure como parte del país antes de Roca: la propuesta es marcarla sin pintarla como gobernada.
   - Guido asumió por acefalía, bajo tutela militar. Hoy tiene poder supremo, igual que una junta. Propuesta: que firme decretos-ley, pero sin poder supremo (`poderSupremo`, en `packages/motor/src/core/regimen.ts`).
3. **Fuente de cada uno de los 53 hechos históricos** (`content/historia/hitos.yaml`), distinguiendo sanción, promulgación y vigencia. Después, calibrar jugando.
4. **Catálogo constitucional mínimo**, con una regla y una prueba por época. Artículos sugeridos por ChatGPT, a verificar: 1860 (3), 1866 (4 y 67 inc. 1), 1898 (37 y 87), 1949 (37, 40 y 78), 1957 (14 bis) y 1994 (54, 90, 94 a 98, 99 inc. 3, 124 y 129).
5. **Entrevistas con respuestas que tengan consecuencias.** Hoy solo se aceptan o se rechazan. Las conferencias con preguntas, los debates por estilo y las promesas ya existen. El gráfico mensual del resultado fiscal también.
6. **Piloto de campaña Rosas → Urquiza:** con 7/10 se abre el siguiente escenario. La nota evalúa el mandato según su punto de partida, no si se copió la historia, y solo sirve para desbloquear. El selector histórico actual queda abierto.

### Decisión pendiente del dueño

ChatGPT propone que un gobierno con poder supremo pueda dictar una medida y no lograr ejecutarla. El dueño pidió que no tenga límites institucionales. Claude sugiere un punto medio: que la medida se cumpla, con resistencia y costo político. Falta que elija.

## Lo que el dueño ya decidió

- Los gobiernos de facto, y Rosas por la suma del poder público, no tienen límites institucionales durante su mandato. La represión nunca da premios.
- No fusionar a `main` ni subir nada sin su aprobación, cada vez.
- Cada tanda va en su commit, con pruebas, y se le muestra qué cambió antes de seguir.
- No bajar la dificultad, no rehacer el juego, no quitar lo que anda y no romper partidas guardadas.
- No inventar delitos ni enfermedades de personas reales (D-108).
- No reemplazar imágenes sin confirmar de dónde salieron. La portada y los retratos se conservan.
- No reinstalar dependencias sin pedido. `npm.cmd ci` en una copia recién clonada es la excepción.
- Prefiere respuestas claras, en castellano rioplatense y sin vueltas.

## Lo que no está en GitHub

Está solo en la computadora del dueño:

- **Partidas guardadas.** Son suyas y no se suben.
- **Instaladores y ejecutables.** Se vuelven a armar desde el código.
- **Originales de las imágenes** (`arte/escenas`, `medios`, `partidos` y `retratos`, unos 560 MB). El juego usa las copias chicas, que sí están en el repositorio.
- **Los documentos originales** con los pedidos, entre ellos `CHORICHANTA-Especificacion-y-prueba-UX-actualizada.docx`. Conviene pasárselos a la cuenta nueva.
- **El video** `CHORICHANTA-Estilizado-Fondo.mp4`, que pide la especificación. No se encontró; hoy se usa `despacho-estilizado.mp4`.

La memoria de la cuenta anterior tampoco se traspasa. Lo importante quedó en este archivo.
