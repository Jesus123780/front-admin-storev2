# Infraestructura de servicios locales y puertos dinámicos (fase 1)

Rama: `fix/dynamic-ports` en `front-admin-storev2`, `front-back-server` y `pkg-hook`.
Alcance: solo local. Sin OAuth, sin servicios públicos, sin túneles.

## 1. Diagnóstico de causa raíz (confirmado)

`Error: listen EADDRINUSE :::40000` en `.next/server/app/api/ws/route.js`:

| # | Hallazgo | Evidencia |
|---|---|---|
| 1 | La ruta `/api/ws` **creaba el servidor WS**. El singleton se guardaba *después* de `await getPort()`, así que N requests concurrentes obtenían el mismo puerto "libre" y el segundo `new WebSocketServer({ port })` lanzaba EADDRINUSE sin handler → `uncaughtException`. | `src/app/api/ws/lib/ws-server.ts` (eliminado). `useDevServerStatus` reintenta cada 2 s, lo que dispara llamadas concurrentes. |
| 2 | `api/google_auth/wss` hacía `getPort()` y devolvía una URL **sin servidor escuchando**; `send-ws` creaba un servidor nuevo por POST y lo cerraba. | `src/app/api/google_auth/wss/lib/ws-server.ts` (eliminado). |
| 3 | `get-port-please` comprueba un host distinto de `::` (donde escucha `listen(port)`), y el patrón "buscar, liberar, ocupar" es una carrera. | Patrón usado en `startNextServer.ts`, `ws-server.ts` y `/api/port`. |
| 4 | `~/app_data/port.txt` persistía un puerto sin verificar si seguía vivo. | Ambos `ws-server.ts`. |
| 5 | El backend se lanzaba sin puerto ni señal de disponibilidad (`stdio: 'ignore'`), en el puerto fijo `4000`, escuchando en todas las interfaces y sin manejar errores de `listen`. | `electron/src/services/startBackend.ts` (anterior), `front-back-server/src/server.ts`. |
| 6 | El front consumía el backend con `NEXT_PUBLIC_URL_BACK_SERVER`, que se **inyecta en build** y no puede seguir un puerto de runtime. | `apollo/*`, `src/utils/session/*`, `pkg-hook/useLogout`. |
| 7 | Al cerrar Electron, el backend podía quedar huérfano (sin cierre ni vigilancia del padre). | `main.ts` (anterior) sin `before-quit`. |

Hipótesis descartada: procesos zombi de Next. El error se reproduce dentro de un solo proceso (hallazgo 1).

## 2. Inventario

| Servicio | Repo / archivo | Proceso dueño | Puerto | Escucha | Consumidores | Exposición |
|---|---|---|---|---|---|---|
| `frontend` (Next prod) | front `electron/src/services/startNextServer.ts` | Electron main (in-process) | último usado → 30011 → SO | `127.0.0.1` (`0.0.0.0` con LAN) | ventana Electron, navegadores LAN | local / LAN opt-in |
| `realtime` (WS) | front `src/server/realtime/realtimeHub.ts` | Electron: adjunto al listener de Next. Dev: standalone | mismo que `frontend` (dev: SO) | igual que `frontend` | `useDevServerStatus`, `api/google_auth/wss` | igual que `frontend` |
| `backend` (GraphQL/REST/WS de subscripciones) | back `src/server.ts` | proceso hijo de Electron | último usado → SO (`PORT=0`) | `127.0.0.1` (`0.0.0.0` con LAN) | Apollo, sesión, logout, QR | local / LAN opt-in |
| `print-manager` | back `src/modules/pos_print_manager` | dentro del backend | SO (`PRINT_MANAGER_PORT=0`) | `127.0.0.1`/`::1` | el backend in-process; clientes externos vía `runtime.json` | solo loopback |
| `whatsapp-notifications` | `ms-whatsapp-notifications` (`HTTP_PORT`, 3001) | servicio aparte, no lo lanza Electron | env | — | backend (`WHATSAPP_SERVICE_URL`) | fuera de alcance de esta fase |
| Next dev | `npm run dev` (`next dev -p 3000`) | desarrollador | 3000 | — | Electron dev (`POS_DEV_URL`) | dev |

Otros: `/api/port` + `pkg-hook/usePortFetcher` devuelven un puerto "libre" no reservado; quedan marcados `@deprecated` (sin consumidores en el front). `localGateway.ts` staged (otra tarea) no se toca.

## 3. Decisiones

1. **Asignar el puerto sobre el listener real** (`electron/src/runtime/portAllocator.ts`): primero el preferido, si falla (`EADDRINUSE`/`EACCES`) `listen(0)`, con intentos acotados. Nunca se buscan puertos libres por separado ni se matan procesos ajenos.
2. **Orquestador en Electron** (`electron/src/runtime/serviceOrchestrator.ts`). Orden: frontend → hub realtime (mismo listener) → backend (necesita el origen del frontend para CORS e invitaciones) → publicar endpoints. `main.ts` usa `startFrontend()` (Next + hub) → abre la ventana → `startBackend()` en segundo plano, que notifica `onEndpointsChanged` (recarga de la ventana cuando el backend pasa a listo); `start()` = ambos, sin notificar. Reinicios acotados (3 en 5 min **por motivo**: `crash` y `network_changed` no comparten cupo) y cierre ordenado. Solo un fallo con `error.code = 'EADDRINUSE'` (diagnóstico del stderr del backend) se reintenta con `PORT=0`; cualquier otro fallo no se reintenta. Al fallar el arranque o agotar el cupo de crash: log `backend_unavailable` y `onEndpointsChanged` con `backendUrl: ''` (en escritorio la página no usa el URL de build: `backendBaseUrl()`/`runtimeBackendBase()` devuelven `''` y no se hacen peticiones al backend). `stop()` cierra backend → hub WS (los sockets WS mantienen `server.close()` pendiente) → listener de Next, acotado por `shutdownTimeoutMs` (15 s, log `shutdown_timeout`).
3. **Readiness por señal, no por espera**: el backend imprime `POS_READY {json}` solo después de que `listen` tuvo éxito (`front-back-server/src/shared/infrastructure/runtime/orchestration.ts`).
4. **Registro** (`electron/src/runtime/serviceRegistry.ts`): la memoria es la fuente de verdad. El snapshot en `userData/runtime/services.json` (escritura atómica, `0600`) es solo una *pista* para reusar puertos en el siguiente arranque. Un puerto registrado nunca implica disponibilidad.
5. **Mismo puerto entre arranques**: el origen de la página (`http://localhost:<puerto>`) determina `localStorage`/IndexedDB/cookies. Por eso se reutiliza el último puerto y se conserva 30011 (el histórico) como preferido, para no perder datos locales de instalaciones existentes.
6. **Endpoints en runtime para el navegador**: `/api/runtime/config.js` (route handler dinámico) publica `window.__POS_RUNTIME__ = { backendUrl, lanEnabled }` antes de hidratar (`lanEnabled`: `POS_LAN_ENABLED` exportado por el orquestador; `null` fuera del desktop; `lanEnabled` booleano = escritorio ⇒ sin fallback a `NEXT_PUBLIC_URL_BACK_SERVER`/push `localhost:4000`). En Electron el preload la expone de forma síncrona (`ipcRenderer.sendSync('runtime:get-config')` → `contextBridge`) antes de cualquier script de página; `config.js` no la sobrescribe si ya existe. Consumidores leen la URL por petición (Apollo HTTP por operación, `graphql-ws` con `url` función). `Cross-Origin-Resource-Policy: same-origin`. `useLocalBackendIp` (pkg-hook) devuelve `urlBackend: null` + `lanDisabled: true` con LAN desactivada y el QR muestra "Acceso desde otros dispositivos desactivado". Un solo resolvedor (`src/utils/network/backendUrl.ts`) con fallback a `NEXT_PUBLIC_URL_BACK_SERVER` (web/Vercel/dev). Funciona igual en Electron y en navegadores LAN.
7. **WebSocket**: un hub por proceso, guardado en `globalThis[Symbol.for('pos.realtimeHub')]` junto con su **promesa de arranque** (las llamadas concurrentes la reutilizan, y se limpia si falla). En Electron se adjunta al listener de Next (sin puerto extra). En dev arranca standalone con `listen(0)`. Ya no hay `port.txt`.
8. **Gateway**: no hace falta en esta fase. Con 6 y 7, la página solo necesita saber la URL del backend, y esta se publica en runtime. El gateway de origen único (TLS LAN) queda para la tarea que ya lo tiene staged; este diseño no lo bloquea.
9. **Huérfanos**: el backend vigila su stdin (pipe con Electron). Si Electron muere, incluso con SIGKILL, el backend se apaga solo. `stop()` cierra stdin (cierre ordenado en todos los SO) y usa SIGKILL como respaldo acotado.
10. **Una instancia por equipo**: `app.requestSingleInstanceLock()`. Una segunda instancia enfoca la ventana existente en vez de competir por la BD, las impresoras y los puertos.
11. **`localhost` vs `127.0.0.1`**: los servicios escuchan en `127.0.0.1`, pero las URLs del navegador usan `localhost`. Así front y back siguen siendo *same-site* y las cookies `SameSite=Lax` del refresh siguen funcionando. `127.0.0.1:<p>` sería otro site. Como `localhost` puede resolver a `::1`, el frontend con host `127.0.0.1` o `0.0.0.0` (LAN) ocupa también `[::1]:<p>` con un reenviador TCP a `127.0.0.1:<p>` (`listenExclusive`/`guardIpv6Loopback` en `portAllocator.ts`); si `[::1]:<p>` está ocupado por otro proceso se libera el puerto y se asigna otro; sin IPv6 se sigue solo en IPv4 (log `ipv6_loopback_unavailable`).
12. **Endpoints locales cross-site**: el upgrade del hub rechaza (403) un `Origin` presente distinto del `Host` (en modo standalone solo se compara el hostname); `POST /api/google_auth/wss/send-ws` exige same-origin (`Origin` = `Host`, `Sec-Fetch-Site` same-origin si viene) y `Content-Type: application/json`.

## 4. Arquitectura

```mermaid
flowchart LR
  subgraph Electron main
    O[ServiceOrchestrator] --> PA[portAllocator]
    O --> R[(ServiceRegistry<br/>memoria + services.json)]
    O --> N[Next server<br/>startNextServer]
    N --- H[Realtime hub<br/>/api/ws/socket]
    O -->|spawn + stdin watchdog| B
    O --> ND[networkDiscovery]
  end
  subgraph Backend child
    B[server.ts<br/>PORT=0] --> PM[print-manager<br/>PRINT_MANAGER_PORT=0]
  end
  W[Ventana Electron] -->|http://localhost:pF| N
  W -->|GET /api/runtime/config.js| N
  W -->|backendUrl en runtime| B
  L[Navegador LAN<br/>opt-in] -->|http://IP:pF| N
  L -->|http://IP:pB| B
```

```mermaid
sequenceDiagram
  participant M as Electron main
  participant N as Next (in-process)
  participant B as Backend (hijo)
  participant W as Ventana
  M->>M: requestSingleInstanceLock
  M->>N: listen(preferido → 30011 → 0)
  M->>N: attachRealtimeHub(server)
  M->>B: spawn PORT=último|0, POS_ALLOWED_ORIGINS, POS_PUBLIC_ORIGIN
  B-->>M: POS_READY {port, printManagerPort}
  M->>M: process.env.POS_BACKEND_URL, registry.upsert
  M->>W: loadURL(http://localhost:pF)
  W->>N: /api/runtime/config.js → window.__POS_RUNTIME__
  W->>B: GraphQL / auth (backendBaseUrl())
  Note over B,M: crash → restart acotado con el mismo puerto; si cambia, reload de ventanas
  M->>B: before-quit → stdin.end() → (5 s) SIGKILL
```

## 5. Contrato de variables

| Variable | Quién la define | Efecto |
|---|---|---|
| `PORT` | orquestador | puerto del backend; `0` = lo asigna el SO |
| `PRINT_MANAGER_PORT` | orquestador | `0` = lo asigna el SO |
| `POS_ORCHESTRATED=1` | orquestador | el backend imprime `POS_READY`, vigila stdin y no abre el navegador |
| `POS_BIND_HOST` | orquestador | dirección de escucha del backend (`127.0.0.1` por defecto) |
| `POS_ALLOWED_ORIGINS` | orquestador | orígenes CORS extra (el del front dinámico) |
| `POS_PUBLIC_ORIGIN` | orquestador | base de los links de invitación |
| `POS_INSTANCE_ID` | orquestador | id opaco devuelto en `/api/runtime/health` |
| `POS_BACKEND_URL` | orquestador → proceso Next | publicado en `/api/runtime/config.js` |
| `POS_LAN_ENABLED=1` | usuario (`.env`) | front y back escuchan en `0.0.0.0`, se publica el origen LAN y se vigila el cambio de IP |
| `POS_LAN_INTERFACE` / `POS_LAN_IPV4` | usuario | fija la interfaz o la IP anunciada |
| `POS_BACKEND_EXECUTABLE` | soporte / pruebas | ruta alternativa del ejecutable del backend |
| `POS_DEV_URL` | desarrollador | URL que carga Electron en dev (por defecto `http://localhost:3000`) |
| `POS_REALTIME_HOST` | opcional | host del hub standalone (dev) |

Sin estas variables, el backend se comporta como antes (`npm start`, puerto de la config, todas las interfaces).

## 6. Acceso LAN

- Por defecto todo escucha en loopback. Con `POS_LAN_ENABLED=1` se exponen **solo** el frontend y el backend (el print manager sigue en loopback).
- Direcciones: escucha (`0.0.0.0`) ≠ interna (`localhost:<p>`) ≠ Electron (`http://localhost:<pF>`) ≠ LAN (`http://<IPv4 LAN>:<pF>`). El navegador LAN reemplaza `localhost` por el host de la página (`resolveBackendUrl`).
- Cambio de IP (Wi‑Fi, DHCP, cable): `watchLanAddress` lo detecta cada 15 s y reinicia el backend con los nuevos orígenes, intentando el mismo puerto.
- Se ignoran VPN, túneles, link-local e IPv6 (los scopes hacen poco fiables las URLs compartidas).
- Riesgo aceptado y documentado: el tráfico LAN va por HTTP. El transporte seguro (TLS) corresponde al gateway LAN de la otra tarea. No se habilita LAN en redes no confiables. El firewall de Windows/macOS pedirá permiso la primera vez que se escuche en `0.0.0.0`.
- El modo LAN en producción no existía antes de esta fase (Next escuchaba solo en `localhost`). En dev sigue igual (`ADMIN_APP_PORT`).

## 7. Desarrollo y producción

- **Producción (Electron empaquetado)**: no requiere configuración. Los logs son líneas JSON con `scope`, `event`, `instance` y `pid` (`port_assigned`, `port_in_use`, `service_ready`, `service_unavailable`, `restart`, `restart_limit_reached`, `lan_address_changed`, `shutdown_*`). Las claves con `token|password|secret|cookie|authorization|code|key` se descartan.
- **Dev**: `npm run dev` sigue usando Next en el puerto 3000 y el backend se arranca aparte, como antes. Si 3000 está ocupado, usa `next dev -p <otro>` y `POS_DEV_URL=http://localhost:<otro>`, y en el backend `ADMIN_APP_PORT=<otro>`. El hub WS de dev usa un puerto del SO.
- **Web/Vercel**: sin cambios (no se publica `POS_BACKEND_URL` y aplica `NEXT_PUBLIC_URL_BACK_SERVER`).
- `pkg-hook` se consume por `dist`: tras cambiar `useLogout`/`useLocalBackendIp` hay que ejecutar `npm run build` en `pkg-hook`.

## 8. Pruebas

### Automatizadas y ejecutadas (2026-12-02)

| Suite | Resultado | Cubre |
|---|---|---|
| `npx jest --config jest.electron.config.ts` (front) | 23/23 ✅ | allocator con puerto ocupado / límite de intentos / errores no reintentables; registry atómico, snapshot obsoleto, instancia viva, JSON corrupto; READY válido/inválido; backend real (fixture) con arranque, cierre ordenado y muerte antes de READY; orquestador con arranque completo, CORS, cierre, reinicio completo con reutilización de puertos y puerto ocupado, crash → reinicio acotado; cambio de IP; Next con puerto preferido ocupado y fallo de `prepare` |
| `npx jest src/server` (front) | 7/7 ✅ | 20 llamadas concurrentes → 1 hub; 40000 ocupado; broadcast; rechazo de otras rutas de upgrade; reemplazo del hub tras cierre (reconexión); modo adjunto; runtime config sin inyección |
| `npx jest src/utils/session src/container/Login src/server` (front) | 18/18 ✅ | login y enlaces de cuenta con el nuevo resolvedor |
| `npx jest src/shared/infrastructure/runtime` (back) | 10/10 ✅ | `PORT=0`, bind host, CORS dinámico, READY, invitaciones con origen dinámico, watchdog |
| `npx tsup` (front) | ✅ | bundle `build/main.js` + `preload.js` |

### Smoke con servicios reales (ejecutado)

- Backend real (`ts-node`, SQLite temporal) con `PORT=0` y el 4000 ocupado: READY en ~9 s, print manager en un puerto del SO, `/api/runtime/health` con `instance`, CORS acepta el origen dinámico y rechaza uno ajeno, GraphQL 200, **no accesible por la IP LAN** (loopback), sale con código 0 en 45 ms al cerrar stdin.
- `next dev` real: 15 requests concurrentes a `/api/ws` → un solo hub y puerto, 0 EADDRINUSE. `/api/google_auth/wss` devuelve el mismo hub. Un cliente `ws` recibe `{"active":true}`. `/api/runtime/config.js` publica `POS_BACKEND_URL`.

### App empaquetado (macOS arm64, `next build` + `tsup` + `electron-builder --dir`, ejecutado)

El backend se lanzó con `POS_BACKEND_EXECUTABLE` (wrapper que lo ejecuta desde el código fuente con SQLite temporal), porque `extraResources` solo empaqueta el `.exe` de Windows. Se usó `--user-data-dir` temporal.

| Escenario | Resultado |
|---|---|
| 30011 ocupado | ✅ frontend en un puerto del SO; `GET /` 200 |
| `/api/runtime/config.js`, `/api/ws` (`sameOrigin: true`), cliente WS | ✅ |
| CORS del origen dinámico y GraphQL 200 | ✅ |
| LAN desactivada: front y back por la IP LAN | ✅ rechazados |
| Segunda instancia | ✅ sale sin arrancar servicios |
| Cierre normal | ✅ `shutdown_completed`, backend terminado |
| Reinicio completo | ✅ mismos puertos (origen y storage estables) |
| `kill -9` de Electron | ✅ el backend sale por el watchdog (sin huérfanos) |
| `POS_LAN_ENABLED=1` por la IP real (`en0`) | ✅ front 200, config, WS y GraphQL por LAN; CORS acepta el origen LAN y rechaza uno ajeno; print manager **no** accesible por LAN |
| Print manager en puerto dinámico | ✅ `/health` 200 y `/printers` lista la impresora real (sin impresión física) |
| Backend ausente (caso mac sin binario) | ✅ la ventana abre igual, `backend: unavailable` (test automatizado) |

### Regresiones funcionales (flows E2E, ejecutado)

`playwright.flows.config.ts`, 14 flows. Login, invitación (aceptar y reusar el link) y selector de comercio: ✅. También pasan con `NEXT_PUBLIC_URL_BACK_SERVER` apuntando a un puerto muerto y la URL real solo en `POS_BACKEND_URL`, lo que demuestra que se usa la URL de runtime.

Fallan 9 (04–12). **Fallan igual en la base sin estos cambios** (worktrees con todo el WIP de la rama excepto los archivos de esta fase): `updateProductFoods` → "No tienes permiso" (setup de 07–12), "Invitación ya utilizada" en 04, locators de la UI de empleados en 05/06 y rate limit 429 en cascada. Son previos y ajenos a esta fase.

### No verificables en este entorno

- [ ] Windows: el `.exe` (`pkg`, node16) se apaga al cerrarse el pipe de stdin cuando Electron muere, y el aviso del firewall de Windows con `POS_LAN_ENABLED=1`.
- [ ] Un segundo dispositivo físico en la LAN y un cambio real de Wi‑Fi (la detección de cambio de IP está cubierta por tests).
- [ ] Impresión física de un ticket desde una venta.

## 9. Checklist de aceptación

- [x] Los servicios obtienen puertos automáticamente sobre el listener real.
- [x] Los consumidores descubren los endpoints efectivos (`/api/runtime/config.js`, `/api/ws`, IPC `runtime:get-endpoints`).
- [x] Conflictos de puerto gestionados (preferido → SO, intentos acotados, sin matar procesos ajenos).
- [x] WebSocket sin doble inicialización (concurrencia probada en Next real).
- [x] Electron inicia en orden y cierra sus servicios; sin huérfanos (watchdog).
- [x] Acceso LAN en producción verificado por la IP LAN real del equipo (falta un segundo dispositivo físico).
- [x] Autenticación existente sin cambios de contrato (mismas rutas `/api/auth/*`, cookies same-site).
- [x] Sin regresiones atribuibles: los flows que fallan fallan igual sin estos cambios.
- [x] Documentación y handoff.

## 10. Handoff para el Auth Broker (fase 2)

- **Origen local**: `endpoints.frontendUrl` / `lanUrl` (IPC `runtime:get-endpoints`, `POS_PUBLIC_ORIGIN` en el backend). Es dinámico, así que el broker no debe registrar estos orígenes en Google: redirige a una URL fija del broker y devuelve un **código de un solo uso** al origen local, validado con `state` firmado.
- **Retorno al escritorio**: el main process puede levantar un callback efímero con `listenWithFallback(server, { host: '127.0.0.1' })` (cliente OAuth tipo *Desktop app*, loopback con cualquier puerto) sin tocar el registry.
- **Canje**: el backend local ya expone `/api/auth/*` same-site con la página. El canje código → sesión debe ser un endpoint nuevo allí, protegido por `operation-policies` y con rate limit, que emita la sesión local existente (no tokens de Google al renderer).
- **Restricciones vigentes**: `start-google-auth` y `auth.ts` staged no se modificaron. `localGateway.ts` (staged) puede sustituir el acceso LAN directo al backend por un origen único con TLS sin cambiar el contrato `window.__POS_RUNTIME__`.
