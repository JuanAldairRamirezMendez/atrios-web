import Icon from './Icon';
import { ESTADO_LABEL } from '../util';

export function Logo({ large = false }) {
  return (
    <div className={`logo ${large ? 'logo--large' : ''}`}>
      <span className="logo__mark">
        <Icon name="shield" size={large ? 38 : 27} />
      </span>
      <span>
        <strong>ATRIOS</strong>
        <small>SEGURIDAD ELECTRÓNICA</small>
      </span>
    </div>
  );
}

/** Botón del diseño. Con `href` se dibuja como enlace con el mismo aspecto. */
export function Button({ children, tone = 'primary', icon, disabled, onClick, type = 'button', className = '', href }) {
  const clases = `button button--${tone} ${className}`;
  const contenido = (
    <>
      {icon && <Icon name={icon} size={17} />}
      {children}
    </>
  );
  if (href) {
    return (
      <a className={clases} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
        {contenido}
      </a>
    );
  }
  return (
    <button type={type} className={clases} disabled={disabled} onClick={onClick}>
      {contenido}
    </button>
  );
}

/** Insignia de estado. `estado` usa los estados reales; `tono` + `label` sirven para otros casos. */
export function Badge({ estado, tono, label }) {
  const clase = tono ?? (estado === 'en_proceso' ? 'en-proceso' : estado);
  return (
    <span className={`badge badge--${clase}`}>
      <i />
      {label ?? ESTADO_LABEL[estado]}
    </span>
  );
}

export function PageHeading({ eyebrow, title, description, children }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="breadcrumb">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="page-heading__actions">{children}</div>}
    </div>
  );
}
