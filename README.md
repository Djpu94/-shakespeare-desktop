# Shakespeare Desktop

App de escritorio para escritores: binder jerárquico, editor con autoguardado, snapshots, Corkboard, Outliner, búsqueda global, modo Focus, asistente de novela y compilación a EPUB/PDF/DOCX/Markdown.

Construida con Electron 45, React 19, Vite, Tailwind CSS v4, SQLite (better-sqlite3 con WAL) y Zod. Inspirada en Scrivener y Manuskript.

## Requisitos

- Node.js >= 22
- Corepack con pnpm 9 (el repositorio fija `pnpm@9.15.9` en `package.json`)

```bash
corepack enable
```

## Instalación

```bash
corepack pnpm install
```

La instalación ejecuta `electron-rebuild` para `better-sqlite3` en `apps/desktop`.

## Comandos

| Comando                          | Descripción                                   |
| -------------------------------- | --------------------------------------------- |
| `corepack pnpm dev`              | Iniciar la aplicación en modo desarrollo      |
| `corepack pnpm build`            | Compilar todos los workspaces                 |
| `corepack pnpm test`             | Pruebas unitarias (Vitest)                    |
| `corepack pnpm test:integration` | Pruebas de integración                        |
| `corepack pnpm test:e2e`         | Pruebas end-to-end (Playwright)               |
| `corepack pnpm lint`             | ESLint                                        |
| `corepack pnpm format:check`     | Verificación de formato con Prettier          |
| `corepack pnpm typecheck`        | Comprobación de tipos en todos los workspaces |
| `corepack pnpm audit`            | Auditoría de dependencias                     |

## Empaquetado

```sh
corepack pnpm --filter @shakespeare/desktop package   # instalador para el SO local
corepack pnpm --filter @shakespeare/desktop icons     # regenera icon.ico e icon.icns desde build/icon.png
```

`package` genera en `apps/desktop/release/` NSIS (Windows), DMG/ZIP (macOS, x64 y arm64)
y AppImage/deb (Linux). Sin variables de firma el build es válido y sin firmar. La firma
y la notarización se describen en [docs/](docs/) y en `.github/DEVOPS.md`.

## Estructura

```text
apps/
  desktop/    Proceso main de Electron, preload e IPC tipado
  renderer/   Interfaz React (sin acceso directo a Node, DB ni red)
packages/
  shared/     Schemas Zod, tipos y utilidades puras
  domain/     Entidades y casos de uso puros
  infra/      SQLite, Google Drive, OneDrive y sistema de archivos
docs/         Documentación de desarrollo, pruebas y diseño
```

## Seguridad

La ventana principal usa `contextIsolation`, `sandbox` y `nodeIntegration: false`, con una
Content-Security-Policy estricta en el renderer. La navegación y las ventanas nuevas quedan
bloqueadas, y los permisos del navegador (cámara, micrófono, notificaciones, geolocalización)
se deniegan. Las URLs `https` se abren en el navegador del sistema. Consulta
[SECURITY.md](SECURITY.md) para reportar vulnerabilidades.

## Documentación

Consulta [docs/](docs/) para la documentación de desarrollo, guías de prueba y roadmap.
Las convenciones del proyecto para agentes y colaboradores están en [AGENTS.md](AGENTS.md).

## Contribuir

Lee [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas y los requisitos de los cambios.

## Licencia

Distribuido bajo la licencia MIT. Consulta [LICENSE](LICENSE).
