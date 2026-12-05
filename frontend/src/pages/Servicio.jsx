import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import api from '../api';
import { db } from '../db';
import { cambiarEstadoLocal, encolarRegistro } from '../sync';
import { ESTADO_LABEL, TRANSICIONES, codigoServicio, fechaHora, fechaLarga, hace, hora, urlMapa } from '../util';
import Icon from '../components/Icon';
import { Badge, Button, PageHeading } from '../components/ui';
import { useToast } from '../components/toast';

const PASOS = [
  { estado: 'Pending', titulo: 'Pendiente', desc: 'Asignada, sin programar' },
  { estado: 'Scheduled', titulo: 'Programada', desc: 'Fecha y hora confirmadas' },
  { estado: 'InProgress', titulo: 'En proceso', desc: 'Trabajo en el sitio del cliente' },
  { estado: 'Completed', titulo: 'Completada', desc: 'Trabajo concluido y entregado' },
];

export default function Servicio() {
  const { id } = useParams(); // string: ID de EspoCRM o numérico local
  const navigate = useNavigate();
  const toast = useToast();

  const servicio = useLiveQuery(async () => (await db.servicios.get(id)) ?? null, [id]); // undefined = cargando, null = no existe
  const pendientesReg =
    useLiveQuery(
      () => db.cola.where('tipo').equals('registro').filter((it) => String(it.payload.servicioId) === id).toArray(),
      [id]
    ) ?? [];
  const [detalle, setDetalle] = useState({ registros: [], evidencias: [] });
  const [texto, setTexto] = useState('');

  const cargarDetalle = useCallback(async () => {
    try {
      const { data } = await api.get(`/servicios/${id}`);
      const d = { id, registros: data.registros ?? [], evidencias: data.evidencias ?? [] };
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

  const idx = PASOS.findIndex((p) => p.estado === servicio.estado);
  const cancelado = servicio.estado === 'Canceled';
  const fotos = detalle.evidencias.length;
  const siguientes = TRANSICIONES[servicio.estado] ?? [];

  async function cambiar(estado) {
    if (estado === 'Canceled' && !window.confirm('¿Cancelar este servicio? Esta acción no se puede deshacer.')) return;
    if (estado === 'Completed' && fotos === 0 && !window.confirm('No has subido evidencias. ¿Finalizar el servicio de todos modos?')) return;
    await cambiarEstadoLocal(servicio, estado);
    if (estado === 'Completed') navigate(`/servicio/${id}/finalizado`);
    else if (estado === 'Canceled') navigate('/agenda');
    else toast('Estado actualizado correctamente.');
  }

  async function guardarNotas() {
    const t = texto.trim();
    if (!t) return;
    await encolarRegistro(id, t);
    setTexto('');
    if (navigator.onLine) toast('Notas guardadas correctamente.');
    else toast('Se enviarán automáticamente cuando vuelva la conexión.', 'warn');
  }

  async function reportarIncidencia() {
    const detalle = window.prompt('Describe la incidencia (se enviará al administrador):');
    if (!detalle?.trim()) return;
    await encolarRegistro(id, `[INCIDENCIA] ${detalle.trim()}`);
    if (navigator.onLine) toast('Incidencia reportada al administrador.');
    else toast('Se enviará cuando vuelva la conexión.', 'warn');
  }

  const notas = [
    ...pendientesReg.map((it) => ({ key: it.id, detalle: it.payload.detalle, creado_en: it.payload.creado_en, pendiente: true })),
    ...detalle.registros.map((r) => ({ key: `s${r.id}`, detalle: r.detalle, creado_en: r.creado_en, pendiente: false })),
  ].sort((a, b) => new Date(b.creado_en) - new Date(a.creado_en));

  return (
    <>
      <PageHeading eyebrow={`Mis asignaciones / ${ESTADO_LABEL[servicio.estado] ?? servicio.estado}`} title={servicio.descripcion}>
        <Badge estado={servicio.estado} />
      </PageHeading>

      {servicio.updated_at && <p className="breadcrumb">Actualizado {hace(servicio.updated_at)}</p>}

      {cancelado && <p className="aviso warn">Este servicio fue cancelado y ya no se puede modificar.</p>}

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

      <section className="card order-card">
        <div className="card__header">
          <div>
            <h2>Datos de la orden</h2>
            <p>Información sincronizada con EspoCRM.</p>
          </div>
          <small>{servicio.number ? `N° ${servicio.number}` : codigoServicio(servicio)}</small>
        </div>
        <dl className="order-facts">
          <div>
            <dt>Contacto responsable</dt>
            <dd>{servicio.contacto_nombre ?? '—'}</dd>
          </div>
          <div>
            <dt>Teléfono</dt>
            <dd>{servicio.cliente_telefono ?? '—'}</dd>
          </div>
          <div>
            <dt>Oportunidad</dt>
            <dd>{servicio.oportunidad ?? '—'}</dd>
          </div>
          <div>
            <dt>Prioridad</dt>
            <dd>{servicio.prioridad ?? 'Normal'}</dd>
          </div>
        </dl>
        {servicio.descripcion_trabajo && <p className="order-desc">{servicio.descripcion_trabajo}</p>}
      </section>

      <div className="tech-progress-grid">
        <section className="card checklist">
          <div className="card__header">
            <div>
              <h2>Progreso del servicio</h2>
              <p>Avanza el estado a medida que realizas el trabajo.</p>
            </div>
            <strong>{cancelado ? 'Cancelado' : `${Math.max(idx + 1, 0)}/${PASOS.length}`}</strong>
          </div>
          <div className="progress-line">
            <i style={{ width: `${cancelado || idx < 0 ? 0 : ((idx + 1) / PASOS.length) * 100}%` }} />
          </div>

          {PASOS.map((p, i) => {
            const estadoPaso = idx < 0 ? 'siguiente' : i < idx ? 'hecho' : i === idx ? (servicio.estado === 'Completed' ? 'hecho' : 'actual') : 'siguiente';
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
            {(servicio.estado === 'InProgress' || servicio.estado === 'Completed') && (
              <Button tone="secondary" icon="camera" onClick={() => navigate(`/servicio/${id}/evidencias`)}>
                {servicio.estado === 'Completed' ? 'Ver evidencias' : `Agregar evidencia${fotos > 0 ? ` (${fotos})` : ''}`}
              </Button>
            )}
            {siguientes.includes('Scheduled') && (
              <Button tone="secondary" onClick={() => cambiar('Scheduled')}>
                Programar
              </Button>
            )}
            {siguientes.includes('InProgress') && <Button onClick={() => cambiar('InProgress')}>Iniciar servicio</Button>}
            {siguientes.includes('Completed') && (
              <Button tone="danger" onClick={() => cambiar('Completed')}>
                Finalizar servicio
              </Button>
            )}
            {siguientes.includes('Canceled') && (
              <Button tone="ghost" onClick={() => cambiar('Canceled')}>
                Cancelar servicio
              </Button>
            )}
            {!cancelado && servicio.estado !== 'Completed' && (
              <Button tone="ghost" onClick={reportarIncidencia}>
                Reportar incidencia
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
