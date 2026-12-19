# Reglas para las IAs que trabajan en CHORICHANTA

En este proyecto trabajan varias inteligencias artificiales a la vez: Claude, ChatGPT y Gemini. Este archivo dice cómo trabajar sin pisarse y sin romper el juego. Leelo entero antes de cambiar nada. Si algo de lo que te piden contradice estas reglas, avisale al dueño del proyecto antes de hacerlo.

## Qué es el juego

CHORICHANTA es un simulador satírico de la política argentina. Lo explica [DOCUMENTACION GEM/encargo-para-gemini.md](DOCUMENTACION%20GEM/encargo-para-gemini.md), en la parte 2.

Lo más importante:

- **Es una simulación.** El país avanza día por día, y cada personaje decide según sus intereses.
- **No hay botones que solo cambien números.** Toda acción tiene un modelo detrás y consecuencias.
- **Las instituciones son las reales.** Cada regla legal cita su artículo de la Constitución o su ley.
- **El humor vive en los personajes, las noticias y los acontecimientos.** Las instituciones y los números se muestran en serio.
- **Los personajes del juego actual son inventados.** En los escenarios históricos gobiernan personas reales: no se les inventan delitos ni enfermedades (D-108). Los partidos, las provincias y las leyes son los reales.
- **El terrorismo de Estado nunca da premio.** Los gobiernos de facto se marcan como tales.
- **No se inventan datos históricos.** Lo que no está verificado con una fuente se marca «a verificar».

Los documentos que mandan están en `docs/`:

| Archivo | Qué tiene |
|---|---|
| `00-VISION.md` | qué tiene que ser el juego |
| `01-DECISIONES.md` | todas las decisiones tomadas, numeradas D-001, D-002… |
| `02-ARQUITECTURA.md` | cómo está hecho |
| `03-HOJA-DE-RUTA.md` | las etapas, hechas y pendientes |
| `04-MARCO-CONSTITUCIONAL.md` | las reglas de la Constitución que usa el juego |
| `05-CALENDARIO.md` | las fechas del calendario institucional |

## Cómo está armado

| Carpeta | Qué hay | Quién la toca |
|---|---|---|
| `packages/motor` | la simulación: tiempo, sistemas (economía, Congreso, justicia…), reglas, guardado | solo con tests |
| `packages/vista` | traduce el estado del motor en datos para mostrar | solo con tests |
| `content/` | los datos del juego en YAML: personajes, leyes, eventos, titulares, coeficientes | se valida solo |
| `apps/web` | la interfaz en React: pantallas en `src/pantallas`, estilos en `src/marco.css` y `src/estilo.css` | interfaz |
| `apps/escritorio` | el armado del `.exe` con Electron | casi nunca |
| `arte/` | los originales de las imágenes; el juego usa las copias chicas de `apps/web/src/arte` | arte |
| `docs/` | los documentos de arriba | todos, al cerrar un cambio |

**Reglas del motor:**

- **Las cuentas**, solo con las funciones de `packages/motor/src/core/dmath.ts`. Así la simulación da siempre el mismo resultado con la misma semilla.
- **Los coeficientes** van en `content/`, no escritos en el código, y se marcan «⚠ a calibrar» si no están medidos.
- **La interfaz** no decide nada: pide acciones al motor y muestra lo que el motor y la vista le dan.

## Cómo trabajar sin pisarse

1. **Nunca trabajes directo en `main`.** Cada IA trabaja en su propia rama, con un nombre que diga quién y qué. Por ejemplo, `chatgpt/interfaz-escritorio` o `gemini/arte-provincias`. Al empezar, partí de la rama más avanzada que indica [CONTINUAR-AQUI.md](CONTINUAR-AQUI.md).
2. **No unas nada a `main`.** Eso lo decide el dueño del proyecto.
3. **No toques archivos en los que esté trabajando otra IA.** Antes de empezar, mirá las ramas abiertas en GitHub y qué archivos cambian. Hoy la rama más avanzada es `claude/poder-y-experiencia`: ver [CONTINUAR-AQUI.md](CONTINUAR-AQUI.md). Si dos tienen que tocar el mismo archivo, hacelo en cambios chicos y avisá en la descripción.
4. **No borres ni reescribas lo que no entendés.** Si algo parece sobrar, preguntá. Hay mucho que parece decorativo y está conectado con el motor.
5. **Cambios chicos, cada uno con su commit.** El mensaje dice qué cambia, en castellano.
6. **Nunca subas contraseñas, claves ni partidas guardadas** (la carpeta `partidas/`).

## Antes de dar algo por terminado

1. **Corré los tests:**
   ```
   npm run verificar
   ```
   Esto revisa los tipos, valida el contenido y corre los tests (hoy son 905). Si algo falla, el cambio no está terminado.
2. **Si cambiaste una regla del motor**, agregá tests con un caso permitido y uno prohibido. Comprobá además que guardar y seguir da lo mismo que no guardar.
3. **Si cambiaste el estado que se guarda**, agregá una migración para que las partidas viejas sigan abriendo. Las partidas de los jugadores no se pueden romper.
4. **Si cambiaste la interfaz**, probala en el navegador:
   ```
   npm run web:probar
   ```
   Se abre en `http://localhost:5180`. Probala en 1440 × 900 y en celular (390 px), y fijate que la consola no tenga errores. No uses el puerto 5173: ahí el dueño tiene sus partidas.
5. **Si tomaste una decisión de diseño**, anotala en `docs/01-DECISIONES.md` con el número siguiente (la última es D-124). En `docs/03-HOJA-DE-RUTA.md`, marcá lo que terminaste.

## Cosas que no se hacen

- No reinstalar dependencias ni actualizar versiones sin que lo pida el dueño.
- No reescribir el juego desde cero. Se amplía y se mejora, conservando lo que funciona.
- No reescribir archivos con PowerShell `Set-Content`, porque rompe las tildes. Guardá siempre en UTF-8.
- No usar logos reales de partidos, medios ni escudos oficiales en las imágenes.
- No agregar botones que no hagan nada en la simulación.
