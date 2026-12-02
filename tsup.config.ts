import { config as loadEnv } from 'dotenv'
import { defineConfig } from 'tsup'

// Google Desktop OAuth client (public "Desktop app" client, not a server
// secret): injected into the main bundle so the packaged app does not depend
// on its working directory. Values come from the build environment (shell or
// the project's .env, which never overrides the shell). Only these two
// variables are injected; process.env still overrides them at runtime.
loadEnv()
const GOOGLE_DESKTOP_DEFINES = {
  __POS_BUILD_GOOGLE_DESKTOP_CLIENT_ID__: JSON.stringify(process.env.GOOGLE_DESKTOP_CLIENT_ID ?? ''),
  __POS_BUILD_GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER__: JSON.stringify(process.env.GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER ?? '')
}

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
    treeshake: true,
    outDir: 'build',
    external: ['electron', 'electron-updater', 'electron-log'],
    bundle: true,
    define: GOOGLE_DESKTOP_DEFINES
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
