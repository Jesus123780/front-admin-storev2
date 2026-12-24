import { defineConfig } from 'tsup'
import 'dotenv/config'

export default defineConfig([
  // Mismo output que main="build/main.js" del package.json actual.
  {
    name: 'electron',
    entry: {
      main: './electron/src/main.ts',
      preload: './electron/src/preload.ts'
    },
    format: ['cjs'],
    platform: 'node',
    target: 'node20',
    splitting: false,
    sourcemap: false,
    clean: false,
    cjsInterop: true,
    skipNodeModulesBundle: true,
    // Es TypeScript sin compilar: fuera del bundle, la app empaquetada no podría cargarlo.
    noExternal: ['pkg-components/utils/brand'],
    treeshake: true,
    outDir: 'build',
    external: ['electron', 'electron-updater', 'electron-log'],
    bundle: true,
    define: {
      __AUTH_BROKER_SIGNING_PUBLIC_KEY__: JSON.stringify(process.env.AUTH_BROKER_SIGNING_PUBLIC_KEY ?? '')
    }
  },
  // Conserva tu compilación actual del script auxiliar Next.js.
  {
    name: 'next-start',
    entry: { 'start.dev': 'src/utils/start.dev.ts' },
    format: ['cjs'],
    platform: 'node',
    outDir: 'build',
    sourcemap: false,
    minify: false,
    clean: false,
    splitting: false,
    bundle: false
  }
])
