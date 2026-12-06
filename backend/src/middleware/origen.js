/**
 * Defensa CSRF adicional para peticiones mutantes.
 *
 * La cookie de sesión es SameSite=Lax, que ya bloquea POST cross-site en
 * navegadores modernos. Además, si el navegador envía `Origin`, debe estar
 * en la lista permitida (APP_BASE_URL y CORS_ORIGIN).
 */
export function verificarOrigen(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origen = req.headers.origin;
  if (!origen) return next();

  // El propio host siempre es válido (mismo origen, detrás de proxy).
  const propio = `${req.protocol}://${req.get('host')}`;
  if (origen.replace(/\/+$/, '') === propio.replace(/\/+$/, '')) return next();

  const permitidos = [process.env.APP_BASE_URL, ...(process.env.CORS_ORIGIN || '').split(',')]
    .filter(Boolean)
    .map((s) => s.trim().replace(/\/+$/, ''));

  // Sin configuración explícita no se puede validar; se deja pasar y la
  // protección efectiva queda en SameSite.
  if (permitidos.length === 0) return next();

  if (permitidos.includes(origen.replace(/\/+$/, ''))) return next();
  return res.status(403).json({ error: 'Origen no permitido' });
}
