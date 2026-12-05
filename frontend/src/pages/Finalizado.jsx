import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { getTecnico } from '../auth';
import { fechaCorta, hora } from '../util';
import Icon from '../components/Icon';
import { Button } from '../components/ui';

export default function Finalizado() {
  const { id } = useParams(); // string: ID de EspoCRM o numérico local
  const navigate = useNavigate();
  const tecnico = getTecnico();

  const servicio = useLiveQuery(async () => (await db.servicios.get(id)) ?? null, [id]);
  const sinEnviar =
    useLiveQuery(
      () => db.cola.where('tipo').equals('cambio_estado').filter((it) => String(it.payload.servicioId) === id).count(),
      [id]
    ) ?? 0;

  if (servicio === undefined) return null;
  if (servicio === null) return <Navigate to="/agenda" replace />;
  if (servicio.estado === 'Canceled') return <Navigate to="/agenda" replace />;
  if (servicio.estado !== 'Completed') return <Navigate to={`/servicio/${id}`} replace />;

  return (
    <div className="finished">
      <span className="finished__check">
        <Icon name="check" size={48} />
      </span>
      <h1>¡Servicio completado!</h1>
      <p>El servicio ha sido finalizado correctamente.</p>
      {sinEnviar > 0 && <p className="aviso warn">Se enviará al servidor cuando vuelva la conexión.</p>}

      <section className="card finished__summary">
        <div>
          <span>
            <Icon name="briefcase" />
          </span>
          <div>
            <small>RESUMEN</small>
            <strong>{servicio.descripcion}</strong>
            <p>{servicio.cliente_nombre}</p>
          </div>
        </div>
        <hr />
        <div className="finished__meta">
          <span>
            <small>FECHA</small>
            <strong>{fechaCorta(servicio.updated_at)}</strong>
          </span>
          <span>
            <small>HORA DE FINALIZACIÓN</small>
            <strong>{hora(servicio.updated_at)} h</strong>
          </span>
          <span>
            <small>TÉCNICO</small>
            <strong>{tecnico?.nombre}</strong>
          </span>
        </div>
      </section>

      <div className="finished__actions">
        <Button tone="secondary" onClick={() => navigate(`/servicio/${id}`)}>
          Ver resumen
        </Button>
        <Button onClick={() => navigate('/agenda')}>Volver a mis asignaciones</Button>
      </div>
    </div>
  );
}
