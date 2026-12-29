import { dirname, join, relative } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import process from 'node:process'

/** ESM __dirname workaround */
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/**
 * Paquetes que DEBEN resolverse a una única copia dentro del node_modules
 * de esta app. Al trabajar con `npm link` (npm-pkg-hook, pkg-components son
 * symlinks), el resolver de webpack encontraría la copia anidada del paquete
 * linkeado, generando dos instancias del mismo módulo. Para React y para
 * librerías basadas en React Context (como @tanstack/react-query) eso rompe
 * la propagación del contexto (ej: "No QueryClient set").
 */
const singletonModules = [
  '@apollo/client',
  'graphql',
  '@tanstack/react-query',
  '@tanstack/query-core',
  // pkg-components la declara como peerDependency: una sola copia (4.x de esta app).
  '@react-pdf/renderer',
]

/** Paquetes locales consumidos vía `npm link`: se observan en dev para HMR. */
const linkedPackages = ['pkg-components', 'npm-pkg-hook']

/** Packages imported by npm-pkg-hook that this app does not declare itself. */
const linkedPackageDeps = ['file-saver']

/**
 * TAX-3.7: una sola copia de exact-cart-totals (la que usa npm-pkg-hook, 16.x).
 * El paquete solo exporta "." (no `package.json`), así que se ubica por su entrada.
 */
const exactCartTotalsDir = () => {
  for (const base of [join(__dirname, 'node_modules', 'npm-pkg-hook'), __dirname]) {
    try {
      const entry = require.resolve('exact-cart-totals', { paths: [base] })
      // Separador de la plataforma: en Windows la ruta usa "\" y buscar "/dist/" daba -1 (alias roto).
      const distIndex = Math.max(entry.lastIndexOf('/dist/'), entry.lastIndexOf('\\dist\\'))
      if (distIndex !== -1) return entry.slice(0, distIndex)
    } catch {
      // siguiente candidato
    }
  }
  return null
}

const require = createRequire(import.meta.url)

/** Package directory of `moduleName`, looked up from each path in order. */
const resolveFrom = (moduleName, paths) => {
  try {
    return dirname(require.resolve(`${moduleName}/package.json`, { paths }))
  } catch {
    return null
  }
}

/**
 * LAN IPv4 of this machine (Wi‑Fi first). Invitation links are shared as
 * http://<lan-ip>:3000 in development, so the dev server must accept it.
 */
const lanIpv4 = () => {
  const virtual = /^(lo|docker|br-|veth|vmnet|vboxnet|utun|awdl|llw|bridge|tun|tap|zt|tailscale|wg)/i
  const preferred = /^(en0|wlan|wl|wi-?fi|wireless|eth0|en1|ethernet)/i
  const candidates = []
  for (const [name, configs] of Object.entries(os.networkInterfaces())) {
    if (!configs || virtual.test(name)) continue
    for (const config of configs) {
      if (config.family === 'IPv4' && !config.internal && !config.address.startsWith('169.254.')) {
        candidates.push({ name, address: config.address })
      }
    }
  }
  return (candidates.find(item => preferred.test(item.name)) ?? candidates[0])?.address ?? null
}

const devLanIp = process.env.NODE_ENV === 'production' ? null : lanIpv4()

/**
 * Equivalente para Turbopack (`next dev --turbopack`, que ignora `webpack()`) de los alias de
 * abajo. Turbopack exige rutas relativas a la raíz del proyecto y alias por especificador exacto,
 * así que cada paquete se mapea también con `/*` para sus subrutas (@apollo/client/link/...).
 */
const turboAliases = () => {
  const aliases = {}
  const add = (moduleName, dir) => {
    if (!dir) return
    const rel = `./${relative(__dirname, dir).split('\\').join('/')}`
    aliases[moduleName] = rel
    aliases[`${moduleName}/*`] = `${rel}/*`
  }
  for (const moduleName of singletonModules) add(moduleName, join(__dirname, 'node_modules', moduleName))
  for (const moduleName of linkedPackageDeps) {
    add(moduleName, resolveFrom(moduleName, [__dirname, join(__dirname, 'node_modules', 'npm-pkg-hook')]))
  }
  add('exact-cart-totals', exactCartTotalsDir())
  return aliases
}

const usesTurbopack = Boolean(process.env.TURBOPACK)
/** Next exige la misma raíz aquí y en `turbopack.root`; la compilación usa siempre la de esta app. */
const tracingRoot = usesTurbopack ? join(__dirname, '..') : __dirname

/** @type {import('next').NextConfig} */
const nextConfig = {
  // E2E (Playwright) runs its own dev server next to yours: separate build dir.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Allow opening the dev server from other devices on the same Wi‑Fi.
  // The nip.io name (192-168-x-x.nip.io) is what invitation links use, since
  // WhatsApp does not turn bare-IP URLs into links.
  allowedDevOrigins: devLanIp ? [devLanIp, `${devLanIp.replace(/\./g, '-')}.nip.io`] : [],

  output: 'standalone',
  outputFileTracingRoot: tracingRoot, // ✅ Root correcto para evitar warnings y builds fallidos

  transpilePackages: ['npm-pkg-hook', 'pkg-components'],

  // Importa solo los módulos usados de los barrels enlazados: evita que el CSS de TODOS
  // los componentes de pkg-components se emita en cada chunk (layout.css, page.css) y que
  // en desarrollo (condición `development` → src/index.ts) el layout arrastre todos los
  // hooks de npm-pkg-hook con xlsx, lodash y qrcode (~19 MB por página).
  experimental: {
    optimizePackageImports: ['pkg-components', 'npm-pkg-hook'],
  },

  // Solo con `--turbopack` (script next:dev:turbo). La raíz incluye ../pkg-hook y ../pkg-components,
  // enlazados con npm link fuera de esta carpeta.
  ...(usesTurbopack ? { turbopack: { root: tracingRoot, resolveAlias: turboAliases() } } : {}),

  // The floating dev badge covered the mobile footer ("Inicio"). Build/runtime
  // errors still open the error overlay; only the idle badge is hidden.
  devIndicators: false,

  // Solo `next dev`: cada ruta compila bajo demanda (~3 s) y por defecto se descarta tras 60 s
  // sin uso, así que volver a ella recompilaba. Medido (2026-12-12, 16 GB de RAM): retener 40 rutas
  // 30 min subió el servidor de ~1,9 a ~3,4 GB y cada guardado recompila todas las retenidas
  // (navegación de 3–5 s tras editar). Punto medio: las 10 rutas más recientes durante 10 min.
  onDemandEntries: {
    maxInactiveAge: 10 * 60 * 1000,
    pagesBufferLength: 10,
  },

  // Todo lo que va aquí queda serializado en .next/standalone/server.js y required-server-files.json, es decir,
  // dentro del instalador: solo valores públicos. NEXTAUTH_SECRET es un secreto (con la compilación de release, el
  // del .env versionado viajaba en el paquete). NEXTAUTH_URL y URL_ADMIN_SERVER (que pkg-hook lee) se dejan sin
  // definir a propósito: el cliente usa /api/auth relativo al origen y NEXT_PUBLIC_URL_BACK_SERVER.
  env: {
    NEXT_PUBLIC_URL_BASE: process.env.NEXT_PUBLIC_URL_BASE,
    NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET: process.env.NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET,
    NEXT_PUBLIC_TERMS_URL: process.env.NEXT_PUBLIC_TERMS_URL,
    NEXT_PUBLIC_PRIVACY_URL: process.env.NEXT_PUBLIC_PRIVACY_URL,
    NEXT_LOCAL_SALES_STORE: process.env.NEXT_LOCAL_SALES_STORE,
  },

  eslint: { ignoreDuringBuilds: true },
  reactStrictMode: false,
  typescript: { ignoreBuildErrors: true },

  compiler: {
    reactRemoveProperties: true,
  },

  webpack: (config, { dev }) => {
    config.resolve = config.resolve || {}
    config.resolve.alias = config.resolve.alias || {}

    // HMR de paquetes enlazados con `npm link`: webpack trata node_modules como
    // inmutable (snapshot por versión) y el watcher lo ignora, así que editar
    // pkg-components / npm-pkg-hook no recompilaba. Se excluyen de ambas reglas.
    if (dev) {
      const linked = `(?!(?:${linkedPackages.join('|')})[\\\\/])`
      config.snapshot = {
        ...config.snapshot,
        managedPaths: [new RegExp(`^(.+?[\\\\/]node_modules[\\\\/])${linked}`)],
      }
      config.watchOptions = {
        ...config.watchOptions,
        ignored: new RegExp(`[\\\\/](?:\\.git|\\.next)[\\\\/]|[\\\\/]node_modules[\\\\/]${linked}`),
      }
    }

    for (const moduleName of singletonModules) {
      config.resolve.alias[moduleName] = join(
        __dirname,
        'node_modules',
        moduleName,
      )
    }

    // Dependencies of linked packages (npm-pkg-hook): `npm link` prunes the
    // hoisted copy from this app, so resolve them from wherever they exist.
    for (const moduleName of linkedPackageDeps) {
      const resolved = resolveFrom(moduleName, [__dirname, join(__dirname, 'node_modules', 'npm-pkg-hook')])
      if (resolved) config.resolve.alias[moduleName] = resolved
    }
    const exactDir = exactCartTotalsDir()
    if (exactDir) config.resolve.alias['exact-cart-totals'] = exactDir

    return config
  }
}

export default nextConfig
