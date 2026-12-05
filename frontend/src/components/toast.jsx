import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Icon from './Icon';

const Ctx = createContext(() => {});

/** const toast = useToast(); toast('Mensaje'); toast('Mensaje', 'warn'); */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const timer = useRef();

  const mostrar = useCallback((texto, tipo = 'ok') => {
    clearTimeout(timer.current);
    setT({ texto, tipo });
    timer.current = setTimeout(() => setT(null), 4000);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Ctx.Provider value={mostrar}>
      {children}
      {t && (
        <div className={`toast toast--${t.tipo}`} role="status">
          <span>
            <Icon name="check" size={16} />
          </span>
          <div>
            <strong>{t.tipo === 'ok' ? 'Operación exitosa' : 'Guardado sin conexión'}</strong>
            <p>{t.texto}</p>
          </div>
          <button onClick={() => setT(null)} aria-label="Cerrar aviso">
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}
