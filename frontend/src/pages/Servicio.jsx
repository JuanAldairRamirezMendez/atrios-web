import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import api from '../api';
import { db } from '../db';
import { cambiarEstadoLocal, encolarRegistro } from '../sync';
import { ESTADOS, ESTADO_LABEL, fechaHora, fechaLarga, hora, urlMapa } from '../util';
import Icon from '../components/Icon';
import { Badge, Button, PageHeading } from '../components/ui';
import { useToast } from '../components/toast';

const PASOS = [
  { estado: 'pendiente', titulo: 'Servicio asignado', desc: 'Programado, aún no inicias la atención' },
  { estado: 'en_proceso', titulo: 'Atención en curso', desc: 'Trabajo en el sitio del cliente' },
  { estado: 'finalizado', titulo: 'Servicio finalizado', desc: 'Trabajo concluido y entregado' },
];

export default function Servicio() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const toast = useToast();

  const servicio = useLiveQuery(async () => (await db.servicios.get(id)) ?? null, [id]); // undefined = cargando, null = no existe
  const pendientesReg =
    useLiveQuery(
      () => db.cola.where('tipo').equals('registro').filter((it) => Number(it.payload.servicioId) === id).toArray(),
      [id]
    ) ?? [];
  const [detalle, setDetalle] = useState({ registros: [], evidencias: [] });
  const [texto, setTexto] = useState('');

  const cargarDetalle = useCallback(async () => {
    try {
      const { data } = await api.get(`/servicios/${id}`);
      const d = { id, registros: data.registros, evidencias: data.evidencias };
      await db.detalles.put(d);
      setDetalle(d);
    } catch {
      const d = await db.detalles.get(id); // sin red: lo último que se guardó
      if (d) setDetalle(d);
    }
  }, [id]);

  useEffect(() => {
    cargarDetalle();
    window.addEventListener('online', cargarDetalle);
    window.addEventListener('sync-done', cargarDetalle);
    return () => {
      window.removeEventListener('online', cargarDetalle);
      window.removeEventListener('sync-done', cargarDetalle);
    };
  }, [cargarDetalle]);

  if (servicio === undefined) return <p className="nota-carga">Cargando…</p>;
  if (servicio === null) {
    return (
      <>
        <PageHeading eyebrow="Mis asignaciones" title="Servicio no encontrado" description="Este servicio no está guardado en tu dispositivo." />
        <Button tone="secondary" onClick={() => navigate('/agenda')}>
          Volver a mis asignaciones
        </Button>
      </>
    );
  }

  const idx = ESTADOS.indexOf(servicio.estado);
  const fotos = detalle.evidencias.length;

  async function cambiar(estado) {
    await cambiarEstadoLocal(servicio, estado);
    if (estado === 'finalizado') navigate(`/servicio/${id}/finalizado`);
  }

  async function guardarNotas() {
    const t = texto.trim();
    if (!t) return;
    await encolarRegistro(id, t);
    setTexto('');
    if (navigator.onLine) toast('Notas guardadas correctamente.');
    else toast('Se enviarán automáticamente cuando vuelva la conexión.', 'warn');
  }

  const notas = [
    ...pendientesReg.map((it) => ({ key: it.id, detalle: it.payload.detalle, creado_en: it.payload.creado_en, pendiente: true })),
    ...detalle.registros.map((r) => ({ key: `s${r.id}`, detalle: r.detalle, creado_en: r.creado_en, pendiente: false })),
  ].sort((a, b) => new Date(b.creado_en) - new Date(a.creado_en));

  return (
    <>
      <PageHeading eyebrow={`Mis asignaciones / ${ESTADO_LABEL[servicio.estado]}`} title={servicio.descripcion}>
        <Badge estado={servicio.estado} />
      </PageHeading>

      <div className="tech-service-banner">
        <div>
          <span>
            <Icon name="users" />
          </span>
          <div>
            <small>CLIENTE</small>
            <strong>{servicio.cliente_nombre}</strong>
            <p>
              <Icon name="map" size={15} />
              {servicio.direccion}
            </p>
          </div>
        </div>
        <div>
          <small>PROGRAMADO</small>
          <strong>{hora(servicio.fecha_programada)} h</strong>
          <p className="capitalizar">{fechaLarga(servicio.fecha_programada)}</p>
        </div>
      </div>

      <div className="tech-links">
        <Button tone="secondary" icon="map" href={urlMapa(servicio)}>
          Cómo llegar
        </Button>
        {servicio.cliente_telefono && (
          <Button tone="secondary" icon="phone" href={`tel:${servicio.cliente_telefono}`}>
            Llamar al cliente
          </Button>
        )}
      </div>

      <div className="tech-progress-grid">
        <section className="card checklist">
          <div className="card__header">
            <div>
              <h2>Progreso del servicio</h2>
              <p>Avanza el estado a medida que realizas el trabajo.</p>
            </div>
            <strong>{idx + 1}/3</strong>
          </div>
          <div className="progress-line">
            <i style={{ width: `${((idx + 1) / 3) * 100}%` }} />
          </div>

          {PASOS.map((p, i) => {
            const estadoPaso = i < idx ? 'hecho' : i === idx ? (servicio.estado === 'finalizado' ? 'hecho' : 'actual') : 'siguiente';
            return (
              <div className={`paso paso--${estadoPaso}`} key={p.estado}>
                <span className="paso__marca">
                  <Icon name="check" size={16} />
                </span>
                <div>
                  <strong>{p.titulo}</strong>
                  <small>{p.desc}</small>
                </div>
              </div>
            );
          })}

          <div className="checklist__actions">
            {servicio.estado !== 'pendiente' && (
              <Button tone="secondary" icon="camera" onClick={() => navigate(`/servicio/${id}/evidencias`)}>
                Agregar evidencia{fotos > 0 ? ` (${fotos})` : ''}
              </Button>
            )}
            {servicio.estado === 'pendiente' && <Button onClick={() => cambiar('en_proceso')}>Iniciar servicio</Button>}
            {servicio.estado === 'en_proceso' && (
              <>
                <Button tone="ghost" onClick={() => cambiar('pendiente')}>
                  Volver a pendiente
                </Button>
                <Button tone="danger" onClick={() => cambiar('finalizado')}>
                  Finalizar servicio
                </Button>
              </>
            )}
            {servicio.estado === 'finalizado' && (
              <Button tone="secondary" onClick={() => cambiar('en_proceso')}>
                Reabrir servicio
              </Button>
            )}
          </div>
        </section>

        <aside className="card service-notes">
          <h3>Notas del servicio</h3>
          <textarea
            placeholder="Agrega observaciones sobre el trabajo realizado..."
            value={texto}
            maxLength={5000}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Notas del servicio"
          />
          <Button tone="secondary" onClick={guardarNotas} disabled={!texto.trim()}>
            Guardar notas
          </Button>

          {notas.length > 0 && (
            <ul className="notas">
              {notas.map((n) => (
                <li key={n.key}>
                  <small>
                    {fechaHora(n.creado_en)}
                    {n.pendiente && ' · ⏳ pendiente de envío'}
                  </small>
                  <p>{n.detalle}</p>
                </li>
              ))}
            </ul>
          )}

          <div>
            <Icon name="shield" />
            <p>
              <strong>Importante</strong>
              <br />
              Registra lo realizado y sube las fotos antes de finalizar el servicio.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
