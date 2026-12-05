import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { cerrarSesion, getTecnico } from '../auth';
import { iniciarSync } from '../sync';
import { iniciales } from '../util';
import Icon from './Icon';
import { Logo } from './ui';
import EstadoConexion from './EstadoConexion';
import { ToastProvider } from './toast';

export default function Layout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const tecnico = getTecnico();
  const [menu, setMenu] = useState(false);

  useEffect(() => iniciarSync(), []);
  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  function salir() {
    cerrarSesion();
    navigate('/login', { replace: true });
  }

  return (
    <ToastProvider>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="sidebar__logo">
            <Logo />
          </div>
          <nav>
            <p className="nav-label">VISTA DE TÉCNICO</p>
            <button className="active" onClick={() => navigate('/agenda')} title="Mis asignaciones">
              <Icon name="calendar" />
              <span>Mis asignaciones</span>
              <i />
            </button>
          </nav>
        </aside>

        <header className="topbar">
          <div className="topbar__brand">
            <Logo />
          </div>
          <EstadoConexion />
          <div className="topbar__right">
            <button className="profile" onClick={() => setMenu(!menu)} aria-expanded={menu}>
              <span className="avatar">{iniciales(tecnico?.nombre)}</span>
              <span className="profile__copy">
                <strong>{tecnico?.nombre}</strong>
                <small>Técnico de campo</small>
              </span>
              <Icon name="chevron" size={15} />
            </button>
            {menu && (
              <div className="profile-menu">
                <button onClick={salir}>
                  <Icon name="logout" size={17} />
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </ToastProvider>
  );
}
