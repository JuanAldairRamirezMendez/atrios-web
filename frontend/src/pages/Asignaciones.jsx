import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import api from '../api';
import { db } from '../db';
import { getTecnico } from '../auth';
import { guardarAgenda, sincronizar } from '../sync';
import { codigoServicio, diaCorto, hora, hoyLocal, semanaActual } from '../util';
import Icon from '../components/Icon';
import { Badge, Button, PageHeading } from '../components/ui';

const TABS = ['Hoy', 'Esta semana', 'Completados'];

export default function Asignaciones() {
  const navigate = useNavigate();
  const tecnico = getTecnico();
  const hoy = hoyLocal();
  const { desde, hasta } = useMemo(() => semanaActual(), []);
  const [tab, setTab] = useState('Hoy');
  const [aviso, setAviso] = useState('');

  const semana = useLiveQuery(
    () => db.servicios.where('fecha').between(desde, hasta, true, true).sortBy('fecha_programada'),
    [desde, hasta]
  );

  const cargar = useCallback(async () => {
    try {
      const { data } = await api.get('/servicios', { params: { desde, hasta } });
      await guardarAgenda(desde, hasta, data.servicios);
      setAviso('');
    } catch (err) {
      const delServidor = err?.response?.data?.error;
      setAviso(delServidor || 'Sin conexión con el servidor. Mostrando la agenda guardada en tu dispositivo.');
    }
  }, [desde, hasta]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      await sincronizar().catch(() => {}); // primero se envía lo pendiente, luego se baja la agenda
      if (vivo) await cargar();
    })();
    const recargar = () => cargar();
    window.addEventListener('online', recargar);
    window.addEventListener('sync-done', recargar);
    return () => {
      vivo = false;
      window.removeEventListener('online', recargar);
      window.removeEventListener('sync-done', recargar);
    };
  }, [cargar]);

  if (semana === undefined) return <p className="nota-carga">Cargando…</p>;

  const deHoy = semana.filter((s) => s.fecha === hoy);
  const completados = semana.filter((s) => s.estado === 'Completed');
  const cuentas = { Hoy: deHoy.length, 'Esta semana': semana.length, Completados: completados.length };
  const visibles = tab === 'Hoy' ? deHoy : tab === 'Esta semana' ? semana : completados;

  const ahora = new Date();
  const activos = deHoy.filter((s) => s.estado !== 'Completed' && s.estado !== 'Canceled');
  const proximo =
    activos.find((s) => s.estado === 'InProgress') ??
    activos.find((s) => new Date(s.fecha_programada) >= ahora) ??
    activos[0];

  const primerNombre = tecnico?.nombre?.split(' ')[0] ?? '';
  const n = deHoy.length;

  return (
    <>
      <PageHeading
        eyebrow="Vista de técnico"
        title="Mis asignaciones"
        description={`Hola, ${primerNombre}. ${
          n === 0 ? 'No tienes servicios programados para hoy.' : `Tienes ${n} ${n === 1 ? 'servicio programado' : 'servicios programados'} para hoy.`
        }`}
      />

      {aviso && <p className="aviso warn">{aviso}</p>}

      <div className="tabs standalone" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t}
            <span>{cuentas[t]}</span>
          </button>
        ))}
      </div>

      <div className="assignment-layout">
        <div className="assignment-list">
          {visibles.length === 0 && (
            <p className="card vacio">
              {tab === 'Hoy' ? 'No tienes servicios programados para hoy.' : tab === 'Completados' ? 'Aún no hay servicios completados esta semana.' : 'No tienes servicios esta semana.'}
            </p>
          )}

          {visibles.map((s) => (
            <article className="card assignment" key={s.id}>
              <div className="assignment__time">
                <strong>{hora(s.fecha_programada)}</strong>
                <small>{s.fecha === hoy ? 'hoy' : diaCorto(s.fecha_programada)}</small>
              </div>
              <div className="assignment__body">
                <div>
                  <Badge estado={s.estado} />
                  <small>{codigoServicio(s)}</small>
                </div>
                <h3>{s.descripcion}</h3>
                <p>
                  <Icon name="users" size={16} />
                  {s.cliente_nombre}
                </p>
                <p>
                  <Icon name="map" size={16} />
                  {s.direccion}
                </p>
              </div>
              <Button tone={s.estado === 'InProgress' ? 'primary' : 'secondary'} onClick={() => navigate(`/servicio/${s.id}`)}>
                {s.estado === 'InProgress' ? 'Continuar servicio' : 'Ver detalle'}
                <Icon name="chevron" size={16} />
              </Button>
            </article>
          ))}
        </div>

        <aside className="card day-summary">
          <h3>Resumen de hoy</h3>
          <div>
            <span>
              <b>{deHoy.length}</b>Asignados
            </span>
            <span>
              <b>{deHoy.filter((s) => s.estado === 'InProgress').length}</b>En proceso
            </span>
            <span>
              <b>{deHoy.filter((s) => s.estado === 'Completed').length}</b>Completados
            </span>
          </div>
          <hr />
          <h4>Próximo servicio</h4>
          {proximo ? (
            <>
              <p>
                <Icon name="clock" size={16} />
                {hora(proximo.fecha_programada)} h
              </p>
              <strong>{proximo.descripcion}</strong>
              <small>{proximo.cliente_nombre}</small>
            </>
          ) : (
            <small>No tienes servicios pendientes por hoy.</small>
          )}
        </aside>
      </div>
    </>
  );
}
