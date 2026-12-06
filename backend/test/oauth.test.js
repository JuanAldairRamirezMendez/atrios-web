import { test } from 'node:test';
import assert from 'node:assert/strict';

import { cifrar, descifrar, hash, aleatorio, igualSeguro } from '../src/lib/crypto.js';
import { parseCookies, serializarCookie } from '../src/lib/cookies.js';
import {
  sitioEspo,
  redirectUri,
  scopes,
  oauthConfigurado,
  problemasConfigOauth,
  urlAutorizacion,
  intercambiarCodigo,
  refrescarToken,
  revocarToken,
  obtenerUsuarioActual,
} from '../src/lib/oauth.js';
import { modoOauth, sesionIdDesdeRequest } from '../src/lib/sessions.js';

process.env.SESSION_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.ESPO_BASE_URL = 'https://crm.example.com/api/v1';
process.env.ESPO_OAUTH_CLIENT_ID = 'cliente-prueba';
process.env.ESPO_OAUTH_CLIENT_SECRET = 'secreto-prueba';
process.env.ESPO_OAUTH_REDIRECT_URI = 'https://app.example.com/api/auth/oauth/callback';
process.env.ESPO_OAUTH_SCOPES = 'WorkOrder Account';
process.env.COOKIE_SECURE = 'false';

function conFetch(falso, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = falso;
  return Promise.resolve(fn()).finally(() => {
    globalThis.fetch = original;
  });
}

test('deriva la URL del sitio quitando /api/v1', () => {
  assert.equal(sitioEspo(), 'https://crm.example.com');
  assert.equal(redirectUri(), 'https://app.example.com/api/auth/oauth/callback');
  assert.equal(scopes(), 'WorkOrder Account');
  assert.equal(oauthConfigurado(), true);
  assert.deepEqual(problemasConfigOauth(), []);
});

test('construye la URL de autorización con state y scopes', () => {
  const url = new URL(urlAutorizacion('estado-123'));
  assert.equal(url.origin, 'https://crm.example.com');
  assert.equal(url.pathname, '/oauth/authorize');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'cliente-prueba');
  assert.equal(url.searchParams.get('state'), 'estado-123');
  assert.equal(url.searchParams.get('scope'), 'WorkOrder Account');
  assert.equal(
    url.searchParams.get('redirect_uri'),
    'https://app.example.com/api/auth/oauth/callback'
  );
});

test('canjea el authorization code y normaliza los tokens', async () => {
  let visto;
  await conFetch(
    async (url, opts) => {
      visto = { url, opts };
      return new Response(
        JSON.stringify({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          token_type: 'Bearer',
          expires_in: 3600,
          scope: 'WorkOrder',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
    async () => {
      const tokens = await intercambiarCodigo('code-1');
      assert.equal(tokens.accessToken, 'access-1');
      assert.equal(tokens.refreshToken, 'refresh-1');
      assert.equal(tokens.expiresIn, 3600);
    }
  );

  assert.equal(visto.url, 'https://crm.example.com/oauth/token');
  assert.equal(visto.opts.method, 'POST');
  const cuerpo = visto.opts.body;
  assert.equal(cuerpo.get('grant_type'), 'authorization_code');
  assert.equal(cuerpo.get('code'), 'code-1');
  assert.equal(cuerpo.get('client_id'), 'cliente-prueba');
  assert.equal(cuerpo.get('client_secret'), 'secreto-prueba');
  assert.equal(
    cuerpo.get('redirect_uri'),
    'https://app.example.com/api/auth/oauth/callback'
  );
});

test('renueva el access token con refresh_token', async () => {
  let cuerpo;
  await conFetch(
    async (_url, opts) => {
      cuerpo = opts.body;
      return new Response(
        JSON.stringify({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 1800 }),
        { status: 200 }
      );
    },
    async () => {
      const tokens = await refrescarToken('refresh-1');
      assert.equal(tokens.accessToken, 'access-2');
      assert.equal(tokens.expiresIn, 1800);
    }
  );
  assert.equal(cuerpo.get('grant_type'), 'refresh_token');
  assert.equal(cuerpo.get('refresh_token'), 'refresh-1');
});

test('un error del servidor OAuth no filtra secretos y se propaga', async () => {
  await conFetch(
    async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    async () => {
      await assert.rejects(
        () => intercambiarCodigo('code-malo'),
        (err) =>
          err.status === 401 &&
          /invalid_grant/.test(err.message) &&
          !/secreto-prueba/.test(err.message)
      );
    }
  );
});

test('un error de configuración OAuth no se confunde con sesión expirada', async () => {
  await conFetch(
    async () =>
      new Response(JSON.stringify({ error: 'invalid_client' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    async () => {
      await assert.rejects(
        () => refrescarToken('refresh-1'),
        (err) => err.status === 502
      );
    }
  );
});

test('obtiene la identidad del usuario con Bearer token', async () => {
  let visto;
  await conFetch(
    async (url, opts) => {
      visto = { url, opts };
      return new Response(
        JSON.stringify({
          user: { id: 'u1', name: 'Ana', emailAddress: 'ana@example.com' },
          acl: {},
        }),
        { status: 200 }
      );
    },
    async () => {
      const datos = await obtenerUsuarioActual('access-1');
      assert.equal(datos.user.id, 'u1');
    }
  );

  assert.equal(visto.url, 'https://crm.example.com/api/v1/App/user');
  assert.equal(visto.opts.headers.Authorization, 'Bearer access-1');
});

test('revocarToken devuelve true si Espo responde 2xx', async () => {
  await conFetch(
    async () => new Response('', { status: 200 }),
    async () => {
      assert.equal(await revocarToken('refresh-1'), true);
    }
  );
});

test('revocarToken no lanza si la red falla', async () => {
  await conFetch(
    async () => {
      throw new Error('sin red');
    },
    async () => {
      assert.equal(await revocarToken('refresh-1'), false);
    }
  );
});

test('cifra y descifra tokens con AES-256-GCM', () => {
  const cifrado = cifrar('token-secreto');
  assert.match(cifrado, /^v1\./);
  assert.notEqual(cifrado, 'token-secreto');
  assert.equal(descifrar(cifrado), 'token-secreto');
  assert.equal(descifrar(cifrar(null)), null);
});

test('rechaza un token cifrado manipulado', () => {
  const cifrado = cifrar('token-secreto');
  const partes = cifrado.split('.');
  const ultimo = partes[3];
  partes[3] = (ultimo[0] === 'A' ? 'B' : 'A') + ultimo.slice(1);
  assert.throws(() => descifrar(partes.join('.')));
});

test('hash es determinista y aleatorio no se repite', () => {
  assert.equal(hash('abc'), hash('abc'));
  assert.notEqual(hash('abc'), hash('abd'));
  assert.notEqual(aleatorio(16), aleatorio(16));
});

test('igualSeguro compara en tiempo constante', () => {
  assert.equal(igualSeguro('abc', 'abc'), true);
  assert.equal(igualSeguro('abc', 'abd'), false);
  assert.equal(igualSeguro('abc', 'abcd'), false);
});

test('parsea y serializa cookies HttpOnly', () => {
  assert.deepEqual(parseCookies('a=x%20y; b=2; vacia='), { a: 'x y', b: '2', vacia: '' });
  const cookie = serializarCookie('a', 'x y', { maxAge: 60, path: '/' });
  assert.equal(cookie, 'a=x%20y; Path=/; HttpOnly; SameSite=Lax; Max-Age=60');
  const borrada = serializarCookie('a', '', { maxAge: 0, path: '/' });
  assert.match(borrada, /Max-Age=0/);
  assert.match(borrada, /Expires=Thu, 01 Jan 1970/);
});

test('modoOauth respeta AUTH_MODE', () => {
  const original = process.env.AUTH_MODE;
  try {
    process.env.AUTH_MODE = 'oauth';
    assert.equal(modoOauth(), true);
    process.env.AUTH_MODE = 'local';
    assert.equal(modoOauth(), false);
  } finally {
    if (original === undefined) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = original;
  }
});

test('lee el id de sesión solo de la cookie HttpOnly', () => {
  assert.equal(
    sesionIdDesdeRequest({ headers: { cookie: 'atrios_session=abc123; otra=1' } }),
    'abc123'
  );
  assert.equal(sesionIdDesdeRequest({ headers: {} }), null);
  assert.equal(sesionIdDesdeRequest({}), null);
});
