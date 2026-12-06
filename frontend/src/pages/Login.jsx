import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../api';
import { getTecnico, iniciarSesion, marcarLogoutPendiente } from '../auth';
import Icon from '../components/Icon';
import { Button, Logo } from '../components/ui';

const ERRORES = {
  oauth_denegado: 'Cancelaste la autorización en EspoCRM. Inténtalo de nuevo.',
  oauth_state: 'La autorización expiró. Vuelve a iniciar sesión.',
  oauth_no_config: 'La integración con EspoCRM no está configurada.',
  oauth_fallo: 'No se pudo completar el inicio de sesión con EspoCRM.',
};

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ver, setVer] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(ERRORES[params.get('error')] || '');
  const [config, setConfig] = useState(null);

  useEffect(() => {
    let vivo = true;
    api
      .get('/auth/config')
      .then(({ data }) => vivo && setConfig(data))
      .catch(() => vivo && setConfig({ mode: 'local', oauthDisponible: false }));
    return () => {
      vivo = false;
    };
  }, []);

  if (getTecnico()) return <Navigate to="/agenda" replace />;

  async function enviar(e) {
    e.preventDefault();
    if (!email || !password) {
      setError('Ingresa tu correo electrónico y contraseña.');
      return;
    }
    setError('');
    setCargando(true);
    try {
      const { data } = await api.post('/auth/login', { email, password });
      await iniciarSesion(data.token, data.tecnico);
      navigate('/agenda', { replace: true });
    } catch (err) {
      if (err.response?.status === 401) setError('Correo o contraseña incorrectos.');
      else if (!err.response)
        setError('No hay conexión con el servidor. Para iniciar sesión necesitas internet.');
      else setError('No se pudo iniciar sesión. Intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  }

  const oauth = config?.mode === 'oauth';

  function entrarConEspo() {
    // Un login nuevo reemplaza la cookie anterior; no hay que cerrar la vieja.
    marcarLogoutPendiente(false);
    window.location.assign('/api/auth/oauth/start');
  }

  return (
    <main className="login">
      <section className="login__brand">
        <div className="login__glow" />
        <Logo large />
        <div className="login__message">
          <span className="eyebrow eyebrow--light">GESTIÓN INTELIGENTE</span>
          <h1>
            Seguridad que se
            <br />
            gestiona con confianza.
          </h1>
          <p>Consulta tu agenda, reporta el avance de cada servicio y sube evidencias desde cualquier lugar.</p>
        </div>
        <p className="login__copyright">© {new Date().getFullYear()} ATRIOS Seguridad Electrónica</p>
      </section>

      <section className="login__form-side">
        <div className="login-card">
          <div className="login-card__mobile-logo">
            <Logo />
          </div>
          <h2>Bienvenido</h2>
          <p>{oauth ? 'Inicia sesión con tu cuenta de EspoCRM' : 'Inicia sesión para continuar'}</p>

          {error && (
            <div className="form-error" role="alert">
              <span>!</span>
              {error}
            </div>
          )}

          {config === null && <p className="nota-carga">Comprobando…</p>}

          {oauth && (
            <>
              {config.oauthDisponible === false && (
                <div className="form-error" role="alert">
                  <span>!</span>
                  La integración con EspoCRM no está configurada. Contacta al administrador.
                </div>
              )}
              <Button
                onClick={entrarConEspo}
                className="login-card__submit"
                icon="shield"
              >
                Continuar con EspoCRM
              </Button>
              <p className="login-card__help">
                Usa el mismo correo y contraseña de EspoCRM. <b>No necesitas otra cuenta.</b>
              </p>
            </>
          )}

          {config?.mode === 'local' && (
            <form onSubmit={enviar} noValidate>
              <label className="field">
                <span>Correo electrónico</span>
                <div className="field__input">
                  <Icon name="mail" size={18} />
                  <input
                    type="email"
                    autoComplete="username"
                    placeholder="nombre@empresa.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </label>

              <label className="field">
                <span>Contraseña</span>
                <div className="field__input">
                  <Icon name="lock" size={18} />
                  <input
                    type={ver ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Ingresa tu contraseña"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setVer(!ver)}
                    aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    <Icon name="eye" size={18} />
                  </button>
                </div>
              </label>

              <Button type="submit" className="login-card__submit" disabled={cargando}>
                {cargando ? (
                  <>
                    <span className="spinner" />
                    Iniciando sesión...
                  </>
                ) : (
                  'Iniciar sesión'
                )}
              </Button>

              <p className="login-card__help">
                ¿No tienes cuenta? <b>Contacta al administrador</b>
              </p>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
