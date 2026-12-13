# Flujo de CI/CD

## Ramas y revisiones

- `develop`: integración continua; recibe PR de `feature/*` y `fix/*`.
- `qa`: candidatos de validación; recibe PR desde `develop`.
- `main`: producción; recibe PR aprobados desde `qa`.
- `hotfix/*`: ramas urgentes basadas en `main`; requieren PR y revisión.
- `release/*`: preparación de una versión desde `develop`, integrada mediante PR a `qa`.

Configura protección de ramas en GitHub (no se puede activar desde los archivos del
repositorio): exige PR, aprobación, resolución de conversaciones y el job `Validate
workspace` antes de integrar en `develop`, `qa` y `main`. Impide pushes directos a esas
ramas y restringe quién puede publicar tags de versión.

## Workflows

- `ci.yml`: formato, lint, typecheck, unit/integration/E2E tests, auditoría y empaquetado
  en Linux, macOS y Windows para PR y push a ramas protegidas.
- `qa.yml`: genera instaladores de QA como artefactos descargables (retención de 30 días).
- `release.yml`: al enviar un tag `vX.Y.Z`, valida que coincida con la versión raíz,
  empaqueta y publica los artefactos en GitHub Releases.
- `nightly.yml`: ejecuta la auditoría de dependencias a diario.

Los instaladores se generan sin firma. La firma y notarización requieren certificados
válidos y secretos por sistema operativo; no configures valores ficticios. Sin secretos,
el build sigue siendo válido y produce instaladores sin firmar.

El job `package` de `release.yml` usa un entorno de GitHub por sistema operativo
(`release-linux`, `release-windows`, `release-macos`), de modo que cada secreto solo llega
al runner que lo necesita. Configura estas variables en cada entorno:

| Sistema | Entorno           | Variables                                                                                                                 | Notas                                                                           |
| ------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Windows | `release-windows` | `CSC_LINK` (certificado `.pfx` en base64), `CSC_KEY_PASSWORD`                                                             | Firma NSIS con `signtool`.                                                      |
| macOS   | `release-macos`   | `CSC_LINK` (certificado `.p12` en base64), `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | La notarización solo se ejecuta si las tres variables de Apple están presentes. |
| Linux   | `release-linux`   | Ninguna                                                                                                                   | AppImage y deb no se firman.                                                    |

`CSC_IDENTITY_AUTO_DISCOVERY` se fija en `false` para que el build nunca busque certificados
en el llavero del runner. Los entornos deben usar la protección de revisores antes de
publicar. Nunca guardes certificados ni contraseñas en el repositorio.

## Crear y publicar una versión

1. Actualiza `version` en el `package.json` raíz.
2. Fusiona el PR aprobado a `main`.
3. Crea y envía el tag que corresponde exactamente a esa versión, por ejemplo
   `git tag v0.1.0` y `git push origin v0.1.0`.
4. Revisa el workflow `Release` y los artefactos publicados.

Los workflows no hacen merge automático, bump de versión ni push usando tokens personales.
