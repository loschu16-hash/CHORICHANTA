# CHORICHANTA 🇦🇷

Simulador político, económico, institucional y social de la República Argentina. Muy meme por fuera, muy realista por dentro.

> Estado: **Etapas 0 y 2 terminadas**: el motor, y el país modelado con partidos, 46 personajes con IA, 24 jurisdicciones, Congreso, exterior y población. Todavía no hay acciones de gobierno ni interfaz: ver [docs/03-HOJA-DE-RUTA.md](docs/03-HOJA-DE-RUTA.md).

## Documentación

| Documento | Para qué |
|---|---|
| [00-VISION](docs/00-VISION.md) | Qué tiene que ser el juego: requisitos numerados |
| [01-DECISIONES](docs/01-DECISIONES.md) | Por qué se eligió cada cosa |
| [02-ARQUITECTURA](docs/02-ARQUITECTURA.md) | Cómo está construido |
| [03-HOJA-DE-RUTA](docs/03-HOJA-DE-RUTA.md) | Qué existe de verdad y qué falta |
| [04-MARCO-CONSTITUCIONAL](docs/04-MARCO-CONSTITUCIONAL.md) | Reglas constitucionales y legales verificables |
| [05-CALENDARIO](docs/05-CALENDARIO.md) | Tiempo y calendario argentino |

## Requisitos

Node.js 22 o superior.

## Comandos

```powershell
npm install
```
```powershell
npm test
```
```powershell
npm run typecheck
```
```powershell
npm run contenido
```
```powershell
npm run sim -- --dias 400
```
```powershell
npm run inspeccionar -- todo
```
```powershell
npm run verificar
```

- `npm run contenido` valida todo lo que hay en `content/` contra los esquemas de los sistemas.
- `npm run sim` corre la simulación sin interfaz. Opciones: `--semilla`, `--guardar <archivo>`, `--cargar <archivo>` y `--todo` (muestra todas las señales).
- `npm run inspeccionar` muestra el estado del país en tablas. Secciones: `congreso`, `provincias`, `partidos`, `personajes`, `exterior`, `poblacion` o `todo`.
- `npm run verificar` ejecuta en orden: tipos, contenido (incluida la construcción de cada escenario) y tests.

## Estructura

```
content/            datos del juego (YAML)
docs/               documentación de diseño
packages/motor/     simulación: core/ (motor genérico) y sistemas/ (dominio)
tools/              herramientas de línea de comandos
```
