import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puedeTransicionar, normalizarEstado, TRANSICIONES } from '../src/lib/estados.js';
import { mapWorkOrder } from '../src/lib/espo.js';

test('permite el flujo normal Pending -> Scheduled -> InProgress -> Completed', () => {
  assert.equal(puedeTransicionar('Pending', 'Scheduled'), true);
  assert.equal(puedeTransicionar('Scheduled', 'InProgress'), true);
  assert.equal(puedeTransicionar('InProgress', 'Completed'), true);
});

test('permite iniciar directamente una orden urgente', () => {
  assert.equal(puedeTransicionar('Pending', 'InProgress'), true);
});

test('bloquea saltos y reaperturas', () => {
  assert.equal(puedeTransicionar('Pending', 'Completed'), false);
  assert.equal(puedeTransicionar('Scheduled', 'Completed'), false);
  assert.equal(puedeTransicionar('Completed', 'InProgress'), false);
  assert.equal(puedeTransicionar('Canceled', 'Pending'), false);
});

test('los estados terminales no tienen salida', () => {
  assert.deepEqual(TRANSICIONES.Completed, []);
  assert.deepEqual(TRANSICIONES.Canceled, []);
});

test('normaliza estados antiguos de la app', () => {
  assert.equal(normalizarEstado('pendiente'), 'Pending');
  assert.equal(normalizarEstado('en_proceso'), 'InProgress');
  assert.equal(normalizarEstado('finalizado'), 'Completed');
  assert.equal(normalizarEstado(null), 'Pending');
  assert.equal(normalizarEstado('Scheduled'), 'Scheduled');
});

test('mapWorkOrder produce el DTO que consume el frontend', () => {
  const dto = mapWorkOrder({
    id: 'abc123',
    name: 'Instalación de cámara',
    description: 'Instalar 2 cámaras',
    status: 'InProgress',
    // Campo real de la entidad WorkOrder personalizada de ATRIOS.
    scheduledDate: '2026-12-05 14:00:00',
    assignedUserId: 'u1',
    assignedUser: { name: 'Carlos' },
    account: { id: 'a1', name: 'Cliente SAC', phoneNumber: '999' },
    contact: { name: 'María' },
    opportunity: { name: 'Venta anual' },
  });

  assert.equal(dto.id, 'abc123');
  assert.equal(dto.descripcion, 'Instalación de cámara');
  assert.equal(dto.estado, 'InProgress');
  assert.equal(dto.cliente_nombre, 'Cliente SAC');
  assert.equal(dto.contacto_nombre, 'María');
  assert.equal(dto.oportunidad, 'Venta anual');
  assert.equal(dto.tecnico_nombre, 'Carlos');
  assert.equal(dto.cliente_telefono, '999');
  // Espo devuelve datetime UTC sin Z; el backend lo normaliza antes del frontend.
  assert.equal(dto.fecha_programada, '2026-12-05T14:00:00.000Z');
  assert.equal(dto.fecha_local, '2026-12-05');
  assert.equal(dto.sin_fecha, false);
});
