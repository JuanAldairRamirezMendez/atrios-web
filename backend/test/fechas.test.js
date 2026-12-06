import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarFechaEspo,
  fechaLima,
  espoDateTime,
} from '../src/lib/fechas.js';

test('normaliza un datetime de Espo (UTC sin Z) a ISO con Z', () => {
  assert.equal(
    normalizarFechaEspo('2026-12-07 12:00:00'),
    '2026-12-07T12:00:00.000Z'
  );
});

test('respeta un ISO con offset explícito', () => {
  assert.equal(
    normalizarFechaEspo('2026-12-07T12:00:00-05:00'),
    '2026-12-07T17:00:00.000Z'
  );
});

test('ancla una fecha sin hora a medianoche de Lima', () => {
  assert.equal(
    normalizarFechaEspo('2026-12-07'),
    '2026-12-07T05:00:00.000Z'
  );
});

test('convierte a fecha calendario de Lima', () => {
  // 02:00 UTC del 8 de diciembre = 21:00 del 7 de diciembre en Lima.
  assert.equal(fechaLima('2026-12-08T02:00:00.000Z'), '2026-12-07');
  assert.equal(fechaLima('2026-12-07T05:00:00.000Z'), '2026-12-07');
});

test('devuelve null para valores vacíos o inválidos', () => {
  assert.equal(normalizarFechaEspo(null), null);
  assert.equal(normalizarFechaEspo(''), null);
  assert.equal(normalizarFechaEspo('no-es-fecha'), null);
  assert.equal(fechaLima(null), null);
  assert.equal(fechaLima('no-es-fecha'), null);
});

test('formatea un Date al formato que espera Espo', () => {
  assert.equal(
    espoDateTime(new Date('2026-12-07T17:00:00.000Z')),
    '2026-12-07 17:00:00'
  );
});
