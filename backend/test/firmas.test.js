import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firmar, verificar } from '../src/lib/firmas.js';

process.env.JWT_SECRET = 'secreto-de-prueba';

test('firma y verifica un adjunto', () => {
  const { exp, sig } = firmar('adjunto-1', 60);
  assert.equal(verificar('adjunto-1', exp, sig), true);
});

test('rechaza un id distinto', () => {
  const { exp, sig } = firmar('adjunto-1', 60);
  assert.equal(verificar('adjunto-2', exp, sig), false);
});

test('rechaza una firma manipulada', () => {
  const { exp, sig } = firmar('adjunto-1', 60);
  assert.equal(verificar('adjunto-1', exp, `${sig}x`), false);
});

test('rechaza un enlace expirado', () => {
  const { exp, sig } = firmar('adjunto-1', -1);
  assert.equal(verificar('adjunto-1', exp, sig), false);
});
