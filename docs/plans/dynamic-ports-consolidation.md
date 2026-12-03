# Consolidación de `fix/dynamic-ports`: arranque, cierre, Google Desktop e impresión

> **Nota de vigencia (2026-12-02):** la sección de Google Desktop de este plan quedó reemplazada por el servicio independiente `auth-broker-service`. El login activo usa el callback HTTPS central; no configures ni empaquetes credenciales OAuth Desktop. Las decisiones sobre puertos, runtime LAN, cierre e impresión siguen como referencia histórica.

Rama: `fix/dynamic-ports` (`front-admin-storev2`, `front-back-server`; `pkg-hook` sin cambios en esta vuelta).
Complementa `docs/plans/dynamic-ports.md` (fase 1). Fecha: 2026-12-02. Sin commits.

## 1. Estado inicial

- Puertos dinámicos implementados (fase 1) y revisados en 3 vueltas estáticas.
- Hallazgos abiertos al empezar:
  1. Carrera de arranque: la recarga por backend listo podía abortar la primera carga y cerrar la app.
  2. Cierre durante el arranque del backend: `stop()` corta a 15 s y el arranque admite hasta 120 s.
  3. Google Desktop: `Error invoking remote method 'start-google-auth': Error: Google Desktop no está configurado`.
- Durante esta vuelta se confirmaron además:
  4. El flujo Desktop nunca podía terminar: `auth.ts` envía `{ handoff }` (pensado para `localGateway.ts`, que no está cableado) y `Login` esperaba `{ id_token }`.
  5. `POS_LAN_ENABLED` en un `.env` de desarrollo convertía dev/web en "escritorio sin backend".
  6. El cliente HTTP del servidor de impresión confiaba en el último puerto de `runtime.json` sin validar quién lo ocupa.

## 2. Hallazgos, causa raíz y solución

| # | Hallazgo | Causa raíz | Solución |
|---|---|---|---|
| 1 | La app se cierra si el backend está listo antes de que termine la primera carga | `webContents.reload()` durante `loadURL()` → `loadURL` rechaza con `ERR_ABORTED (-3)` → `createWindow` lanza → `app.quit()` | `electron/src/runtime/windowReloader.ts`: la recarga se difiere mientras `isLoading()` y se aplica una sola vez en `did-stop-loading` (también si la carga falló); nunca sobre ventanas destruidas ni durante el cierre. `loadPage()` en `main.ts` trata `ERR_ABORTED` como navegación reemplazada, no como fallo. |
| 2 | Backend huérfano o arranque posterior al cierre | El hijo que aún no emitió `POS_READY` no era cancelable; `stop()` solo esperaba | `startBackendProcess({ signal })`: al abortar cierra stdin, espera la salida y aplica SIGKILL a los 5 s; luego rechaza con `BackendStartAbortedError`. El orquestador tiene un `AbortController` de ciclo de vida que `stop()` aborta: cancela el arranque en curso y prohíbe nuevos `spawn` (también en reintentos). El backend además vigila su stdin desde el inicio (`watchParent`), así que si Electron muere sale solo. |
| 3 | "Google Desktop no está configurado" | `process.env.GOOGLE_DESKTOP_CLIENT_ID` dependía de `dotenv.config()` en el cwd; en el empaquetado el cwd no es el proyecto | `electron/src/config/googleDesktop.ts`: `process.env` (override) → valores inyectados por tsup `define` en el build. Error que nombra la variable que falta. |
| 4 | Login Desktop nunca completaba | Contrato roto `handoff` vs `id_token` | IPC `google-auth:redeem` (main): canjea el código de un solo uso por el ID token solo para el mismo `webContents` y origen. `Login` lo usa; mantiene compatibilidad con `id_token`. |
| 5 | Dev sin backend al exportar `POS_LAN_ENABLED` | "Escritorio" se infería de `lanEnabled` no nulo, y `lanEnabled` salía de una variable que el usuario pone en `.env` | Nueva marca `POS_RUNTIME_MANAGED=1`, exportada **solo** por el orquestador. `readRuntimeConfig` publica `lanEnabled` (booleano = escritorio) solo con esa marca; si no, `null` (web/dev con fallback). |
| 6 | Trabajos de impresión enviados a otro programa | `PosPrinter` (modo fuera de proceso) usaba `runtime.json`/`PRINT_MANAGER_PORT` sin validar | Antes de cada petición: el PID de `runtime.json` debe estar vivo y `/health` debe responder `service: 'pos-print-manager'`; si no, `PRINT_MANAGER_UNAVAILABLE` y no se envía nada. |

## 3. Decisiones

- **Recarga diferida en vez de actualización por IPC.** `window.__POS_RUNTIME__` se expone con `contextBridge` (copia de solo lectura) y la consumen el front y `pkg-hook` en cada petición. Cambiarlo a un valor vivo exigía cambiar el contrato en 3 repos. La recarga diferida es mínima y conserva el arranque rápido. Solo se recarga cuando cambia `backendUrl`: (a) primera vez que el backend queda listo (la UI aún no pudo operar con el backend), (b) reinicio en otro puerto (raro: se reintenta el mismo), (c) backend agotó reinicios (`''`). En (b) y (c) seguir con la URL vieja es peor: las peticiones irían a un puerto muerto o reutilizado por otro proceso. Riesgo aceptado: una venta en memoria no persistida se pierde en (b)/(c); ver riesgos.
- **Google Desktop por `define` de tsup.** Se inyectan solo dos identificadores (`__POS_BUILD_GOOGLE_DESKTOP_CLIENT_ID__`, `__POS_BUILD_GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER__`), no `process.env.X`, para que `process.env` siga siendo override. Nada de `.env` completos en el ejecutable. El "client secret" de un cliente Desktop no es confidencial (Google lo documenta así para apps instaladas); PKCE protege el canje.
- **`GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER` obligatorio.** El endpoint de token de Google lo exige para clientes Desktop; faltando, el fallo sería un `invalid_request` opaco. Ahora el error dice qué falta.
- **Sin cambios en la estrategia de puertos de WhatsApp.** Es un servicio externo con contrato `HTTP_PORT` (3001 por defecto) y `WHATSAPP_SERVICE_URL` en el backend; no lo lanza Electron. Un `EADDRINUSE` se rechaza limpio en `HttpServer.start()`. No se vuelve dinámico.
- **Árbol de procesos.** El backend es un solo proceso; los comandos que lanza (CUPS `lp`/`lpstat`, PowerShell en Windows) son efímeros y terminan solos. No se añade `taskkill /T`.

## 4. Archivos modificados

`front-admin-storev2`:
- `electron/src/runtime/windowReloader.ts` (nuevo) + `windowReloader.test.ts` (nuevo)
- `electron/src/main.ts` (recarga diferida, `loadPage`, cierre, IPC `google-auth:redeem`)
- `electron/src/services/startBackend.ts` (`signal`, `BackendStartAbortedError`)
- `electron/src/runtime/serviceOrchestrator.ts` (`AbortController`, sin spawn tras `stop()`, `POS_RUNTIME_MANAGED`)
- `electron/src/runtime/runtime.test.ts`, `electron/src/runtime/__fixtures__/fake-backend.cjs` (arranque lento, stdin ignorado)
- `electron/src/config/googleDesktop.ts` (nuevo) + `googleDesktop.test.ts` (nuevo)
- `electron/src/auth.ts` (config, categorías de error, timeout, canje ligado al `webContents`)
- `src/container/Login/index.tsx` (canje del `handoff`, mensaje del error)
- `src/server/runtime/runtimeConfig.ts` + test, `src/utils/network/backendUrl.ts`
- `tsup.config.ts` (`define`), `.env.example` (nuevo)

`front-back-server`:
- `src/modules/pos_print_manager/main/client.ts` (identidad antes de enviar)
- `src/modules/pos_print_manager/__tests__/port.test.ts`, `src/modules/auth/__tests__/google-verifier.test.ts`
- `.env.example` (nuevo), `.gitignore` (`!.env.example`)

## 5. Arquitectura

```mermaid
flowchart LR
  subgraph Main["Electron main"]
    O[ServiceOrchestrator] --> PA[portAllocator]
    O --> R[(ServiceRegistry<br/>services.json = pista)]
    O --> N[Next in-process]
    N --- H[Hub WS /api/ws/socket]
    O -->|spawn + stdin| B
    WR[windowReloader] --> W
    GA[auth.ts<br/>Google Desktop]
  end
  subgraph Backend["Backend (hijo)"]
    B[server.ts] --> PM[print-manager<br/>loopback, en proceso]
    PM --> D1[CUPS / Spooler]
    PM --> D2[TCP 9100 impresora LAN]
  end
  W[Ventana] -->|preload sendSync| Main
  W -->|HTTP/WS backendUrl| B
  GA -->|navegador del sistema| G[(Google)]
  GA -->|callback 127.0.0.1:puerto SO| GA
  L[Navegador LAN] -->|/api/runtime/config.js| N
  L --> B
```

### Arranque

```mermaid
sequenceDiagram
  participant M as Main
  participant O as Orquestador
  participant N as Next
  participant B as Backend
  participant W as Ventana
  M->>O: startFrontend()
  O->>N: listen(último → 30011 → SO)
  M->>W: createWindow + loadPage(frontendUrl)
  M-->>O: startBackend() (segundo plano)
  O->>B: spawn PORT=último|0
  W->>M: sendSync runtime:get-config → backendUrl ''
  B-->>O: POS_READY {port, printManagerPort}
  O->>M: onEndpointsChanged(backendUrl)
  alt la ventana sigue cargando
    M->>M: recarga pendiente
    W-->>M: did-stop-loading
  end
  M->>W: reload() (una vez)
  W->>M: sendSync → backendUrl nuevo
```

### Cierre

```mermaid
sequenceDiagram
  participant U as Usuario
  participant M as Main
  participant O as Orquestador
  participant B as Backend
  U->>M: Cmd+Q / cerrar
  M->>M: shuttingDown = true (sin recargas)
  M->>O: stop()
  O->>O: lifecycle.abort() (sin nuevos spawn)
  alt backend arrancando
    O->>B: stdin.end() → (5 s) SIGKILL
  else backend listo
    O->>B: stdin.end() → drena impresión (≤3 s) → (5 s) SIGKILL
  end
  O->>O: hub WS → Next.close() (todo ≤15 s)
  M->>M: app.quit()
```

### OAuth Desktop

```mermaid
sequenceDiagram
  participant W as Ventana (Login)
  participant M as Main (auth.ts)
  participant S as Callback 127.0.0.1:p
  participant G as Google
  participant B as Backend
  W->>M: invoke start-google-auth
  M->>M: config (env → build) o error "falta X"
  M->>S: listen(0) en loopback
  M->>G: navegador: auth?state&nonce&code_challenge(S256)&redirect_uri
  G->>S: GET /oauth/callback?code&state
  S->>S: valida Host, ruta, state único; 2.º callback → 400
  M->>G: POST /token (code, verifier, mismo redirect_uri)
  M->>M: verifyIdToken(aud = Desktop) + nonce
  M->>W: google-auth-success {handoff}
  W->>M: invoke google-auth:redeem(handoff) (un uso, mismo webContents)
  W->>B: POST /api/auth/google {idToken}
  B->>B: firma, iss, exp, aud ∈ GOOGLE_CLIENT_IDS
```

### Impresión

```mermaid
sequenceDiagram
  participant W as Ventana
  participant B as Backend
  participant PM as print-manager (mismo proceso)
  participant P as Impresora
  W->>B: GraphQL (venta / imprimir)
  B->>PM: activePrintManager().submit(req, idempotencyKey)
  PM->>PM: cola FIFO por dispositivo, cupos, idempotencia
  PM->>P: CUPS / Spooler / TCP host:9100
  P-->>PM: OK | error cierto | incierto
  PM-->>B: jobId / PrintError(uncertain)
```

## 6. Puertos

| Servicio | Puerto anterior | Estrategia actual | Proceso responsable | Consumidores | Configuración dev | Configuración producción | Comportamiento LAN | Recuperación |
|---|---|---|---|---|---|---|---|---|
| Frontend (Next) | 30011 (prod), 3000 (dev) | último usado → 30011 → SO, sobre el listener real + guardián `[::1]` | Electron main (in-process) | ventana, navegadores LAN | `next dev -p 3000` (`POS_DEV_URL` si cambia) | automático | `0.0.0.0` con `POS_LAN_ENABLED=1` | reutiliza el último puerto para conservar origen/storage |
| Hub WS (realtime) | 40000 (`ws-server.ts`, eliminado) | mismo listener que Next | Electron main | `useDevServerStatus`, `/api/google_auth/wss` | standalone `listen(0)` | mismo puerto que el frontend | igual que el frontend | se recrea con Next |
| Backend (GraphQL/REST/WS) | 4000 | `PORT` = último → `0` (solo si `EADDRINUSE`) | hijo del orquestador | Apollo HTTP/WS, sesión, cuentas, QR, push | aparte, `NEXT_PUBLIC_URL_BACK_SERVER` | `POS_BACKEND_URL` en runtime | `0.0.0.0` + CORS con origen LAN | 3 reinicios/5 min por motivo; recarga si cambia la URL |
| Servidor de impresión (HTTP) | 8000 | `PRINT_MANAGER_PORT` = último → `0`; `runtime.json` | dentro del backend | backend en proceso (sin HTTP); clientes externos vía `runtime.json` + `/health` | 8000 o `PRINT_MANAGER_PORT` | SO, solo loopback | nunca se expone | se reinicia con el backend; consumidores sin URL cacheada |
| Callback OAuth Desktop | 5173 (`auth.js` legado) | `listen(0)` en `127.0.0.1` por intento | Electron main | Google (redirect) | igual | igual | no aplica | se cierra al terminar/cancelar/expirar (90 s) |
| WhatsApp | 3001 | fijo por contrato (`HTTP_PORT`) | servicio aparte | backend (`WHATSAPP_SERVICE_URL`) | `HTTP_PORT` | igual | `HTTP_BIND_HOST` (127.0.0.1 por defecto) | `EADDRINUSE` = fallo de arranque explícito |
| Impresora LAN | 9100 | dato del dispositivo, no se asigna | — | print-manager (`TcpDriver`) | configuración de la impresora | igual | red del local | no cambia con los puertos de los servicios |

## 7. Variables de entorno

| Variable | Dónde | Uso |
|---|---|---|
| `GOOGLE_DESKTOP_CLIENT_ID` | front (main Electron) | client ID del cliente OAuth "Desktop app" |
| `GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER` | front (main Electron) | client secret del cliente Desktop (no confidencial) |
| `GOOGLE_CLIENT_IDS` | backend | audiencias aceptadas: `WEB_CLIENT_ID,DESKTOP_CLIENT_ID` |
| `POS_RUNTIME_MANAGED` | la pone el orquestador | marca el proceso como escritorio gestionado (no definir a mano) |
| `POS_LAN_ENABLED`, `POS_LAN_INTERFACE`, `POS_LAN_IPV4`, `POS_DEV_URL`, `POS_BACKEND_EXECUTABLE` | front | ver `dynamic-ports.md` §5 |
| `PRINT_MANAGER_PORT`, `PRINT_MANAGER_TOKEN`, `PRINT_MANAGER_CONFIG_DIR` | backend | existentes, sin cambios |

### Precedencia de la URL del backend

| Contexto | `lanEnabled` publicado | URL del backend |
|---|---|---|
| Electron empaquetado | booleano (`POS_RUNTIME_MANAGED=1`) | `POS_BACKEND_URL`; `''` si no hay backend (sin fallback) |
| Navegador LAN contra el escritorio | booleano | `POS_BACKEND_URL` con el host de la página |
| Electron dev (`npm run dev`) | `null` | `POS_BACKEND_URL` del main si existe, si no `NEXT_PUBLIC_URL_BACK_SERVER` |
| Navegador dev / web | `null` | `POS_BACKEND_URL` de Next si existe, si no `NEXT_PUBLIC_URL_BACK_SERVER` |

`POS_LAN_ENABLED` en un `.env` de dev ya no deja la app sin backend.

## 8. Procedimientos

### Desarrollo
1. `.env` del front: `NEXT_PUBLIC_URL_BACK_SERVER`, `GOOGLE_DESKTOP_CLIENT_ID`, `GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER`.
2. `.env` del backend: `GOOGLE_CLIENT_IDS=<web>,<desktop>`.
3. Backend: `npm run dev` en `front-back-server`. Front: `npm run dev` (Next 3000 + Electron).

### Compilar y empaquetar
1. Variables de Google en el entorno del build (shell o `.env` del proyecto; el shell gana).
2. `npm run build` (`next build` → `tsup` → `electron-builder`). tsup inyecta solo las dos variables de Google en `build/main.js`.
3. En runtime, `process.env` puede sobrescribirlas (soporte).

### Google Cloud OAuth
1. Google Cloud Console → APIs y servicios → Credenciales → Crear ID de cliente OAuth → tipo **App de escritorio**.
2. No hay que registrar URIs de redirección: los clientes Desktop aceptan loopback (`http://127.0.0.1:<cualquier puerto>`), que es lo que usa la app.
3. Pantalla de consentimiento: scopes `openid`, `email`, `profile`; en modo "Testing" añade las cuentas de prueba.
4. Copia el client ID y el secret a `GOOGLE_DESKTOP_CLIENT_ID` / `GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER` (front) y añade el client ID a `GOOGLE_CLIENT_IDS` (backend), junto al cliente Web.
5. El cliente Web y sus orígenes autorizados no cambian; el flujo Desktop no depende de orígenes Web ni de puertos LAN.

### Impresoras
- Se configuran una sola vez desde la app (GraphQL → print-manager en proceso, persistido en `config.json` del print-manager). Las impresoras del sistema (USB/CUPS/Spooler) se descubren por nombre; las impresoras LAN guardan `host` y su puerto físico (9100 por defecto).
- El puerto del servidor de impresión es interno y temporal: **no** hay que reconfigurar impresoras cuando cambia.
- `PRINT_MANAGER_TOKEN` solo hace falta para el modo navegador opcional del print-manager (no se usa en el escritorio).

### Servicio de impresión por contexto

| Contexto | Arranque | Puerto |
|---|---|---|
| Dev con navegador | lo inicia el backend (`npm run dev`) | 8000 o `PRINT_MANAGER_PORT`; si 8000 es de otro programa, uno del SO |
| Dev con Electron | igual (Electron dev no lanza servicios) | igual |
| Electron empaquetado | lo inicia el backend hijo | SO / último, solo loopback |
| LAN desactivada / activada | igual | siempre loopback; nunca expuesto a la LAN |
| Equipo invitado/empleado | no imprime directo: pide al backend del anfitrión vía GraphQL | — |

## 9. Impresión: auditoría y recuperación

- El backend imprime **en proceso** (`activePrintManager()`): no depende de ningún puerto. El puerto HTTP solo sirve a clientes externos y a `/health`.
- Cola FIFO por dispositivo físico, cupos global y por impresora (429), idempotencia por `Idempotency-Key` (5 min). Un fallo **cierto** libera la clave para reintentar; un resultado **incierto** (timeout tras enviar) se recuerda y **no** se reimprime automáticamente.
- Cierre: `stopPrintManager()` drena trabajos en curso (máx. 3 s), dentro del margen de `stop()` del backend (5 s antes de SIGKILL).
- Impresora apagada / sin papel / desconectada: el driver devuelve error (cierto o incierto según si se envió). El trabajo no queda en bucle.
- Seguridad: HTTP solo en `127.0.0.1`/`::1`, `Host` validado (anti DNS rebinding), operaciones privilegiadas solo desde procesos locales sin `Origin` o con token; abrir cajón desde navegador exige token.
- Fuera de alcance (pendiente estructural): la cola de impresión es en memoria; un cierre forzado (SIGKILL) pierde los trabajos en cola no iniciados. No hay persistencia de cola entre reinicios.

## 10. Comandos ejecutados y resultados reales

| Comando | Resultado |
|---|---|
| `npx jest --config jest.electron.config.ts --runInBand` (front) | 51/51 ✅ (incluye 6 de recarga, 4 de config Google, 4 de cierre/cancelación) |
| `npx jest --runInBand src/server/runtime src/utils/network src/container/Login src/app/api/runtime` (front) | 13/13 ✅ |
| `npx tsc --noEmit -p tsconfig.json` (front), filtrado a archivos tocados | 0 errores en archivos tocados (hay errores preexistentes ajenos) |
| `npx eslint` archivos tocados (front) | solo `no-console` preexistentes en `main.ts` |
| `npx tsup` (front) | ✅ build `main` + `preload` |
| `npx jest src/modules/auth/__tests__/google-verifier.test.ts` (back) | 7/7 ✅ (Web y Desktop aceptadas, desconocida rechazada, parseo con espacios/vacíos) |
| `npx jest src/modules/pos_print_manager` (back) | 142/142 ✅ (incluye `runtime.json` obsoleto → no se envía nada a otro programa) |
| `npx jest src/shared/infrastructure/runtime` (back) | 15/15 ✅ |
| `npx tsc --noEmit` (back), filtrado | 0 errores en archivos tocados |

Observación: `runtime.test.ts` deja un handle abierto al terminar ("Jest did not exit"). Pasa igual excluyendo los tests nuevos, así que es preexistente.

### Matriz de escenarios

| Escenario | Resultado | Evidencia |
|---|---|---|
| Backend listo antes de terminar la primera navegación | ✅ automatizado | `windowReloader.test.ts` (recarga diferida, una vez) + `loadPage` tolera `ERR_ABORTED` |
| Backend lento | ✅ automatizado | URL `''` hasta `POS_READY`, sin fallback (`backendUrl.test.ts`, orquestador) |
| Cierre durante el arranque | ✅ automatizado | proceso real lento: muerto tras `stop()`; uno que ignora stdin: SIGKILL; sin `spawn` posterior |
| Puerto anterior ocupado | ✅ automatizado (fase 1) | `runtime.test.ts` |
| Backend reiniciado con otro puerto | ✅ automatizado (orquestador) / manual (UI) | recarga de la ventana → Apollo HTTP y `graphql-ws` (url por conexión) |
| Configuración runtime inválida | ✅ automatizado | URL no http(s) → `null`; `POS_LAN_ENABLED` sin marca → `null` |
| OAuth sin client ID / sin token parameter | ✅ automatizado | mensajes "falta GOOGLE_DESKTOP_CLIENT_ID" / "...TOKEN_PARAMETER" |
| ID token Web / Desktop / desconocido | ✅ automatizado | `google-verifier.test.ts` |
| Servidor de impresión cambia de puerto | ✅ automatizado | en proceso sin URL; fuera de proceso relee `runtime.json` y valida `/health` |
| Confirmación perdida | ✅ automatizado (fase previa) | `CLIENT_TIMEOUT` incierto, sin reimpresión automática |
| Impresión simultánea | ✅ automatizado (fase previa) | `stress.test.ts`, `manager.test.ts` |
| Segunda instancia | ✅ manual (fase 1, empaquetado macOS) | `dynamic-ports.md` §8 |

## 11. Validación manual pendiente

- [ ] OAuth Desktop real de punta a punta (requiere cuenta de Google interactiva). La comprobación previa del client ID/secret contra Google no se ejecutó (sin permiso en este entorno).
- [ ] Recarga diferida en Electron real con backend muy rápido (la lógica está cubierta con un `WebContents` simulado).
- [ ] Empaquetado y arranque en Windows (`.exe` del backend, SIGKILL/stdin, firewall).
- [ ] Impresión física: USB, LAN 9100, sin papel, apagada, cierre durante una impresión.
- [ ] Segundo dispositivo LAN y cambio real de IP.
- [ ] Login de empleado invitado con Google Desktop.

## 12. Riesgos restantes

| Severidad | Riesgo |
|---|---|
| Importante | Una recarga por cambio de URL del backend (reinicio en otro puerto o backend caído) pierde estado en memoria no persistido (p. ej. una venta a medio cargar). Es poco frecuente (se reintenta el mismo puerto) y evita usar un puerto reutilizado por otro proceso. |
| Importante | La cola de impresión vive en memoria: un SIGKILL pierde trabajos en cola no iniciados. |
| Opcional | `electron/src/auth.js`, `startOAuthCallbackServer.ts` y `secrets.ts` (flujo legado con puerto fijo 5173) siguen en el repo, sin uso en el bundle. Conviene eliminarlos y rotar cualquier secreto que contengan. |
| Opcional | `dotenv.config()` del main sigue leyendo `.env` del cwd (útil en dev). En el empaquetado no es necesario para Google. |

## 13. Checklist de aceptación

- [x] Sin cierre de la app por recarga durante la primera carga (lógica probada; validación en Electron real pendiente).
- [x] Cierre durante el arranque sin procesos huérfanos ni arranques posteriores.
- [x] Google Desktop: error identificable por variable, config sin depender del cwd, canje de un solo uso ligado a la ventana.
- [x] Backend acepta audiencias Web y Desktop configuradas y rechaza otras.
- [x] `POS_LAN_ENABLED` en dev no rompe el backend de desarrollo.
- [x] Impresión: puertos de servicio separados de los físicos; consumidores sin URL cacheada; identidad validada.
- [ ] OAuth real, impresión física y Windows (manual).

## 14. Empaquetado macOS (añadido)

Hallazgos al empaquetar el backend para Mac (confirmados ejecutando el binario):

| Problema | Causa | Solución |
|---|---|---|
| `Cannot find module '@modules/...'` | `tsc` deja los alias de `tsconfig` en los `require` y el binario no tiene `tsconfig-paths` | `build` = `tsc && node scripts/resolve-build-imports.cjs` |
| `[graphql] No valid runtime root found` | `typeDefs.ts` buscaba `src/build/dist` en el cwd (Electron lanza el backend desde `/`) y los `.gql` no estaban en el snapshot | raíces relativas al módulo primero; `pkg.assets` incluye `src/**/*.gql` |
| Sin binario Mac | `pkg.targets` solo Windows; `extraResources` solo `.exe` | scripts `build:pkg:mac-arm64`/`-x64` (con `codesign` ad-hoc); `extraResources` por plataforma (`build.win`, `build.mac` con `${arch}`); script `backend:copy` |

Verificado en Apple Silicon: binario `READY` en ~2,7 s desde cwd `/`; app empaquetada (`electron-builder --dir --mac`): frontend 30011, backend y print-manager en puertos del SO, `config.js` con `backendUrl` y `lanEnabled: false`, GraphQL 200, cierre con `shutdown_completed` y backend terminado. Pendiente: Mac Intel (x64), firma Developer ID y notarización, y quitar `.env` de `pkg.assets` para binarios distribuibles.
