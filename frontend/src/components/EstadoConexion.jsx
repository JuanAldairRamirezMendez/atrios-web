import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { useOnline } from '../hooks';
import { sincronizar } from '../sync';

/** Indicador de conexión y de acciones pendientes de envío. */
export default function EstadoConexion() {
  const online = useOnline();
  const pendientes = useLiveQuery(() => db.cola.count(), []) ?? 0;
  const [enviando, setEnviando] = useState(false);

  async function ahora() {
    setEnviando(true);
    try {
      await sincronizar();
    } finally {
      setEnviando(false);
    }
  }

  const texto = `${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`;

  if (!online) {
    return (
      <span className="conexion-pill offline" role="status">
        Sin conexión{pendientes > 0 ? ` · ${texto}` : ''}
      </span>
    );
  }
  if (pendientes > 0) {
    return (
      <button className="conexion-pill pendiente" onClick={ahora} disabled={enviando} title="Enviar ahora">
        {enviando ? 'Enviando…' : `${texto} · Sincronizar`}
      </button>
    );
  }
  return (
    <span className="conexion-pill ok" role="status">
      En línea
    </span>
  );
}
