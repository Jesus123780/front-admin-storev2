# Riesgos de rendimiento más allá del CSS

## Hallazgos y orden de intervención

| Prioridad | Riesgo | Evidencia y acción |
| --- | --- | --- |
| 1 | **Trabajo criptográfico síncrono antes de que aparezca la aplicación.** | El módulo de sesión de la librería ejecuta PBKDF2 con 100.000 iteraciones al importarse. La compilación incluye la llamada en el chunk que carga el layout raíz. En el perfil de CPU, las pilas de esa derivación acumularon 1,64 s en inicio y 1,70 s en login con CPU 4× más lenta. Sacar esa evaluación del arranque y limitarla a la operación que la requiere. Revisar primero el formato y los consumidores de sesión para preservar compatibilidad, aislamiento y garantías criptográficas. |
| 2 | **Dependencias pesadas compartidas por rutas que no las usan.** | Chromium cargó de 2,54 a 2,62 MB de JS minificado en las cinco rutas públicas. El HTML de esas rutas incluye un chunk de XLSX de 410 kB minificados y un chunk de primitivas Node para navegador de 326 kB. Ambos suman unos 239 kB en gzip nivel 9. En `npm-pkg-hook`, importar hojas de cálculo y plantillas desde la entrada general arrastra dependencias de importación de productos y campañas de WhatsApp. Separar esos puntos de entrada e importar herramientas de archivos al iniciar su uso. |
| 3 | **El HTML inicial contiene el indicador de arranque antes del contenido de la ruta.** | El HTML de inicio, login y registro carece de encabezado `h1`. El layout monta las rutas después de un efecto, con Apollo, autenticación y estado global. También contiene una espera de 300 ms y un script síncrono de configuración que precede a la hidratación. Servir la estructura pública desde el servidor, hidratar las interacciones necesarias y mantener la autorización como condición para mostrar datos privados. La configuración previa al cliente permite puertos dinámicos en Electron y LAN. |
| 4 | **La apertura de pantallas privadas mezcla permisos críticos con consultas auxiliares.** | Hubo 17–27 POST GraphQL completados, con 14 nombres de operación presentes en las cinco rutas. Incluyen usuario, comercio y permisos, pero también notificaciones, recompensas, estados de pedidos y totales. Se observaron 6–7 creaciones de WebSocket por visita, incluidos reintentos posibles. Separar el bootstrap necesario para operar de las consultas de paneles cerrados, conservar las alertas que deben ser inmediatas y medir por rol. |
| 5 | **Una venta o un evento puede refrescar más vistas de las que cambian.** | El cierre de una venta desaloja campos de catálogo, solicita `refetchQueries({ include: 'active' })` y vuelve a consultar el total de ventas. Otros caminos financieros e inventario también invalidan conjuntos de consultas. Conciliación pide el informe completo cada 10 s mientras está visible y al recuperar el foco. Medir el tráfico por venta y por terminal, limitar las invalidaciones a datos afectados y conservar las garantías sobre caja, inventario y precios. |
| 6 | **Hay trabajo de renderizado y recursos que pueden crecer con los datos y el uso.** | El contexto compartido mezcla toasts, sesión, tema, comercio y modales. Un cambio comunica el nuevo objeto a todos sus consumidores. Inventario refresca varios widgets remontándolos con una clave. Algunas miniaturas omiten la optimización de Next y el endpoint sirve el tamaño almacenado. Verificar commits de React, número de nodos e imágenes con un catálogo realista. |
| 7 | **Electron puede pagar dos cargas al arrancar.** | La ventana puede abrir al quedar listo Next, mientras arranca el backend. Cuando cambia la URL del backend, el orquestador solicita una recarga. La fuente confirma el camino. El número real de navegaciones y el tiempo hasta poder operar quedan pendientes de medición en Electron empaquetado. |

El perfil de CPU se tomó aparte de la medición de tiempos, sin Coverage durante el perfil. Se atribuyeron muestras a la pila de la implementación de PBKDF2 del bundle. V8 Coverage fue otra ejecución separada. Al cabo de la visita observó aproximadamente `/` 69,64 % y `/login` 71,16 % de bytes de JS sin ejecutar en los scripts muestreados. Son candidatos a diferir o separar al compilar. Las rutas, variantes y acciones posteriores pueden necesitarlos.

## Mediciones de arranque

### Rutas públicas

Mediana de tres visitas frías por ruta en Chromium, con viewport de 390 × 844, CPU 4× más lenta, latencia configurada de 120 ms, bajada de 1,6 Mbps y servicios de terceros bloqueados. «Contenido visible» registra un encabezado visible y el indicador de arranque oculto. «JS transferido» usa el tamaño codificado registrado por Resource Timing. El contexto estaba aislado y el build corría en localhost. Los valores describen el escenario de laboratorio.

| Ruta | Contenido visible | LCP observado | Tarea más larga | JS minificado | JS transferido |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/` | 7,29 s | 6,91 s | 2,05 s | 2,54 MB | 772,43 kB |
| `/login` | 7,51 s | 7,05 s | 2,09 s | 2,57 MB | 782,20 kB |
| `/login/password` | 7,43 s | 6,98 s | 2,05 s | 2,62 MB | 802,09 kB |
| `/login/qr` | 7,42 s | 6,97 s | 2,04 s | 2,55 MB | 775,63 kB |
| `/register` | 7,45 s | 7,00 s | 2,04 s | 2,57 MB | 783,60 kB |

Las rutas públicas completaron **cero POST GraphQL** en estas visitas anónimas. El tiempo hasta el contenido y la tarea larga se observaron sin esperar una respuesta de negocio.

### Rutas privadas

Una visita fría por pantalla con sesión de dueña y datos semilla, Chromium de escritorio sin limitación, backend local y SQLite temporal. Captura hasta tres segundos después de que el selector de comercio estuviera visible. El número de recursos refleja las solicitudes e incluye las precargas observadas. Los WebSockets son creaciones, no un recuento de conexiones simultáneas. Los datos distinguen amplificación de tráfico. La latencia de producción y el comportamiento con múltiples terminales requieren otra muestra.

| Ruta | Recursos JS | JS minificado | JS transferido | POST GraphQL | Creaciones de WebSocket |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/dashboard` | 60 | 4,38 MB | 1,34 MB | 23 | 6 |
| `/orders` | 53 | 4,14 MB | 1,26 MB | 20 | 7 |
| `/inventory` | 59 | 4,40 MB | 1,34 MB | 27 | 6 |
| `/suppliers` | 58 | 4,36 MB | 1,33 MB | 17 | 6 |
| `/purchases/orders` | 61 | 4,39 MB | 1,34 MB | 19 | 6 |

`validateFreeSubscription` y `GetConfigurations` aparecen dos veces por ruta. El análisis conserva el nombre de operación y no guarda argumentos de autenticación. Hay que cotejar variables y propósito antes de combinar llamadas. Un ejemplo concreto es que el hook de suscripción recibe `idStore` sin `skip`, mientras que el ID del layout comienza vacío hasta que llega el comercio.

## Dónde verificar los hallazgos

- Arranque y scripts de configuración en [layout raíz](../src/app/layout.tsx). Derivación al evaluar el módulo en [getGlobalSession](../../pkg-hook/src/hooks/getGlobalSession/index.ts).
- Entradas de hojas de cálculo en [useUploadProducts](../../pkg-hook/src/hooks/useUploadProducts/index.ts), [generateTemplate](../../pkg-hook/src/hooks/generateTemplate/index.ts) y [campaignExcel](../../pkg-hook/src/hooks/useWhatsApp/helpers/campaignExcel.ts). El build usado es Next.js 15.2.4 con las librerías locales enlazadas.
- Consultas iniciales en [armazón administrativo](../src/container/Layout/index.tsx) y [useSubscriptionValidation](../../pkg-hook/src/hooks/useSubscriptionValidation/index.ts). Refrescos después del cobro en [useSales](../../pkg-hook/src/hooks/useSales/index.ts), [incrementos e invalidaciones de inventario](../../pkg-hook/src/hooks/useInventoryAvailability/index.ts) y [conciliación](../src/container/orders/reconciliation/index.tsx).
- Renderizado y medios en [Context](../src/context/Context.tsx), [inventario](../src/container/inventory/index.tsx), [listado de productos](../src/container/product/list/index.tsx) y [endpoint de imágenes](../src/app/api/images/%5B...filename%5D/route.ts).
- Arranque de escritorio y publicación de endpoints en [main de Electron](../electron/src/main.ts).

El build de producción y la prueba autenticada de las cinco pantallas completaron correctamente.
