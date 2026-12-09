# Changelog

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/),
y este proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

### Added

- Instaladores por sistema: NSIS para Windows, DMG y ZIP para macOS (x64 y arm64) y
  AppImage/deb para Linux.
- Iconos `icon.ico` e `icon.icns` generados desde `build/icon.png` con
  `pnpm --filter @shakespeare/desktop icons`.
- Comprobación de actualizaciones desde GitHub Releases al arrancar en producción, con un
  aviso no intrusivo. La descarga y la instalación requieren confirmación del usuario.
- Validación en CI de exportaciones de muestra a PDF y DOCX, además del EPUB existente.
- Modo Ficción con secciones de Personajes, Lugares y Trama. Las fichas son nodos del
  binder de tipo `character` y `location`; la trama muestra actos y capítulos del mismo
  árbol. Las etiquetas (`tags`) se editan en el Inspector.

### Changed

- `release.yml` usa entornos de GitHub por sistema operativo para los secretos de firma.
  Sin secretos, el build sigue sin firmar.
- Diseño del panel Ficción: layout de lista y editor, chips de etiquetas, estado vacío
  con pista para crear la primera ficha y confirmación de borrado destacada.
  El panel usa todo el ancho disponible, el guardado aparece junto al editor y los
  errores usan el componente `InlineAlert` compartido.

## [0.1.0] - 2026-01-01

### Added

- Versión inicial: binder jerárquico, editor con autoguardado, snapshots, Corkboard,
  Outliner, búsqueda global, modo Focus, asistente de novela y compilación a
  EPUB/PDF/DOCX/Markdown.
- Copias de seguridad en Google Drive y OneDrive.

### Security

- Ventana principal con `contextIsolation`, `sandbox` y `nodeIntegration: false`.
- Content-Security-Policy estricta en el renderer.
- Bloqueo de ventanas nuevas y de navegación fuera del renderer; las URLs `https` se abren
  en el navegador del sistema.
- Denegación de permisos del navegador (cámara, micrófono, notificaciones, geolocalización).

[Unreleased]: https://github.com/Djpu94/-shakespeare-desktop/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Djpu94/-shakespeare-desktop/releases/tag/v0.1.0
