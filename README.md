# CHORICHANTA 🇦🇷

Simulador político, económico, institucional y social de la República Argentina. Muy meme por fuera, muy realista por dentro.

> Estado: **Etapas 0 a 3 terminadas**: el motor, el país modelado (partidos, 58 personajes con IA, 24 jurisdicciones, Congreso, exterior, población), y la Constitución y el Poder Ejecutivo, con las primeras acciones de gobierno. Todavía no hay economía, Congreso que legisle ni interfaz gráfica: ver [docs/03-HOJA-DE-RUTA.md](docs/03-HOJA-DE-RUTA.md).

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

> **En PowerShell (Windows) usá `npm.cmd` en lugar de `npm`.** Con la política de ejecución que Windows trae por defecto, PowerShell se niega a correr `npm.ps1` ("la ejecución de scripts está deshabilitada en este sistema"). `npm.cmd` es el mismo npm y funciona sin cambiar ninguna configuración de seguridad. En la terminal clásica (`cmd`) o en Git Bash, `npm` anda directo.

```powershell
npm.cmd install
```
```powershell
npm.cmd test
```
```powershell
npm.cmd run typecheck
```
```powershell
npm.cmd run contenido
```
```powershell
npm.cmd run sim -- --dias 400
```
```powershell
npm.cmd run inspeccionar -- todo
```
```powershell
npm.cmd run jugar
```
```powershell
npm.cmd run verificar
```

- `npm run contenido` valida todo lo que hay en `content/` contra los esquemas de los sistemas.
- `npm run sim` corre la simulación sin interfaz. Opciones: `--semilla`, `--guardar <archivo>`, `--cargar <archivo>` y `--todo` (muestra todas las señales).
- `npm run inspeccionar` muestra el estado del país en tablas. Secciones: `congreso`, `provincias`, `partidos`, `personajes`, `exterior`, `poblacion` o `todo`.
- `npm run jugar` te pone en el lugar del presidente, en la terminal. Escribí `ayuda` para ver los comandos; por ejemplo `hacer ejecutivo.reunion_gobernador provincia=cordoba`, `previa ejecutivo.intervencion_federal provincia=formosa causal=sedicion interventor=ramiro_aguirre_lanus` o `avanzar 30`.
- `npm run verificar` ejecuta en orden: tipos, contenido (incluida la construcción de cada escenario) y tests.

## Estructura

```
content/            datos del juego (YAML)
docs/               documentación de diseño
packages/motor/     simulación: core/ (motor genérico) y sistemas/ (dominio)
tools/              herramientas de línea de comandos
```
