# Auditoría de rendimiento CSS de Next.js y Storybook

## Hallazgos y prioridades

| Prioridad | Hallazgo | Impacto y riesgo | Decisión |
| --- | --- | --- | --- |
| 1 | El layout raíz de Next importaba el armazón administrativo de forma estática, incluso cuando la ruta lo omitía. | Alto. El HTML de inicio enlazaba 720.805 B y el de login 668.333 B. Separarlo cambia cuándo se descarga el CSS administrativo. | Cargar el armazón solo al renderizarlo, con el indicador de carga existente durante la espera. Medir el coste también en rutas autenticadas. |
| 2 | El preview común de Storybook incluía los estilos completos de Swiper y `react-date-range`. | Alto en historias simples. El CSS del preview común baja de 44.743 a 20.954 B. El riesgo principal es alterar la cascada de calendario o carrusel. | Importar el CSS desde sus componentes. Conservar `pkg-components/globals`, incluidos los estilos de terceros, como entrada compatible para otros consumidores y para usos directos de Next. |
| 3 | Next agrupa estilos de varias dependencias en chunks compartidos. Dos hojas de cerca de 80 kB quedan casi enteras fuera de la cobertura pública. El armazón importa los paneles de pedidos, metas y tiempo de entrega aunque arranquen cerrados. | Alto para el siguiente recorte. Cambiar imports internos y diferir paneles puede afectar transiciones de cierre, foco, estado persistente y orden de CSS. | Medir los componentes por separado antes de segmentar. Conservar `optimizePackageImports` y la declaración de efectos de los CSS. Se probó `cssChunking: "strict"`. En el HTML inicial de `/orders` enlazó 49 hojas y 816 295 B, frente a 22 hojas y 775 693 B en la línea base. Se mantuvo la agrupación predeterminada. [Agrupación de CSS en Next.js 15](https://nextjs.org/docs/15/app/api-reference/config/next-config-js/cssChunking) |
| 4 | Hay declaraciones repetidas, con 98 grupos en el frontal y 73 en la librería. Coinciden 122 de los 190 tokens oscuros con su valor claro. | Medio para mantenimiento y bajo para el peso comprimido. La especificidad de `:root[data-theme="dark"]` protege los tokens ante overrides de otros consumidores. | Mantener los contratos de tokens y medir una futura generación de valores comunes teniendo en cuenta los overrides externos. Agrupar duplicados equivalentes en cada módulo antes de introducir estilos compartidos por el mero parecido. |
| 5 | En el CSS global hay bloques equivalentes para flechas de Swiper y tres selectores de `.grid-stack-item-content` que repiten declaraciones. Hay hojas con alcance externo o sin importador local reconocido, por ejemplo `assets/styles/Home.module.css`. El módulo de Next `CashPaymentSetup.module.css` aporta otros 4 061 B de fuente sin importador directo. | Bajo para las rutas medidas. Un selector global puede pertenecer al DOM de una dependencia, una variante de Storybook o un consumidor publicado. | Preservar esos selectores y las hojas de compatibilidad. Coverage delimita oportunidades de carga. |

La comparación estructural de producción buscó reglas idénticas con el mismo selector, declaraciones y contexto de reglas `@` entre archivos emitidos. La comparación no encontró repeticiones exactas entre chunks en los builds muestreados. Los grupos de fuente de la tabla cuentan bloques de al menos tres declaraciones iguales, en el mismo orden, en archivos distintos. Por ejemplo, `OrderDiscount` y `OrderDiscount_old` repiten varias definiciones y mantienen puntos de entrada distintos.

En el generador de **design tokens**, 122 valores equivalentes representan alrededor de **3,8 kB brutos** de declaraciones repetidas. La oportunidad es emitir valores base y deltas de tema con una prueba de paridad de valores computados y precedencia. Se conservan los nombres de tokens que pueden consumir CSS, JavaScript y aplicaciones externas.

## Peso de código y builds

| Medición | Antes | Después | Cambio |
| --- | ---: | ---: | ---: |
| Fuente bruta del frontal | 745 739 B | 745 739 B | 0,00 % |
| Fuente bruta de la librería | 832 728 B | 832 728 B | 0,00 % |
| Next · CSS minificado | 1 350 371 B | 1 350 372 B | +0,00 % |
| Next · gzip | 282 988 B | 284 579 B | +0,56 % |
| Next · Brotli | 271 176 B | 272 437 B | +0,47 % |
| Storybook · CSS minificado | 605 483 B | 605 484 B | +0,00 % |
| Storybook · gzip | 154 666 B | 155 020 B | +0,23 % |
| Storybook · Brotli | 140 166 B | 140 670 B | +0,36 % |
| Preview común de Storybook · CSS minificado | 44 743 B | 20 954 B | -53,17 % |
| Preview común de Storybook · gzip | 10 382 B | 4 235 B | -59,21 % |
| Preview común de Storybook · Brotli | 9 677 B | 3 891 B | -59,79 % |

El bruto corresponde a las hojas versionadas y locales de ambos repositorios. Los tamaños de build suman archivos CSS emitidos por separado. Next incluye la librería enlazada, de modo que sus totales y los de Storybook se solapan. El tamaño de una visita también depende de cómo se agrupen los chunks y cuáles solicite el navegador.

## CSS solicitado y Coverage

Las columnas de tamaño contienen bytes de cuerpos CSS solicitados por URL durante la visita completa, incluidas las interacciones descritas. La primera captura se tomó luego de la hidratación y de la carga de fuentes. Se usó un contexto frío de Chromium por escenario. Gzip nivel 9 y Brotli calidad 5 se calcularon por archivo sobre el cuerpo de respuesta. Son estimaciones comparables, ya que la compresión real depende del servidor.

Coverage usa `CSS.startRuleUsageTracking` y `CSS.takeCoverageDelta` del Chrome DevTools Protocol. Se consolidaron los rangos utilizados por hoja durante cada caso. El porcentaje toma como denominador el CSS externo que Chrome pudo inspeccionar, que puede ser menor que el CSS solicitado por las precargas. Quedan fuera el CSS inyectado, las fuentes, las imágenes y las reglas que el motor no atribuye a un rango usado. Los porcentajes dependen de los estados recorridos. [Chrome DevTools Protocol · CSS](https://chromedevtools.github.io/devtools-protocol/tot/CSS/)

| Pantalla y estado | Minificado antes → después | Gzip antes → después | Brotli antes → después | Sin uso al inicio | Sin uso al final |
| --- | ---: | ---: | ---: | ---: | ---: |
| Next · `/` · 1365 px, acordeón FAQ | 729 586 → 304 868 | 145 751 → 63 040 | 141 581 → 60 686 | 91,44 % → 77,60 % | 91,40 % → 77,49 % |
| Next · `/` · 390 px, acordeón FAQ | 729 586 → 304 868 | 145 751 → 63 040 | 141 581 → 60 686 | 91,80 % → 78,53 % | 91,76 % → 78,43 % |
| Next · `/login` · 1365 px, puntero sobre enlace | 676 145 → 336 343 | 137 544 → 71 363 | 133 246 → 68 707 | 97,32 % → 92,65 % | 97,31 % → 92,61 % |
| Next · `/login/password` · 390 px, entrada y foco de campos | 679 284 → 339 482 | 138 228 → 72 047 | 133 858 → 69 319 | 97,23 % → 94,36 % | 97,23 % → 94,36 % |
| Next · `/register` · 390 px | 676 145 → 336 343 | 137 544 → 71 363 | 133 246 → 68 707 | 97,09 % → 92,01 % | 97,09 % → 92,01 % |
| Next · `/suppliers` · 1440 px, catálogo y modal de producto | 818 805 → 879 314 | 165 653 → 182 598 | 160 453 → 176 240 | 92,45 % → 92,63 % | 88,13 % → 88,43 % |
| Next · `/purchases/orders` · 390 px, orden y calendario | 781 769 → 856 147 | 157 760 → 176 163 | 152 951 → 170 315 | 92,37 % → 92,40 % | 90,16 % → 90,20 % |
| Next · `/orders` · 1365 px, sesión autenticada | 890 527 → 967 903 | 178 778 → 196 017 | 172 980 → 189 681 | 90,82 % → 91,00 % | 90,82 % → 91,00 % |
| Storybook · botón secundario · 390 px, hover | 46 712 → 22 923 | 11 147 → 5 000 | 10 312 → 4 526 | 84,82 % → 69,38 % | 84,82 % → 69,38 % |
| Storybook · InputDate · 390 px, calendario abierto | 45 923 → 31 487 | 10 912 → 7 113 | 10 109 → 6 587 | 84,46 % → 77,57 % | 75,69 % → 64,78 % |
| Storybook · Orders · 390 px, contenedor 320 px, tema oscuro | 126 083 → 102 294 | 29 019 → 22 872 | 26 720 → 20 934 | 67,24 % → 59,70 % | 67,24 % → 59,70 % |
| Storybook · tabla · 1365 px, puntero | 64 750 → 40 961 | 14 128 → 7 981 | 13 221 → 7 435 | 82,18 % → 72,00 % | 82,06 % → 71,82 % |
| Storybook · modal abierto · 390 px, tema oscuro | 46 712 → 22 923 | 11 147 → 5 000 | 10 312 → 4 526 | 72,47 % → 44,22 % | 72,47 % → 44,22 % |
| Storybook · métodos de pago · 390 px, navegación del carrusel | 52 459 → 43 107 | 12 689 → 10 695 | 11 673 → 9 913 | 79,07 % → 74,53 % | 79,07 % → 74,53 % |
| Storybook · gráfico horizontal · 1365 px | 61 847 → 38 058 | 15 452 → 9 305 | 14 290 → 8 504 | 86,44 % → 78,15 % | 86,44 % → 78,15 % |

Las tres rutas privadas solicitaron más CSS por sesión fría tras diferir el armazón. El aumento gzip fue de 10,23 % en `/suppliers`, 11,67 % en `/purchases/orders`, 9,64 % en `/orders`. Las solicitudes CSS únicas pasaron de 27 a 37 en proveedores, de 24 a 33 en compras y de 31 a 37 en pedidos. Es una contrapartida medible de la separación con la agrupación actual. El layout público gana entre 47,88 % y 56,75 % de CSS estimado en gzip en esta muestra. Los resultados de visitas calientes y navegación entre rutas quedan fuera de la medición.

## Validación

- Next.js 15.2.4 y Storybook completaron los builds de producción antes y después. El frontal se mide con el enlace local activo a `pkg-components`.
- Pasaron las 11 pruebas del escáner. El flujo autenticado de proveedores y compras pasó sobre el primer build optimizado con SQLite temporal. En el build final, la prueba autenticada de Coverage abrió el modal de producto y el calendario y comprobó su visibilidad. La repetición del flujo completo quedó bloqueada al arrancar el backend, primero por TS2684 en el repositorio de órdenes de compra y luego por un error de sintaxis en el esquema GraphQL.
- Se cotejaron 21 capturas de rutas públicas y de Storybook. Veinte fueron idénticas. En la repetición de la FAQ móvil, la variación quedó confinada a los primeros 100 px, en la cabecera con fondo difuminado, y el acordeón coincidió. En su ejecución anterior la captura también coincidió. La tipografía y geometría computadas de las etiquetas del carrusel coincidieron. La regresión autenticada comprobó visibilidad y geometría de los modales con datos semilla.
- ESLint pasó en el layout de Next. En la librería quedan cinco diagnósticos preexistentes en `ReportDateRangePicker`, fuera de los imports modificados. TypeScript en la librería mantuvo los mismos 1 178 diagnósticos, con desplazamientos de línea por los imports. El frontal reportó 1 091 frente a 1 089 de la auditoría anterior. Los dos diagnósticos adicionales corresponden a propiedades de búsqueda y paginación en `SupplierProductsDialog.tsx`, fuera del layout modificado.
