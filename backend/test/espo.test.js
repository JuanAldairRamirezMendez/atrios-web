import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapWorkOrder, serializarWhere } from '../src/lib/espo.js';

test('mapWorkOrder marca como sin fecha una orden con scheduledDate null', () => {
  const dto = mapWorkOrder({
    id: 'x1',
    scheduledDate: null,
    dateStart: '2026-12-05 14:00:00',
    status: 'Pending',
  });
  assert.equal(dto.fecha_programada, null);
  assert.equal(dto.fecha_local, null);
  assert.equal(dto.sin_fecha, true);
});

test('mapWorkOrder acepta una fecha sin hora (campo tipo date)', () => {
  const dto = mapWorkOrder({ id: 'x2', scheduledDate: '2026-12-07', status: 'Scheduled' });
  assert.equal(dto.fecha_programada, '2026-12-07T05:00:00.000Z');
  assert.equal(dto.fecha_local, '2026-12-07');
  assert.equal(dto.sin_fecha, false);
});

test('serializarWhere codifica filtros planos', () => {
  const p = new URLSearchParams();
  serializarWhere(p, [
    { type: 'equals', attribute: 'assignedUserId', value: 'u1' },
    { type: 'isNull', attribute: 'scheduledDate' },
  ]);
  assert.equal(p.get('where[0][type]'), 'equals');
  assert.equal(p.get('where[0][attribute]'), 'assignedUserId');
  assert.equal(p.get('where[0][value]'), 'u1');
  assert.equal(p.get('where[1][type]'), 'isNull');
  assert.equal(p.get('where[1][attribute]'), 'scheduledDate');
});

test('serializarWhere codifica condiciones anidadas', () => {
  const p = new URLSearchParams();
  serializarWhere(p, [
    {
      type: 'or',
      value: [
        { type: 'equals', attribute: 'a', value: '1' },
        { type: 'equals', attribute: 'b', value: '2' },
      ],
    },
  ]);
  assert.equal(p.get('where[0][type]'), 'or');
  assert.equal(p.get('where[0][value][0][type]'), 'equals');
  assert.equal(p.get('where[0][value][1][attribute]'), 'b');
  assert.equal(p.get('where[0][value][1][value]'), '2');
});
