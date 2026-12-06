import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Contexto por petición. Se usa para propagar el access token OAuth del
 * técnico hasta el cliente de EspoCRM sin pasarlo como argumento por todas
 * las capas.
 *
 * Si no hay contexto, el cliente de EspoCRM usa la credencial de sistema
 * (API key o usuario/contraseña), como hasta ahora.
 */
const almacen = new AsyncLocalStorage();

export function conContexto(valores, fn) {
  return almacen.run(valores, fn);
}

export function contexto() {
  return almacen.getStore() ?? null;
}

/** Access token OAuth del usuario de la petición actual, si existe. */
export function tokenEspo() {
  return almacen.getStore()?.espoToken ?? null;
}
