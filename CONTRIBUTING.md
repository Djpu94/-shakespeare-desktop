# Cómo contribuir

Gracias por tu interés en Shakespeare Desktop. Antes de empezar, lee [AGENTS.md](AGENTS.md)
(arquitectura y reglas globales) y [.github/DEVOPS.md](.github/DEVOPS.md) (CI, QA y publicación).

## Flujo de ramas

| Rama        | Propósito                                                          |
| ----------- | ------------------------------------------------------------------ |
| `develop`   | Integración. Recibe `feature/*` y `fix/*`.                         |
| `qa`        | Pruebas previas a producción. Se crea desde `develop`.             |
| `main`      | Producción. Se actualiza desde `qa`.                               |
| `hotfix/*`  | Correcciones urgentes. Se crean desde `main`.                      |
| `release/*` | Preparación de versión. Se crea desde `develop` y se lleva a `qa`. |

1. Crea tu rama desde `develop`: `git switch -c feature/mi-cambio develop`.
2. Haz commits pequeños y con mensajes claros.
3. Abre un pull request hacia `develop` usando la plantilla de `.github/`.

Las etiquetas de versión `vX.Y.Z` deben coincidir con la versión de la raíz de `package.json`.

## Antes de abrir un pull request

```bash
corepack pnpm lint
corepack pnpm format:check
corepack pnpm typecheck
corepack pnpm test
```

Usa `corepack pnpm test:integration` y `corepack pnpm test:e2e` cuando tu cambio afecte
a persistencia o a la interfaz.

## Reglas clave

- El renderer no importa `fs`, `better-sqlite3` ni tokens OAuth. Toda operación privilegiada
  pasa por IPC tipado definido en `packages/shared`.
- Las migraciones de SQLite viven en `packages/infra/src/migrations/` y deben ser
  transaccionales e idempotentes.
- Añade pruebas para el comportamiento que introduces o corriges.
- Actualiza [CHANGELOG.md](CHANGELOG.md) en la sección `Unreleased`.

## Reportar problemas de seguridad

No abras issues públicos para vulnerabilidades; sigue [SECURITY.md](SECURITY.md).
