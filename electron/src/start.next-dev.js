const { spawn } = require('node:child_process');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || 'localhost';
const URL = `http://${HOST}:${PORT}`;

const isWindows = process.platform === 'win32';
const isMacOS = process.platform === 'darwin';

const npmCommand = isWindows ? 'npx.cmd' : 'npx';

// `--turbo` (script next:dev:turbo): compila con Turbopack en vez de webpack. Usa su propio
// directorio de build para poder convivir con un `next dev` de webpack abierto.
const useTurbopack = process.argv.includes('--turbo');
const nextArgs = ['next', 'dev', '-p', String(PORT), ...(useTurbopack ? ['--turbopack'] : [])];
const serverEnv = useTurbopack && !process.env.NEXT_DIST_DIR
  ? { ...process.env, NEXT_DIST_DIR: '.next-turbo' }
  : process.env;

const server = spawn(
  npmCommand,
  nextArgs,
  {
    stdio: 'inherit',
    env: serverEnv,
    shell: false,
  },
);

let browserOpened = false;
let shuttingDown = false;

function openBrowser() {
  if (browserOpened || shuttingDown) return;

  browserOpened = true;

  let command;
  let args;

  if (isMacOS) {
    command = 'open';
    args = [URL];
  } else if (isWindows) {
    command = 'rundll32.exe';
    args = ['url.dll,FileProtocolHandler', URL];
  } else {
    command = 'xdg-open';
    args = [URL];
  }

  const browser = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    shell: false,
  });

  browser.once('error', (error) => {
    console.error(
      '\nNo se pudo abrir el navegador automáticamente:',
      error.message,
    );

    console.log(`Abre esta dirección manualmente: ${URL}\n`);
  });

  browser.once('spawn', () => {
    console.log(`\nNavegador abierto: ${URL}\n`);
    browser.unref();
  });
}

const waitOn = spawn(
  npmCommand,
  [
    'wait-on',
    `tcp:${HOST}:${PORT}`,
    '--timeout',
    '120000',
  ],
  {
    stdio: 'inherit',
    env: process.env,
    shell: false,
  },
);

/**
 * Rutas que se compilan en segundo plano al arrancar, para que la primera navegación no
 * espere la compilación bajo demanda. POS_DEV_WARMUP=false lo desactiva;
 * POS_DEV_WARMUP_ROUTES="/a,/b" reemplaza la lista.
 */
// Las más usadas; no más que onDemandEntries.pagesBufferLength (10) o se descartan antes de usarlas.
const DEFAULT_WARMUP_ROUTES = [
  '/dashboard',
  '/orders',
  '/sales',
  '/tables',
  '/inventory',
  '/categories',
];

async function warmUpRoutes() {
  if (process.env.POS_DEV_WARMUP === 'false' || typeof fetch !== 'function') return;

  const routes = (process.env.POS_DEV_WARMUP_ROUTES || '')
    .split(',')
    .map((route) => route.trim())
    .filter(Boolean);
  const list = routes.length > 0 ? routes : DEFAULT_WARMUP_ROUTES;
  const started = Date.now();

  // Una a una: compilar varias rutas a la vez satura webpack y retrasa la que el usuario abre.
  for (const route of list) {
    if (shuttingDown || server.exitCode !== null) return;
    try {
      const response = await fetch(`${URL}${route}`, { redirect: 'manual' });
      await response.arrayBuffer();
    } catch {
      // Una ruta que falla no impide calentar las demás; el error real aparece al abrirla.
    }
  }

  if (!shuttingDown) {
    console.log(`\nRutas precompiladas (${list.length}) en ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
  }
}

waitOn.once('close', (code) => {
  if (code === 0 && server.exitCode === null && !shuttingDown) {
    openBrowser();
    void warmUpRoutes();
    return;
  }

  if (code !== 0 && !shuttingDown) {
    console.error(
      '\nNo fue posible detectar Next.js en el puerto',
      PORT,
    );
  }
});

function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  if (waitOn.exitCode === null) {
    waitOn.kill();
  }

  if (server.exitCode === null) {
    server.kill('SIGTERM');
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.once('error', (error) => {
  console.error('\nError al iniciar Next.js:', error.message);
  shutdown();
  process.exitCode = 1;
});

server.once('close', (code) => {
  if (waitOn.exitCode === null) {
    waitOn.kill();
  }

  process.exitCode = code ?? 0;
});