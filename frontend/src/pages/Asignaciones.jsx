import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import api from '../api';
import { db } from '../db';
import { getTecnico } from '../auth';
import { guardarAgenda, sincronizar } from '../sync';
import { codigoServicio, diaCorto, fechaCortaDia, hora, hoyLocal, semanaDe } from '../util';
import Icon from '../components/Icon';
import { Badge, Button, PageHeading } from '../components/ui';

const TABS = ['Hoy', 'Esta semana', 'Sin programar', 'Completados'];

export default function Asignaciones() {
  const navigate = useNavigate();
  const tecnico = getTecnico();
  const hoy = hoyLocal();
  const [offset, setOffset] = useState(0);
  const { desde, hasta } = useMemo(() => semanaDe(hoy, offset), [hoy, offset]);
  const [tab, setTab] = useState('Hoy');
  const [aviso, setAviso] = useState('');

  const datos = useLiveQuery(
    async () => {
      const semana = await db.servicios
        .where('fecha')
        .between(desde, hasta, true, true)
        .sortBy('fecha_programada');
      // Las órdenes sin fecha no están en el índice `fecha`; se leen aparte.
      const sinFecha = await db.servicios.filter((s) => !s.fecha).toArray();
      return { semana, sinFecha };
    },
    [desde, hasta]
  );

  const cargar = useCallback(async () => {
    try {
      const { data } = await api.get('/servicios', {
        params: { desde, hasta, incluirSinFecha: 1 },
      });
      await guardarAgenda(desde, hasta, data.servicios);
      setAviso('');
    } catch (err) {
      const delServidor = err?.response?.data?.error;
      setAviso(
        delServidor ||
          'Sin conexión con el servidor. Mostrando la agenda guardada en tu dispositivo.'
      );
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

  if (datos === undefined) return <p className="nota-carga">Cargando…</p>;

  const { semana, sinFecha } = datos;
  const deHoy = semana.filter((s) => s.fecha === hoy);
  const completados = semana.filter((s) => s.estado === 'Completed');
  const cuentas = {
    Hoy: deHoy.length,
    'Esta semana': semana.length,
    'Sin programar': sinFecha.length,
    Completados: completados.length,
  };
  const visibles =
    tab === 'Hoy'
      ? deHoy
      : tab === 'Esta semana'
        ? semana
        : tab === 'Sin programar'
          ? sinFecha
          : completados;

  const ahora = new Date();
  const activos = deHoy.filter((s) => s.estado !== 'Completed' && s.estado !== 'Canceled');
  const proximo =
    activos.find((s) => s.estado === 'InProgress') ??
    activos.find((s) => new Date(s.fecha_programada) >= ahora) ??
    activos[0];

  const primerNombre = tecnico?.nombre?.split(' ')[0] ?? '';
  const n = deHoy.length;

  // Al cambiar de semana se muestra la lista completa de esa semana;
  // la pestaña \"Hoy\" solo tiene sentido en la semana actual.
  const cambiarSemana = (delta) => {
    setOffset((o) => o + delta);
    setTab(delta === 0 ? 'Hoy' : 'Esta semana');
  };

  const descripcion =
    offset === 0
      ? `Hola, ${primerNombre}. ${
          n === 0
            ? 'No tienes servicios programados para hoy.'
            : `Tienes ${n} ${n === 1 ? 'servicio programado' : 'servicios programados'} para hoy.`
        }`
      : `Semana del ${fechaCortaDia(desde)} al ${fechaCortaDia(hasta)}. ${
          semana.length === 0
            ? 'No tienes servicios programados.'
            : `${semana.length} ${semana.length === 1 ? 'servicio programado' : 'servicios programados'}.`
        }`;

  const vacio =
    tab === 'Hoy'
      ? 'No tienes servicios programados para hoy.'
      : tab === 'Sin programar'
        ? 'No tienes órdenes sin fecha programada.'
        : tab === 'Completados'
          ? 'Aún no hay servicios completados esta semana.'
          : 'No tienes servicios esta semana.';

  return (
    <>
      <PageHeading
        eyebrow="Vista de técnico"
        title="Mis asignaciones"
        description={descripcion}
      />

      {aviso && <p className="aviso warn">{aviso}</p>}

      <div className="week-nav">
        <Button tone="secondary" onClick={() => cambiarSemana(-1)}>
          ‹ Anterior
        </Button>
        <span className="week-nav__label">
          {fechaCortaDia(desde)} – {fechaCortaDia(hasta)}
        </span>
        <Button tone="secondary" onClick={() => cambiarSemana(1)}>
          Siguiente ›
        </Button>
        {offset !== 0 && (
          <Button tone="secondary" onClick={() => cambiarSemana(0)}>
            Hoy
          </Button>
        )}
      </div>

      <div className="tabs standalone" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'active' : ''}
            onClick={() => setTab(t)}
          >
            {t}
            <span>{cuentas[t]}</span>
          </button>
        ))}
      </div>

      <div className="assignment-layout">
        <div className="assignment-list">
          {visibles.length === 0 && <p className="card vacio">{vacio}</p>}

          {visibles.map((s) => (
            <article className="card assignment" key={s.id}>
              <div className="assignment__time">
                <strong>{s.fecha_programada ? hora(s.fecha_programada) : '—'}</strong>
                <small>
                  {s.fecha_programada
                    ? s.fecha === hoy
                      ? 'hoy'
                      : diaCorto(s.fecha_programada)
                    : 'Sin programar'}
                </small>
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
              <Button
                tone={s.estado === 'InProgress' ? 'primary' : 'secondary'}
                onClick={() => navigate(`/servicio/${s.id}`)}
              >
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
