# Prompts de mejoras profesionales

Este documento agrupa las mejoras pendientes en **5 prompts**. Cada prompt es una
tarea o PR independiente y debe ejecutarse en el orden indicado. Los prompts 4 y 5
pueden hacerse en paralelo después del prompt 1.

Los prompts del roadmap funcional (proyectos, binder, editor, snapshots, etc.) siguen
en [PROMPTS-DESARROLLO.md](./PROMPTS-DESARROLLO.md). El rediseño UX/UI (Prompt 14 de
ese documento) no se repite aquí.

## Mapa de dependencias

| Orden | Prompt                                           | Requisitos previos |
| ----- | ------------------------------------------------ | ------------------ |
| 1     | Endurecimiento de Electron y base del repo       | Ninguno            |
| 2     | Empaquetado, firma, actualizaciones y CI         | Prompt 1           |
| 3     | Copias de seguridad local y en la nube           | Prompts 1 y 2      |
| 4     | Ficción: personajes, lugares y trama             | Prompt 1           |
| 5     | Escritura: estadísticas, objetivos e importación | Prompt 1           |

## Reglas comunes

Incluye estas reglas al ejecutar **cada** prompt:

```text
Trabaja en el repositorio existente y comprueba su estado (git status) antes de editar.
Sigue AGENTS.md, las skills de .claude/skills y los patrones reales del código. No
supongas que una ruta, script o dependencia existe: compruébalo con grep o view.

Respeta las fronteras del monorepo: el renderer no importa fs, better-sqlite3 ni
secretos; toda operación privilegiada pasa por IPC tipado definido en packages/shared
con schemas Zod, validado en apps/desktop antes de cruzar IPC. Los errores de negocio
usan ApplicationErrorSchema; los inesperados se propagan, no se ocultan.

Implementa solo el alcance del prompt. No añadas dependencias si lo resuelves con lo
instalado; si las necesitas, justifícalas, usa versiones compatibles con el stack y
actualiza pnpm-lock.yaml. No hagas refactors no relacionados.

Valida todo con: corepack pnpm format:check, corepack pnpm lint,
corepack pnpm typecheck, corepack pnpm test, corepack pnpm test:integration y, si
toca UI o Electron, corepack pnpm test:e2e. No desactives checks para pasarlos.

Comenta solo el código que necesite aclaración. Actualiza la documentación directamente
afectada (README, DEVOPS.md, AGENTS.md si cambia una convención).

Entrega: resumen de cambios, decisiones de diseño, archivos afectados y resultado exacto
de cada comando de validación (pasó o falló, con el motivo si falló).
```

---

## Prompt 1 — Endurecimiento de Electron y base del repositorio

```text
Contexto: Electron 45 con sandbox, contextIsolation y nodeIntegration: false en
apps/desktop/src/main.ts. Faltan: Content-Security-Policy en apps/renderer/index.html,
setWindowOpenHandler, control de will-navigate, y handler de permisos. El preload
(apps/desktop/src/preload.cts) debe seguir sin dependencias runtime.

Objetivo: cerrar la superficie de ataque de la ventana y dejar el repositorio con la
documentación mínima de un proyecto open source profesional.

Trabajo técnico:
1. CSP estricta en index.html (default-src 'self'; sin unsafe-eval; connect-src
   limitado a self). Comprueba que Vite en desarrollo (SHAKESPEARE_RENDERER_URL,
   127.0.0.1:5173) siga funcionando; si hace falta, inyecta la CSP solo en build.
2. En createWindow(): setWindowOpenHandler que deniegue todo y abra en el navegador del
   sistema solo URLs https; will-navigate que bloquee cualquier navegación fuera del
   renderer local; session.setPermissionRequestHandler y setPermissionCheckHandler que
   denieguen todos los permisos.
3. Extrae la lógica de decisión de URLs a una función pura en apps/desktop/src y
   cúbrela con tests unitarios (Vitest). No pruebes Electron mockeando su API completa.
4. Revisa el scripts/copy-renderer.mjs y el build para que la CSP llegue al HTML final.
5. Escribe un README real: descripción, requisitos (Node >= 22, corepack/pnpm 9),
   instalación, comandos de AGENTS.md, estructura de carpetas y enlace a docs/.
6. Crea LICENSE (pide al usuario el tipo de licencia antes de elegirla; no la
   inventes), SECURITY.md (cómo reportar vulnerabilidades), CONTRIBUTING.md (ramas
   develop/qa/main según .github/DEVOPS.md) y CHANGELOG.md en formato Keep a Changelog
   con la entrada 0.1.0.
7. Mueve INSPECTOR_TEST_REPORT.md e INSPECTOR_MANUAL_TESTING_GUIDE.md a docs/ y revisa
   si focus-probe.spec.ts e inspector-diagnostic.spec.ts son diagnósticos temporales;
   si lo son, elimínalos o conviértelos en tests de aceptación con aserciones reales.
8. Re-guarda docs/PROMPTS-DESARROLLO.md en UTF-8: el texto tiene mojibake
   ("estÃ¡", "aÃ±ade"). Corrige solo la codificación, sin reescribir contenido.
9. Alinea AGENTS.md con la realidad: packages/server es un stub con Fastify y el proceso
   main usa IPC directo. Decide con el usuario si Fastify se implementa o se retira de
   AGENTS.md y de packages/server/package.json. Haz lo mismo con Zustand y TanStack Query,
   que están declarados en apps/renderer/package.json sin uso.

Entregables:
- Cambios en apps/desktop/src/main.ts, apps/renderer/index.html y el módulo de URLs.
- Tests unitarios de la política de navegación y permisos.
- README.md, LICENSE, SECURITY.md, CONTRIBUTING.md, CHANGELOG.md.
- Documentos movidos a docs/ y diagnósticos resueltos.
- PROMPTS-DESARROLLO.md en UTF-8 válido y AGENTS.md coherente con el código.

Aceptación:
- La app arranca en dev y en build; el renderer carga sin violaciones de CSP en consola.
- Un enlace externo (https) abre el navegador del sistema; un window.open o navegación
  a un dominio externo no abre ventanas nuevas dentro de la app.
- Ningún permiso del navegador (cámara, micrófono, notificaciones, geolocalización)
  se concede.
- Los checks de la sección de reglas comunes pasan.

No hagas: cambiar la arquitectura IPC, añadir un servidor HTTP local para el renderer,
ni elegir una licencia sin confirmación.
```

---

## Prompt 2 — Empaquetado, firma, actualizaciones y CI

```text
Contexto: apps/desktop/package.json solo configura el target AppImage de Linux (appId
com.shakespeare.desktop, productName Shakespeare). Existe build/icon.png, pero no hay
icono .ico para Windows ni .icns para macOS. La CI (.github/workflows/ci.yml) empaqueta
en ubuntu, macos y windows con CSC_IDENTITY_AUTO_DISCOVERY=false. release.yml publica
al enviar un tag vX.Y.Z. DEVOPS.md indica que la firma requiere secretos CSC y Apple y
que no deben configurarse valores ficticios. La CI valida el EPUB con epubcheck, pero
no PDF ni DOCX.

Objetivo: instaladores completos por sistema, actualizaciones automáticas y validación
de todas las exportaciones.

Trabajo técnico:
1. Configura electron-builder para win (nsis), mac (dmg, arquitecturas x64 y arm64)
   y linux (AppImage, y deb si aporta valor). Genera icon.ico e icon.icns a partir de
   build/icon.png con una herramienta reproducible; documenta el comando.
2. Firma: configura la firma de Windows y la notarización de macOS leyendo variables
   de entorno (CSC_LINK, CSC_KEY_PASSWORD, APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD,
   APPLE_TEAM_ID). Solo el job de release recibe los secretos. No inventes valores.
   Sin secretos, el build debe seguir siendo válido y sin firmar, como hoy.
3. Actualizaciones: integra electron-updater con publicación en GitHub Releases
   (provider github). Ejecuta la comprobación al arrancar, solo en producción, y
   muestra al usuario un aviso no intrusivo. Las actualizaciones no deben ejecutarse
   con la app en uso sin confirmación. Valida la respuesta del updater con Zod en main
   antes de exponerla al renderer por IPC.
4. Añade el canal IPC de estado de actualización en packages/shared con su schema, el
   método correspondiente en preload.cts y su tipo en shakespeare.d.ts.
5. CI: añade a la validación un test que genere PDF y DOCX de muestra (las funciones ya
   existen en apps/desktop/src/compilation y packages/infra/src/compilation) y valida
   el DOCX con su parser (zip + XML bien formado) y el PDF con una comprobación de
   cabecera y páginas. Reutiliza el patrón del paso de EPUB de ci.yml.
6. Revisa qa.yml, nightly.yml y release.yml para que el tag coincida con la versión
   raíz (ya existe la validación; verifícala) y que el artefacto de cada SO se adjunte.

Entregables:
- Configuración de electron-builder por plataforma en apps/desktop/package.json.
- build/icon.ico y build/icon.icns, con el script que los genera.
- Módulo de actualizaciones en apps/desktop/src con tests unitarios del estado.
- Canal IPC y schema nuevos en packages/shared, con tests de schema.
- Pasos de CI para PDF y DOCX.
- DEVOPS.md actualizado con las variables de firma por sistema operativo.

Aceptación:
- pnpm --filter @shakespeare/desktop package genera instalador en el SO local sin
  secretos y sin error.
- Con las variables de firma presentes, el build firma (verificable en CI).
- La comprobación de actualizaciones no bloquea el arranque si falla la red.
- CI valida EPUB, PDF y DOCX de muestra.

No hagas: publicar releases, hacer merge ni cambiar versiones; no guardes certificados
en el repositorio.
```

---

## Prompt 3 — Copias de seguridad local y en la nube

```text
Contexto: el Prompt 13 de PROMPTS-DESARROLLO.md define el requisito completo. Este
prompt lo ejecuta de forma concreta. Hoy no existe código de Google Drive ni OneDrive.
La base de datos está en app.getPath("userData")/shakespeare.db (apps/desktop/src/main.ts),
abierta con better-sqlite3 en modo WAL (packages/infra/src/open-database.ts). El
renderer nunca debe tocar fs ni tokens.

Objetivo: copias de seguridad consistentes, verificables y recuperables, primero en
local y después en Google Drive (appDataFolder) y OneDrive (carpeta de la app), con
OAuth 2.0 + PKCE en el navegador del sistema.

Trabajo técnico:
1. Puerto en packages/domain: interfaz BackupProvider (upload, list, download, delete)
   y casos de uso puros: crear backup, aplicar retención (máximo 10 por proveedor),
   decidir si hay cambios desde la última copia, y restaurar.
2. Infra: adaptador de backup local que use la API de backup de better-sqlite3
   (database.backup(destino)), nunca copiar el .db en uso. Genera manifest.json con
   versión de app, esquema de migraciones, timestamp UTC y SHA-256 de la DB y de cada
   archivo incluido; empaqueta en ZIP con jszip (ya instalado en packages/infra).
3. Validación antes de subir y antes de restaurar: hash, versión de manifiesto,
   integridad (PRAGMA integrity_check sobre la copia extraída) y migraciones
   compatibles. Usa Zod para el manifiesto en packages/shared.
4. Restaurar: exige confirmación explícita en el renderer; antes crea un backup local
   de seguridad; reemplaza la DB en una operación recuperable (renombrar, copiar,
   verificar; si falla, restaurar el original). Reinicia la conexión de forma
   controlada.
5. Programación: manual y automática cada 15, 30, 60 o 120 minutos, solo si hubo
   cambios desde la última copia. Reintentos con backoff (máximo 3) solo para errores
   recuperables (red, 429, 5xx). Los errores se devuelven con códigos estables de
   ApplicationErrorSchema, sin tokens ni rutas sensibles en mensajes.
6. Nube: implementa Google Drive (appDataFolder) y OneDrive (carpeta de la app) con
   OAuth 2.0 PKCE. Abre el navegador del sistema; escucha el redirect en un puerto
   loopback efímero o usa el esquema personalizado que se configure. Cifra los tokens
   con safeStorage y guárdalos solo en main. No pongas client_id ni secretos ficticios:
   lee la configuración de variables de entorno y documenta qué debe configurar el
   operador en DEVOPS.md.
7. Renderer: panel de copias con estado (conectado, pendiente, error), última
   ejecución, botones manual, desconectar y restaurar, con mensajes accesibles.
   Expón solo canales IPC tipados.

Entregables:
- Puerto BackupProvider y casos de uso en packages/domain con tests.
- Adaptador local (SQLite backup API + ZIP + manifiesto) en packages/infra con tests de
  integración (*.integration-test.ts).
- Adaptadores Google Drive y OneDrive con proveedores fake en tests unitarios.
- Canales IPC, schemas Zod y tipos en packages/shared.
- Panel en apps/renderer con tests de componente.
- Documentación de configuración OAuth para el operador en DEVOPS.md.

Aceptación (tests con proveedores fake):
- ZIP con manifiesto y hashes correctos; un hash alterado se rechaza.
- Sin cambios no se crea copia nueva.
- Retención conserva exactamente 10.
- Reintentos con backoff en errores recuperables y ningún reintento en errores de
  validación.
- Desconexión borra tokens locales.
- Restauración inválida no toca la DB; restauración fallida hace rollback.
- Prueba de OAuth real solo con credenciales del operador; no se piden ni guardan en
  el repositorio.

No hagas: WebView embebido, tokens en el renderer o en logs, ni sincronización
bidireccional.
```

---

## Prompt 4 — Ficción: personajes, lugares y trama

```text
Contexto: el Prompt 2 de PROMPTS-DESARROLLO.md define modos Ficción y Simple. Hoy el
modo Ficción solo cambia etiquetas (MODE_LABELS en apps/renderer/src/App.tsx) y no hay
secciones de personajes, lugares ni trama. Los contratos del proyecto dicen que
Project y BinderNode viven en packages/shared con Zod como fuente de tipos, que la
metadata es un objeto JSON y que las migraciones van en packages/infra/src/migrations/
con migrateDatabase.

Objetivo: añadir las tres secciones de organización de Ficción sin duplicar el modelo
de datos ni crear controles que fallen.

Trabajo técnico:
1. Decide con el usuario (ask_user) el modelo antes de programar. Opción recomendada:
   las fichas de personajes y lugares son nodos del binder de tipo carpeta con tipo
   semántico en metadata (por ejemplo kind: "character" | "place"), para reutilizar
   el árbol, búsqueda, snapshots y compilación. Si se elige una tabla nueva, crea la
   migración 006 transaccional e idempotente.
2. Extiende los schemas de metadata en packages/shared con validación Zod y tests de
   schema. No dupliques los schemas del binder.
3. Trama: vista de estructura por actos/capítulos basada en el mismo árbol y en
   novel-structure-planner de packages/domain; no crees una segunda fuente de datos.
4. Personajes y lugares: formulario de ficha (nombre, descripción, notas, etiquetas)
   que guarda con el mismo flujo de autoguardado y metadata del Inspector
   (inspector-metadata.ts, use-inspector-metadata.ts).
5. Visibilidad por modo: en Simple estas secciones no aparecen; en Ficción sí. Al
   cambiar de modo, los datos se conservan.
6. Accesibilidad: navegación por teclado en el árbol, etiquetas en controles,
   anuncios de estado en guardado.

Entregables:
- Decisión de modelo registrada en la descripción del PR.
- Schemas y tipos en packages/shared; migración 006 solo si es necesaria.
- Casos de uso y reglas puras en packages/domain con tests.
- Componentes de personajes, lugares y trama en apps/renderer/src/features/fiction/.
- Tests de componente y un test E2E de cambio de modo (apps/renderer/e2e).

Aceptación:
- En modo Ficción aparecen las tres secciones y en Simple no.
- Crear, editar y borrar una ficha se conserva tras reiniciar la app.
- Cambiar de modo no pierde nodos, escenas ni fichas.
- Borrar una ficha respeta las claves foráneas y no deja huérfanos.
- Todo es operable con teclado.

No hagas: integración con servicios externos, relaciones entre personajes (grafo) ni
IA para generar fichas en este prompt.
```

---

## Prompt 5 — Escritura: estadísticas, objetivos e importación

```text
Contexto: el editor (apps/renderer/src/features/editor/RichTextEditor.tsx) usa Lexical
0.54 con un documento RichTextDocument validado en packages/shared/src/rich-text.schema.ts.
Hay estado del cursor (cursor-position.ts), modo Focus y autoguardado
(autosave-controller.ts). Las exportaciones existen en packages/domain/src/compilation.
No hay estadísticas de escritura, objetivos ni importación de archivos.

Objetivo: herramientas de escritura habituales que se apoyen en el modelo actual.

Trabajo técnico:
1. Estadísticas: contador de palabras y caracteres por escena, por carpeta y por
   proyecto. El cálculo es una función pura en packages/domain (entrada: texto plano
   derivado del RichTextDocument, no del DOM). Reutiliza rich-text-dom.ts o su
   equivalente; no dupliques el parser. Cachea por hash del contenido.
2. Objetivos: meta diaria y por proyecto, guardada en las preferencias de proyecto
   (usa el mismo patrón de editor-preferences.ts y su persistencia). Muestra progreso
   en la barra de estado sin interrumpir la escritura. Usa zona horaria local del
   usuario para el corte diario y documenta el criterio.
3. Importación: DOCX y Markdown. Parsea en main (nunca en el renderer), valida el
   resultado con los schemas de RichTextDocument y crea escenas en el binder en una
   sola transacción. Límite de tamaño de archivo y mensajes de error con códigos
   estables. Para DOCX usa mammoth o una alternativa con licencia compatible; justifica
   la elección y añade la dependencia en apps/desktop o packages/infra según el
   límite de capas.
4. Selección de archivo con el diálogo nativo de Electron desde main, igual que
   chooseCompilationFile en apps/desktop/src/main.ts.
5. Corrector ortográfico: no lo implementes en este prompt; deja decidido en
   DEVOPS.md o en un issue si el usuario lo necesita, porque depende de diccionarios
   y licencias.

Entregables:
- Función pura de conteo en packages/domain con tests unitarios (texto vacío, listas,
  encabezados, acentos, emojis).
- Preferencias de objetivo extendidas en packages/shared con schema Zod.
- Componentes de estadísticas y progreso en apps/renderer, con tests de componente.
- Canal IPC de importación en packages/shared, handler en main y tests de integración
  con archivos de muestra (DOCX y Markdown) bajo un directorio de fixtures.
- Archivos de muestra versionados, pequeños y sin datos personales.

Aceptación:
- El conteo coincide con el de un procesador de texto de referencia en los fixtures.
- Un objetivo diario se reinicia a medianoche local y conserva el progreso previo.
- Importar un DOCX de 2 capítulos crea 2 escenas en un solo paso; un archivo corrupto
  falla sin crear nada a medias.
- El autoguardado y el modo Focus no se degradan (los tests existentes pasan).

No hagas: IA para reescribir texto, sincronización de objetivos en la nube ni soporte
de formatos adicionales (PDF, EPUB de entrada).
```

---

## Criterio para avanzar

Un prompt se da por cerrado cuando:

1. Todos los checks de las reglas comunes pasan en local y en CI.
2. Los entregables existen y coinciden con la lista del prompt.
3. Las aceptaciones se verificaron con pruebas automáticas o, si requieren interacción,
   con una lista manual registrada en la descripción del PR.
4. El PR usa la plantilla de [PULL_REQUEST_TEMPLATE.md](../.github/PULL_REQUEST_TEMPLATE.md).
