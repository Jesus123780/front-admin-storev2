# Venty — Aplicación de escritorio para punto de venta

> **Versión documentada:** `1.0.16` (según el `package.json` proporcionado).  
> **Repositorio:** [Jesus123780/front-admin-storev2](https://github.com/Jesus123780/front-admin-storev2)  
> **Estado de distribución:** un tag `vX.Y.Z` publica Windows x64, macOS arm64 y macOS x64 en una sola Release (`.github/workflows/release.yml`). Instaladores sin firma de código; en macOS la actualización es manual.

Venty es una aplicación de escritorio desarrollada con **Next.js App Router, React, TypeScript y Electron**, acompañada de un **backend local independiente** para funciones de punto de venta. En producción, Electron arranca el backend empaquetado y sirve la aplicación Next.js desde un servidor local; la ventana carga esa interfaz mediante `localhost`. El proyecto incorpora una interfaz de actualizaciones, conectada con `electron-updater` y GitHub Releases.

Este documento reemplaza las instrucciones del boilerplate original basadas en `make` y `pnpm`: **los scripts reales del proyecto se ejecutan con `npm`**.

## Contenido

1. [Tecnologías y arquitectura](#tecnologías-y-arquitectura)
2. [Requisitos previos](#requisitos-previos)
3. [Instalación y desarrollo local](#instalación-y-desarrollo-local)
4. [Estructura y configuración](#estructura-y-configuración)
5. [Pruebas y verificaciones](#pruebas-y-verificaciones)
6. [Empaquetado: cómo queda el backend](#empaquetado-cómo-queda-el-backend) · [Un solo comando](#empaquetado-en-un-solo-comando-macos-y-windows) · [Compilación local para macOS](#compilación-local-para-macos-probado-en-apple-silicon)
7. [Compilación para Windows](#compilación-para-windows)
8. [GitHub Actions y publicación](#github-actions-y-publicación)
9. [Publicar una versión](#publicar-una-versión)
10. [Actualizaciones automáticas](#actualizaciones-automáticas)
11. [Problemas habituales](#problemas-habituales)
12. [Seguridad y recomendaciones](#seguridad-y-recomendaciones)

## Tecnologías y arquitectura

| Componente | Tecnología / función |
| --- | --- |
| Frontend | Next.js `15.2.4` (App Router, SSR/RSC), React `19`, TypeScript |
| Aplicación de escritorio | Electron `31.3.1` |
| Empaquetado | `electron-builder` `24.13.3`, `tsup` |
| Actualizaciones | `electron-updater` `6.8.11`, `electron-log` |
| Datos y consultas frontend | Apollo Client, TanStack React Query |
| Backend local | Repositorio separado `foodi-app-org/front-back-server` |
| Backend empaquetado | `@yao-pkg/pkg` (utilizado en los workflows), ejecutable nativo por plataforma |
| Distribución | GitHub Actions y GitHub Releases |

```text
GitHub Releases
       │ (manifiestos y paquetes por sistema)
       ▼
Electron Main ── electron-updater
       │ eventos IPC
       ▼
preload.ts ── window.updater
       │
       ▼
useElectronUpdater (npm-pkg-hook)
       │
       ▼
ElectronUpdateModal (Next.js / React)

Al iniciar Venty empaquetado:
Electron ──► backend local nativo
         └─► servidor Next.js standalone ──► ventana Electron
```

En `electron/src/main.ts`, la ventana utiliza `nodeIntegration: false`, `contextIsolation: true` y un `preload` que expone una API delimitada para el actualizador. El backend local y el servidor Next.js son procesos/servicios diferentes; una compilación de frontend correcta no garantiza que el backend empaquetado funcione.

## Requisitos previos

- **Node.js 22** y npm compatible (los workflows de CI utilizan Node 22).
- Git y acceso a los repositorios de frontend y backend.
- macOS para generar y probar binarios macOS; Windows o el runner Windows de GitHub para NSIS.
- Para compilar dependencias nativas: herramientas de compilación del sistema y **Python 3.11** (utilizado por el CI).
- Para distribuir a clientes Mac: membresía Apple Developer, certificado `Developer ID Application`, firma y notarización.

> Los comandos siguientes suponen una terminal situada en la raíz de `front-admin-storev2`. No subas archivos `.env`, certificados, tokens ni datos de clientes al repositorio.

## Instalación y desarrollo local

### 1. Clonar e instalar

```bash
git clone git@github.com:Jesus123780/front-admin-storev2.git
cd front-admin-storev2
nvm use 22                   # o nvm install 22 && nvm use 22
npm ci
```

Si ya tienes el repositorio, evita volver a clonarlo. `npm ci` instala según `package-lock.json` y ejecuta el `postinstall` que prepara las dependencias de Electron.

### 2. Preparar el entorno

Configura las variables exigidas por el frontend y el backend según el entorno correspondiente. La configuración actual de Next.js hace referencia, entre otras, a:

- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `NEXT_PUBLIC_BUSINESS_TITLE`
- `URL_ADMIN_SERVER`
- `NEXT_PUBLIC_URL_BASE`
- `NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET`
- `NEXT_LOCAL_SALES_STORE`

**Aviso de seguridad:** `next.config.mjs` incluye `NEXTAUTH_SECRET` dentro de `env`; Next.js puede incorporar estos valores al bundle. Revisa y elimina la exposición de secretos antes de distribuir aplicaciones. Nunca empaquetes claves privadas en el cliente. No se documentan valores reales aquí.

### 3. Iniciar el entorno de desarrollo

El script principal disponible es:

```bash
npm run dev
```

Inicia Next.js en el puerto **3000** y luego Electron cuando el servidor responde. Existe además:

```bash
npm run next:dev
```

Este último ejecuta `electron/src/start.next-dev.js`, un iniciador alternativo del proyecto. Para probar Next.js por separado:

```bash
npx next dev -p 3000
```

En desarrollo, la aplicación puede requerir que el backend se ejecute por separado y esté configurado según las URLs/puertos locales. **`npm run dev` no equivale al instalador completo con backend nativo**.

### 4. Compilar el frontend y Electron por separado

```bash
npm run next:build
npm run electron:compile
```

Comprueba los archivos esperados:

```bash
test -f .next/standalone/server.js
test -f build/main.js
test -f build/preload.js
```

`next.config.mjs` utiliza `output: 'standalone'`; `electron-builder` incorpora `.next/standalone`, `.next/static`, `public` y `build` al paquete.

## Estructura y configuración

```text
front-admin-storev2/
├── src/
│   ├── app/                          # Next.js App Router
│   └── components/
│       └── ElectronUpdateModal/      # Interfaz de actualizaciones
├── electron/
│   └── src/
│       ├── main.ts                   # Ventana, servidores y updater
│       ├── preload.ts                # Bridge IPC
│       ├── services/
│       │   ├── autoUpdater.ts        # Búsqueda, descarga e instalación
│       │   ├── startBackend.ts       # Ejecutable backend por plataforma
│       │   └── startNextServer.ts    # Servidor Next.js empaquetado
│       └── shared/
├── scripts/
│   ├── package-desktop.cjs           # Empaquetado local en un comando
│   └── ci/configure-backend-pkg.cjs  # Config de pkg para el backend en CI
├── .github/workflows/
│   └── release.yml                   # Release multiplataforma por tag
├── front-back-server/               # Ejecutables del backend (generados)
├── .next/                            # Salida de Next.js (generada)
├── build/                            # Salida de tsup (generada)
├── dist/                             # Artefactos Electron Builder
├── next.config.mjs
└── package.json
```

### Configuración de Electron Builder

El `package.json` define actualmente:

- `appId`: `com.saybackend.nextjs-electronJ`
- `executableName`: `NextJSElectronJ`
- Windows: instalador **NSIS** (`.exe`), con accesos directos y elección de carpeta.
- `publish`: proveedor GitHub, repositorio `Jesus123780/front-admin-storev2`.
- Backend empaquetado **por plataforma** (`extraResources`):
  - `build.win`: `front-back-server/front-back-server.exe` → `resources/front-back-server.exe`.
  - `build.mac`: `front-back-server/front-back-server-mac-${arch}` → `resources/front-back-server-mac-${arch}` (`arm64` o `x64`).
- En CI, los nombres de archivo y los objetivos `dmg`/`zip` se pasan como `-c.*` a `electron-builder`; `package.json` no se modifica.

## Pruebas y verificaciones

```bash
npm run type-check
npm run lint
npm run test:next
npm run test:electron
npm test
npm run next:build
```

Pruebas end-to-end:

```bash
npm run e2e
npm run e2e:report
```

`npm run check` agrupa lint y verificación de tipos. El proyecto tiene algunas comprobaciones de TypeScript/ESLint deshabilitadas durante `next build` en `next.config.mjs`; por ello, ejecutar `npm run next:build` **no sustituye** `npm run check` ni las pruebas.

## Empaquetado: cómo queda el backend

La app de escritorio lleva dentro dos piezas:

| Pieza | Origen | Dónde queda en la app | Quién la arranca |
|---|---|---|---|
| Next.js (UI) + Electron | este repo (`.next/standalone`, `build/main.js`) | `app.asar` / `app/` | Electron |
| Backend (`front-back-server`) | binario `pkg` del repo `front-back-server` | `resources/front-back-server.exe` (Windows) o `resources/front-back-server-mac-<arch>` (macOS) | Electron, como proceso hijo |

En ejecución, Electron arranca Next en un puerto del sistema (prefiere el último usado y 30011), abre la ventana y lanza el backend con `PORT=0`. El backend avisa con `POS_READY` cuando escucha y la ventana se recarga con su URL real (`window.__POS_RUNTIME__`). El servidor de impresión va dentro del backend (solo loopback). Al cerrar la app, Electron detiene el backend (drena impresión) y, si Electron muere, el backend se apaga solo. Los datos (SQLite, imágenes) viven en `~/app_data` (o `PATH_EXTERNAL_OS`), fuera de la instalación.

Cada sistema necesita **su propio** binario del backend: el `.exe` no funciona en macOS. `sqlite3` es nativo, así que cada binario se genera en una máquina de ese sistema y arquitectura.

> **Secretos:** `pkg.assets` del backend incluye `.env` (útil para pruebas locales). Un binario construido así contiene esos secretos: **no lo distribuyas**. Los workflows de GitHub borran `.env` antes de empaquetar.

## Empaquetado en un solo comando (macOS y Windows)

```bash
npm run package:desktop              # instaladores del SO actual: .dmg + .zip (macOS) o NSIS .exe (Windows)
npm run package:desktop -- --dir     # solo la carpeta de la app, para probar rápido
npm run package:desktop -- --skip-backend   # reutiliza ./front-back-server sin recompilar el backend
```

El mismo comando sirve en macOS (arm64/x64) y en Windows x64; genera para el sistema y la arquitectura donde se ejecuta. Hace, en orden: backend (`npm ci` si falta, `prepare-build`, binario `pkg` del SO), `backend:copy`, `next:build`, `electron:compile` y `electron-builder --publish never`. Resultado en `dist/`.

- El backend se busca en `../front-back-server` (o `POS_BACKEND_REPO=/ruta`).
- No hay compilación cruzada: el `.exe` se genera en Windows y el binario de Mac en un Mac (sqlite3 es nativo).
- En macOS, sin certificado, la app queda sin firmar (prueba local). Con `CSC_LINK` configurado, electron-builder firma.
- El inicio de sesión con Google usa el servicio HTTPS de identidad configurado en `AUTH_BROKER_URL`; Electron abre esa autorización en el navegador del sistema y no incorpora credenciales de Google en el ejecutable. El broker devuelve una aserción RS256 breve, no el ID token de Google; el backend local verifica la firma, el nonce y la transacción antes de emitir sesión. Para empaquetar Electron, `AUTH_BROKER_SIGNING_PUBLIC_KEY` debe estar disponible al compilar; tsup incluye solo la clave pública. Activa `NEXT_PUBLIC_AUTH_BROKER_ENABLED=true` en el build y `AUTH_BROKER_ENABLED=true` en Vercel y el backend solo cuando el broker esté configurado; contraseña y QR siguen disponibles sin Internet.

Los pasos manuales equivalentes están en las secciones siguientes.

## Compilación local para macOS (probado en Apple Silicon)

Requisitos: los repos hermanos `../front-back-server` y este; Node instalado en el Mac (el binario lleva su propio Node 16).

### 1. Backend: compilar y empaquetar

```bash
cd ../front-back-server
npm ci                       # solo la primera vez
npm run prepare-build        # tsc + resolución de alias (@modules/...) + copia de .gql a build/
npm run build:pkg:mac-arm64  # → dist/front-back-server-mac-arm64 (firmado ad-hoc con codesign)
# Mac Intel: npm run build:pkg:mac-x64 (ejecútalo en un Mac x64)
```

Prueba rápida opcional del binario (debe imprimir `POS_READY {...}` y salir al cerrar stdin):

```bash
PORT=0 PRINT_MANAGER_PORT=0 POS_ORCHESTRATED=1 POS_BIND_HOST=127.0.0.1 ./dist/front-back-server-mac-arm64
```

### 2. Frontend: Next, Electron y copia del backend

```bash
cd ../front-admin-storev2
npm run next:build
npm run electron:compile   # tsup; no incorpora credenciales OAuth de Google
npm run backend:copy       # copia ../front-back-server/dist → ./front-back-server/ (ignorado por git)
test -x front-back-server/front-back-server-mac-arm64
```

### 3. Empaquetar sin publicar

```bash
npx electron-builder --dir --mac                    # carpeta .app: dist/mac-arm64/NextJSElectronJ.app
# o instalables: CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dmg zip --arm64 --publish never
open dist/mac-arm64/NextJSElectronJ.app
```

Comprobación: en los logs (`.../Contents/MacOS/NextJSElectronJ` lanzado desde una terminal) deben aparecer `service_ready` de `frontend`, `backend` y `print-manager`, y `services_ready` con `backendUrl`. Al salir: `shutdown_completed` y ningún proceso `front-back-server-mac-*` vivo.

La app no está firmada con Developer ID: sirve para pruebas locales. Para distribuir a clientes hace falta firma y notarización (no desactives Gatekeeper de forma general).

## Compilación para Windows

El camino reproducible recomendado es **GitHub Actions**, que genera el backend `front-back-server.exe` en Windows, compila Next.js y Electron, y crea un instalador NSIS.

Para empaquetar manualmente en un entorno Windows que **ya tenga**:

- `.next/standalone/server.js`,
- `build/main.js` y `build/preload.js`,
- `front-back-server/front-back-server.exe` construido para Windows,

puedes ejecutar:

```powershell
npx electron-builder --win nsis --publish never
```

El comando **no compila automáticamente el backend**. Para generarlo en Windows: en `../front-back-server`, `npm run prepare-build` y `npm run build:pkg` (→ `dist/front-back-server.exe`); en este repo, `npm run backend:copy`. También puedes reproducir los pasos del job `windows` de `.github/workflows/release.yml` o utilizar GitHub Actions. No uses un ejecutable macOS en Windows.

## GitHub Actions y publicación

Un solo workflow, `.github/workflows/release.yml`, publica Windows y macOS en la misma GitHub Release.

| Disparo | Resultado |
| --- | --- |
| Push de un tag `vX.Y.Z` | Compila las tres plataformas y publica la Release |
| `workflow_dispatch` (manual) | Compila y deja los instaladores en **Actions → Artifacts**, sin publicar |
| Push a `main` | No publica nada |

Jobs, cada uno en su runner:

1. **`preflight`** (`ubuntu-latest`): el tag debe ser igual a `v` + `version` de `package.json`, la variable `AUTH_BROKER_SIGNING_PUBLIC_KEY` no puede estar vacía y la Release del tag no debe existir.
2. **`windows`** (`windows-2022`): Next.js en `C:` (arreglo ya probado), backend con `@yao-pkg/pkg` (Node 22, `--sea`), servicio de WhatsApp (`npm run package:desktop -- --only-whatsapp`), Electron y NSIS.
3. **`macos`** (`macos-latest` para arm64, `macos-15-intel` para x64): lo mismo, con DMG y ZIP sin firma. x64 necesita un runner Intel porque `sqlite3` es nativo y no hay compilación cruzada.
4. **`publish`** (`ubuntu-latest`, solo con tag): une los dos `latest-mac.yml`, crea las copias con nombre fijo, comprueba que estén todos los archivos, crea la Release **como borrador**, sube todo y solo entonces ejecuta `gh release edit --draft=false --latest`. Nunca hay una *latest* incompleta.

Repos hermanos (se descargan en cada job; el empaquetado no los trae solo):

- `foodi-app-org/front-back-server`: backend local. Rama o tag tomado de la variable de repositorio `BACKEND_REF` (por defecto `main`). Para fijar una versión: `gh variable set BACKEND_REF -R Jesus123780/front-admin-storev2 --body v1.2.3`.
- `Jesus123780/ms-whatsapp-notifications`: servicio de WhatsApp embebido (`dist/whatsapp-service`).

El backend se compila con Node 22 (el ABI de su `sqlite3` debe coincidir con el runtime `node22` de pkg); el frontend con Node 24.

### Token y secretos

Los tres repos son **públicos** y la Release se escribe en este mismo repo, así que basta el `GITHUB_TOKEN` del workflow (`contents: write` solo en el job `publish`). No hay que crear tokens.

Si algún repo hermano pasa a ser privado, crea un token *fine-grained* (Settings → Developer settings → Fine-grained tokens):

- **Resource owner**: el dueño del repo privado (para `front-back-server`, la organización `foodi-app-org`, que debe aceptar tokens fine-grained).
- **Repositorios**: solo los privados que se descargan.
- **Permisos**: Contents: Read-only (Metadata se agrega solo).
- **Vencimiento**: el máximo que permita la organización; anótalo y renuévalo antes.

Guárdalo como secreto (comprueba antes que `pbpaste | cut -c1-11` imprima `github_pat_`):

```bash
pbpaste | tr -d '[:space:]' | gh secret set RELEASES_TOKEN -R Jesus123780/front-admin-storev2
```

y agrega `token: ${{ secrets.RELEASES_TOKEN }}` al `actions/checkout` de ese repo.

Para empujar cambios en `.github/workflows/` con `gh`/HTTPS hace falta el scope `workflow`: `gh auth refresh -h github.com -s workflow`.

### Archivos de cada Release

| Archivo | Uso |
| --- | --- |
| `Venty-Windows-x64.exe` | Botón de descarga de la landing (`releases/latest/download/…`) |
| `Venty-Mac-arm64.dmg`, `Venty-Mac-x64.dmg` | Botones de la landing y descarga manual desde la app en macOS |
| `nextjs_approuter_electron-Setup-X.Y.Z.exe` + `.blockmap` | Actualización automática de Windows (lo referencia `latest.yml`) |
| `latest.yml` | Manifiesto que consulta `electron-updater` en Windows |
| `Venty-X.Y.Z-mac-{arm64,x64}.zip` + `.blockmap` | Paquete de actualización de macOS (referenciado en `latest-mac.yml`) |
| `Venty-X.Y.Z-mac-{arm64,x64}.dmg` + `.blockmap` | Instaladores versionados de macOS |
| `latest-mac.yml` | Manifiesto de macOS con los ZIP de ambas arquitecturas |
| `SHA512SUMS.txt` | Sumas de verificación de todos los archivos |

Los nombres versionados no deben cambiar: las apps instaladas los encuentran a través de `latest*.yml`. El nombre del exe no lleva espacios porque GitHub los reemplaza al subir y `latest.yml` dejaría de coincidir. `appId` y `name` de `package.json` tampoco deben cambiar: identifican la instalación existente.

## Publicar una versión

Publicar una release basta para actualizar todo: la landing ([pos-landing](https://pos-landing.juvinaojesusd.workers.dev), repo privado `Jesus123780/pos-landing`) enlaza `releases/latest/download/<nombre fijo>` y lee la versión de la última release, así que **no se vuelve a desplegar**.

El tag debe ser exactamente `v` + `version` de `package.json`; si no coincide, el workflow se detiene antes de compilar.

```bash
git switch main && git pull --rebase origin main
npm version patch --no-git-tag-version          # o minor / major
git add package.json package-lock.json
git commit -m "chore(release): vX.Y.Z"
git push origin main
git tag -a vX.Y.Z -m "Venty vX.Y.Z"
git push origin vX.Y.Z
gh run watch -R Jesus123780/front-admin-storev2 "$(gh run list -R Jesus123780/front-admin-storev2 -w Release -L 1 --json databaseId -q '.[0].databaseId')"
```

Antes del tag conviene ejecutar `npm run check`, `npm test` y `npm run next:build`. Al terminar:

```bash
curl -sIL https://github.com/Jesus123780/front-admin-storev2/releases/latest/download/Venty-Windows-x64.exe | grep -E '^HTTP'
curl -sL https://github.com/Jesus123780/front-admin-storev2/releases/latest/download/latest.yml | head -1
```

Luego instala en un equipo de prueba y valida arranque, backend, venta de prueba, datos locales y actualización desde la versión anterior.

### Qué pasa después del tag

1. El workflow **Release** compila Windows x64, macOS arm64 y macOS x64 (puede tardar más de una hora).
2. Crea la release como **borrador** con instaladores fijos y versionados, `latest.yml`, `latest-mac.yml` y `.blockmap`.
3. Solo con todo subido la marca como **latest**. Desde ese momento:
   - **Landing**: los botones descargan la versión nueva y la página muestra el número nuevo. El navegador guarda la versión 10 minutos en `sessionStorage` y el valor inicial es el del último despliegue de la landing, así que puede verse la anterior un rato.
   - **Windows**: la app instalada detecta la versión, la descarga y ofrece **Reiniciar e instalar**.
   - **macOS**: la app avisa y **Descargar instalador** abre el dmg nuevo; la instalación es manual (sin firma de Apple).

Solo hace falta volver a desplegar la landing si cambia su contenido (`npm run build && npx wrangler deploy --assets=./dist --name pos-landing --compatibility-date 2026-12-01` en el repo de la landing).

> **v1.0.18** se publicó con el workflow anterior: las copias de nombre fijo de esa release se subieron a mano. Una release publicada sin `release.yml` no tiene esos archivos y los botones de la landing devuelven 404.

### Reintentar un tag

Si el workflow falla **antes** de `publish`, no existe Release: corrige en `main` y vuelve a crear el tag sobre el commit nuevo.

```bash
git push origin :refs/tags/vX.Y.Z && git tag -d vX.Y.Z
git tag -a vX.Y.Z -m "Venty vX.Y.Z" && git push origin vX.Y.Z
```

Si falló **dentro** de `publish` y quedó un borrador: `gh release delete vX.Y.Z -R Jesus123780/front-admin-storev2 --yes` y luego **Re-run failed jobs** en Actions (o recrea el tag). Si la Release ya se publicó como *latest*, no la reutilices: publica la versión siguiente.

## Actualizaciones automáticas

En la app **empaquetada**, `initializeAutoUpdater()` (`electron/src/services/autoUpdater.ts`) consulta GitHub al arrancar con `allowPrerelease = false`, `allowDowngrade = false` y `autoInstallOnAppQuit = false`. Los eventos llegan por `electron/src/preload.ts` al hook `useElectronUpdater` de `npm-pkg-hook` y a `src/components/ElectronUpdateModal/index.tsx`. En desarrollo (`app.isPackaged === false`) no se consulta nada.

- **Windows**: descarga automática y botón **Reiniciar e instalar** (`quitAndInstall`). Funciona sin firma de código; SmartScreen puede advertir en la primera instalación.
- **macOS**: Squirrel.Mac solo instala actualizaciones de apps firmadas con Developer ID, y los paquetes son sin firma (`CSC_IDENTITY_AUTO_DISCOVERY=false`). Por eso en macOS la app **no descarga**: muestra la versión nueva y el botón **Descargar instalador** abre `Venty-Mac-<arch>.dmg` de la última Release; el usuario reemplaza la app a mano. Las instalaciones anteriores a este cambio no muestran el aviso. El hook `scripts/adhoc-sign-mac.cjs` (`build.afterPack`) firma ad-hoc todo el bundle cuando no hay certificado. Sin él, la app solo trae la firma del linker en el ejecutable y macOS dice que **«está dañada y no se puede abrir»** al abrir un dmg descargado (v1.0.18 y anteriores). Con el bundle sellado, la primera vez macOS avisa que no puede verificar al desarrollador: abre **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente**.

Para una app ya instalada que dice «dañada»: arrástrala a Aplicaciones y ejecuta `xattr -dr com.apple.quarantine /Applications/NextJSElectronJ.app`.

Pendiente: firma (Developer ID + notarización en macOS, certificado de código en Windows) para habilitar la instalación automática en macOS.

**Recomendación POS:** mantener la confirmación del usuario antes de reiniciar, para no interrumpir una venta.

## Problemas habituales

| Síntoma | Causa probable | Qué revisar |
| --- | --- | --- |
| `Cannot find latest-mac.yml` / HTTP 404 | La app consulta una Release anterior a este workflow | Publicar una versión nueva con `release.yml` |
| Job de macOS permanece `queued` o es rechazado | Runner no disponible (`macos-13` retirado; `macos-14` fue rechazado) | Usar `macos-latest` para arm64 y `macos-15-intel` para x64 |
| `El tag vX no coincide con la versión de package.json` | Se etiquetó sin subir la versión | Borrar el tag, `npm version`, commit y volver a etiquetar (ver *Reintentar un tag*) |
| `La release vX ya existe` | Tag reutilizado | Si es un borrador, `gh release delete`; si está publicada, usar la versión siguiente |
| `Not Found` en el checkout de un repo hermano | El repo pasó a privado o el token no lo incluye | Token fine-grained con ese repo (ver *Token y secretos*) |
| `Bad credentials` | El secreto contiene otro texto (espacios, salto de línea) | Volver a guardarlo con `pbpaste \| tr -d '[:space:]' \| gh secret set …` |
| `refusing to allow … to create or update workflow` al hacer push | Falta el scope `workflow` | `gh auth refresh -h github.com -s workflow` |
| `Falta …` en el job `publish` | Un job de compilación no generó un archivo | Revisar el job correspondiente; no se publica nada incompleto |
| Errores de actualización demasiado técnicos | Se muestra literalmente el error IPC | Mostrar mensaje amigable en UI y conservar detalle en `electron-log` |
| Error `Unknown regular expression flags` | Regex mal escapada en TSX | Evitar expresiones mal escapadas; verificar `npm run next:build` |
| `git pull` informa ramas divergentes | Commits locales y remotos distintos | Revisar `git status`; decidir `git pull --rebase origin main` si corresponde |
| No aparece el modal en desarrollo | `app.isPackaged === false` | Probar un paquete instalado o el modo preview de UI |
| Se abre Electron pero falla el backend | Ejecutable faltante/incompatible o dependencia nativa | Verificar arquitectura, `extraResources`, permisos y logs |
| `npm run next:build` termina sin alertas de tipos | TypeScript/ESLint ignorados en el build | Ejecutar `npm run check` por separado |

Para ver la arquitectura actual y los errores del actualizador, consulta `electron/src/services/autoUpdater.ts`. Los mensajes técnicos completos se registran con `electron-log`; la interfaz debe mostrar descripciones comprensibles para usuarios finales.

## Seguridad y recomendaciones

- No incluyas `.env`, credenciales, tokens ni certificados en commits, artefactos o ejecutables distribuidos.
- Revisa especialmente la configuración `env` de `next.config.mjs` antes de publicar: una variable llamada `NEXTAUTH_SECRET` no debe terminar expuesta en un paquete cliente.
- No publiques instaladores Mac de prueba sin firma/notarización como distribución general.
- Prueba upgrades con **datos no productivos** y realiza copias de seguridad; Venty es un sistema de punto de venta.
- Evita reutilizar tags, sobrescribir Releases activas y desplegar una actualización que cierre la caja durante una operación.
- La compatibilidad del backend empaquetado debe validarse por arquitectura, particularmente si incluye dependencias nativas.
- Para reproducibilidad, fija el backend con la variable `BACKEND_REF` (tag o commit); por defecto se usa `main`.

---

**Mantenimiento:** actualiza este README cuando cambien los scripts de `package.json`, los runners, el backend nativo o el mecanismo de publicación. El contenido describe los archivos revisados y el `package.json` de versión `1.0.16` aportado para esta documentación; no certifica que todos los pipelines o instaladores estén validados en producción.
