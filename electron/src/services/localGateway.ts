import { X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  createServer,
  type IncomingMessage,
  request,
  type ServerResponse,
} from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import type { Duplex } from 'node:stream';

import { takeDesktopGoogleIdentity } from '../auth';
import {
 closeLocal, listenLocal, LOOPBACK 
} from './localHttp';

type BackendPort = () => { port: number; instance?: string } | undefined;

const nextAuthPaths = new Set([
  '/api/auth/_log',
  '/api/auth/csrf',
  '/api/auth/signout',
]);

function target(path: string, next: number, backend: BackendPort) {
  if (path === '/graphql' || path === '/api/graphql')
    {return { port: backend()?.port, path: '/graphql' };}
  if (nextAuthPaths.has(path.replace(/\/$/, ''))) {return { port: next, path };}
  if (path === '/api/auth' || path.startsWith('/api/auth/'))
    {return { port: backend()?.port, path };}
  return { port: next, path };
}

function cleanHeaders(req: IncomingMessage, secure: boolean, upgrade: boolean) {
  const headers = { ...req.headers };
  for (const name of [
    ...String(req.headers.connection ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase()),
    'connection',
    'proxy-connection',
    'transfer-encoding',
    'keep-alive',
    'te',
    'trailer',
    'upgrade',
    'forwarded',
  ])
    {delete headers[name];}
  for (const name of Object.keys(headers)) {
    if (name.startsWith('x-forwarded-') || name.startsWith('x-pos-'))
      {delete headers[name];}
  }
  headers['x-forwarded-proto'] = secure ? 'https' : 'http';
  headers['x-forwarded-for'] = req.socket.remoteAddress;
  if (upgrade) {
    headers.connection = 'Upgrade';
    headers.upgrade = 'websocket';
  }
  return headers;
}

export function parseGatewayRequest(
  req: Pick<IncomingMessage, 'headers' | 'method' | 'url' | 'rawHeaders'>,
  authorities: ReadonlySet<string>,
  scheme: 'http' | 'https',
  upgrade = false,
): URL | undefined {
  const authority = req.headers.host ?? '';
  if (!authorities.has(authority)) {return;}
  const hostCount = req.rawHeaders.filter(
    (value, index) => index % 2 === 0 && value.toLowerCase() === 'host',
  ).length;
  if (hostCount !== 1) {return;}
  const expectedOrigin = `${scheme}://${authority}`;
  const source = req.headers.origin;
  if (source && source !== expectedOrigin) {return;}
  if (
    !source &&
    (upgrade || !['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? ''))
  )
    {return;}
  const raw = req.url ?? '';
  if (
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    /[\\\u0000-\u0020]/.test(raw)
  )
    {return;}
  const url = new URL(raw, expectedOrigin);
  if (
    url.origin !== expectedOrigin ||
    url.pathname !== raw.split('?')[0] ||
    /%(?:2f|5c|00)/i.test(url.pathname)
  )
    {return;}
  return url;
}

async function openGateway(
  next: number,
  backend: BackendPort,
  host: string,
  certificate?: { cert: Buffer; key: Buffer; name?: string },
  publicOrigin?: () => string | undefined,
) {
  let port = 0;
  const secure = Boolean(certificate);
  const hostnames = [host, certificate?.name].filter((name): name is string =>
    Boolean(name),
  );
  const scheme = secure ? 'https' : 'http';
  const authorities = () => new Set(hostnames.map((name) => `${name}:${port}`));
  const origin = (authority: string) => `${scheme}://${authority}`;

  const parse = (req: IncomingMessage, upgrade = false) =>
    parseGatewayRequest(req, authorities(), scheme, upgrade);

  function handle(req: IncomingMessage, res: ServerResponse) {
    const url = parse(req);
    if (!url) {
      res.writeHead(403).end();
      return;
    }
    if (secure) {res.setHeader('Referrer-Policy', 'no-referrer');}
    if (url.pathname === '/api/local-access') {
      if (secure || req.method !== 'GET') {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ origin: publicOrigin?.() ?? null }));
      return;
    }
    if (url.pathname === '/api/ws' && !backend()) {
      res.writeHead(503).end();
      return;
    }
    if (secure && /^\/api\/(auth\/dev|google_auth)\/?$/i.test(url.pathname)) {
      res.writeHead(404).end();
      return;
    }
    const desktop = url.pathname === '/api/auth/google/desktop';
    if (desktop && (secure || req.method !== 'POST')) {
      res.writeHead(404).end();
      return;
    }
    const destination = target(
      desktop ? '/api/auth/google' : url.pathname,
      next,
      backend,
    );
    if (!destination.port) {
      res.writeHead(503).end();
      return;
    }
    const headers = cleanHeaders(req, secure, false);
    let body: string | undefined;
    if (desktop) {
      const token = takeDesktopGoogleIdentity(
        req.headers['x-pos-desktop-code'],
        origin(req.headers.host!),
      );
      if (!token) {
        res.writeHead(401).end();
        return;
      }
      body = JSON.stringify({ idToken: token });
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(Buffer.byteLength(body));
    }
    if (destination.port !== next) {
      // The gateway already validated the browser Origin. The upstream CORS
      // policy only applies to legacy direct access.
      delete headers.origin;
      const instance = backend()?.instance;
      if (instance) {
        headers['x-pos-instance'] = instance;
        headers['x-pos-public-origin'] =
          publicOrigin?.() || origin(req.headers.host!);
      }
    }
    const upstream = request(
      {
        host: LOOPBACK,
        port: destination.port,
        method: req.method,
        path: destination.path + url.search,
        headers,
      },
      (incoming) => {
        const headers = { ...incoming.headers };
        for (const name of [
          ...String(headers.connection ?? '')
            .split(',')
            .map((value) => value.trim().toLowerCase()),
          'connection',
          'transfer-encoding',
          'keep-alive',
          'upgrade',
          'trailer',
          'proxy-connection',
        ])
          {delete headers[name];}
        if (
          destination.port === next &&
          req.method === 'GET' &&
          String(incoming.headers['content-type']).startsWith('text/html')
        ) {
          headers['set-cookie'] = [
            ...(incoming.headers['set-cookie'] ?? []),
            `pos_gateway=${secure ? 'lan' : 'desktop'}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}`,
          ];
        }
        if (secure) {headers['referrer-policy'] = 'no-referrer';}
        res.writeHead(incoming.statusCode ?? 502, headers);
        incoming.on('error', () => res.destroy());
        incoming.pipe(res);
      },
    );
    upstream.setTimeout(60_000, () =>
      upstream.destroy(new Error('Upstream timeout')),
    );
    upstream.once('error', () => {
      if (res.headersSent) {res.destroy();}
      else {res.writeHead(502).end();}
    });
    res.once('close', () => {
      if (!res.writableFinished) {upstream.destroy();}
    });
    if (body !== undefined) {
      req.resume();
      upstream.end(body);
    } else {req.pipe(upstream);}
  }

  const server = certificate
    ? createHttpsServer(certificate, handle)
    : createServer(handle);
  server.headersTimeout = 15_000;
  server.requestTimeout = 60_000;
  const upgraded = new Set<Duplex>();
  server.on('upgrade', (req, client, head) => {
    const url = parse(req, true);
    const isGraphql =
      url?.pathname === '/api/graphql' || url?.pathname === '/graphql';
    const isDevHmr = !secure && url?.pathname === '/_next/webpack-hmr';
    const destination =
      isGraphql && url
        ? target(url.pathname, next, backend)
        : { port: next, path: url?.pathname };
    if (
      !url ||
      (!isGraphql && !isDevHmr) ||
      !destination.port ||
      req.headers.upgrade?.toLowerCase() !== 'websocket'
    ) {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    client.pause();
    upgraded.add(client);
    const upstream = request({
      host: LOOPBACK,
      port: destination.port,
      method: 'GET',
      path: destination.path + url.search,
      headers: cleanHeaders(req, secure, true),
    });
    const close = () => client.destroy();
    upstream.once('error', close);
    upstream.once('response', (response) => {
      response.resume();
      close();
    });
    upstream.setTimeout(10_000, () => upstream.destroy());
    client.once('close', () => {
      upgraded.delete(client);
      upstream.destroy();
    });
    upstream.once('upgrade', (response, socket, upstreamHead) => {
      socket.setTimeout(0);
      if (client.destroyed) {
        socket.destroy();
        return;
      }
      const headers = response.rawHeaders;
      const lines = [];
      for (let i = 0; i < headers.length; i += 2)
        {lines.push(`${headers[i]}: ${headers[i + 1]}`);}
      client.write(
        `HTTP/1.1 101 Switching Protocols\r\n${lines.join('\r\n')}\r\n\r\n`,
      );
      if (upstreamHead.length) {client.write(upstreamHead);}
      if (head.length) {socket.write(head);}
      client.on('error', () => socket.destroy());
      socket.on('error', close);
      client.on('close', () => socket.destroy());
      socket.on('close', close);
      client.pipe(socket).pipe(client);
    });
    upstream.end();
  });
  port = await listenLocal(server, host);
  return {
    port,
    origin: origin(`${certificate?.name || host}:${port}`),
    close: () => {
      for (const socket of upgraded) {socket.destroy();}
      closeLocal(server);
    },
  };
}

export async function startLocalGateway(
  next: number,
  backend: BackendPort,
  publicOrigin: () => string | undefined,
) {
  return await openGateway(next, backend, LOOPBACK, undefined, publicOrigin);
}

export function lanAddress() {
  const name = process.env.POS_LAN_INTERFACE;
  const addresses = name ? networkInterfaces()[name] : undefined;
  const ipv4 = addresses?.find(
    (info) =>
      info.family === 'IPv4' &&
      !info.internal &&
      !info.address.startsWith('169.254.') &&
      (!process.env.POS_LAN_IPV4 || process.env.POS_LAN_IPV4 === info.address),
  );
  return ipv4?.address;
}

export async function startLanGateway(
  next: number,
  backend: BackendPort,
  host: string,
) {
  const certPath = process.env.POS_LAN_TLS_CERT;
  const keyPath = process.env.POS_LAN_TLS_KEY;
  if (!certPath || !keyPath)
    {throw new Error('Para habilitar LAN se requiere certificado TLS y clave');}
  const name = process.env.POS_LAN_HOSTNAME;
  if (name && !/^[a-z0-9-]+\.local$/.test(name))
    {throw new Error('Hostname LAN inválido');}
  const [cert, key] = await Promise.all([
    readFile(certPath),
    readFile(keyPath),
  ]);
  const leaf = new X509Certificate(cert);
  const identity = name
    ? leaf.checkHost(name, { subject: 'never', wildcards: false })
    : leaf.checkIP(host);
  if (
    !identity ||
    Date.now() < Date.parse(leaf.validFrom) ||
    Date.now() >= Date.parse(leaf.validTo)
  ) {
    throw new Error(
      'El certificado LAN no cubre el endpoint activo o está vencido',
    );
  }
  return await openGateway(next, backend, host, { cert, key, name });
}
