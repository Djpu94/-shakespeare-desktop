# Política de seguridad

## Versiones soportadas

Solo la última versión publicada recibe correcciones de seguridad.

| Versión | Soportada |
| ------- | --------- |
| 0.1.x   | Sí        |

## Reportar una vulnerabilidad

No abras un issue público para reportar vulnerabilidades.

Usa la función de **reporte privado de vulnerabilidades** de GitHub en la pestaña
**Security** del repositorio (“Report a vulnerability”). Incluye:

- Descripción del problema y su impacto.
- Pasos para reproducirlo, versión de la aplicación y sistema operativo.
- Una prueba de concepto, si la tienes.

Intentaremos confirmar la recepción en un plazo de 7 días y mantenerte informado del
progreso. Si el reporte es aceptado, coordinaremos la publicación de la corrección y
te daremos crédito si lo deseas.

## Alcance

Son de interés especial los problemas que permitan:

- Ejecutar código o acceder a Node.js, el sistema de archivos o la base de datos desde el renderer.
- Eludir la Content-Security-Policy, la política de navegación o el bloqueo de permisos.
- Exponer tokens OAuth de Google Drive u OneDrive.
