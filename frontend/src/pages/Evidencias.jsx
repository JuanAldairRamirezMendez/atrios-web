import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import api from '../api';
import { db } from '../db';
import { comprimirImagen } from '../imagen';
import { encolarEvidencia, sincronizar } from '../sync';
import { fechaHora, uuid } from '../util';
import Icon from '../components/Icon';
import { Badge, Button, PageHeading } from '../components/ui';
import { useToast } from '../components/toast';

const MAX_POR_LOTE = 10;

/** URL temporal para mostrar una foto guardada en IndexedDB. */
function useBlobUrl(id) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let vivo = true;
    let u = null;
    db.fotos.get(id).then((f) => {
      if (f && vivo) {
        u = URL.createObjectURL(f.blob);
        setUrl(u);
      }
    });
    return () => {
      vivo = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  return url;
}

function Foto({ fondo, etiqueta, error, onQuitar, onReintentar }) {
  const estilo = fondo
    ? { backgroundImage: `url("${fondo}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : undefined;
  return (
    <div className="uploaded-photo" style={estilo}>
      <span>
        {etiqueta}
        {error && <em className="foto-error"> · {error}</em>}
      </span>
      {onQuitar && (
        <button type="button" onClick={onQuitar} aria-label="Quitar foto">
          <Icon name="x" size={16} />
        </button>
      )}
      {onReintentar && (
        <button type="button" className="reintentar" onClick={onReintentar}>
          Reintentar
        </button>
      )}
    </div>
  );
}

function FotoPendiente({ item, onReintentar, bloqueado }) {
  const url = useBlobUrl(item.id);
  return (
    <Foto
      fondo={url}
      etiqueta="⏳ En espera"
      error={item.error}
      onReintentar={bloqueado ? undefined : () => onReintentar(item.id)}
    />
  );
}

export default function Evidencias() {
  const { id } = useParams(); // string: ID de EspoCRM o numérico local
  const navigate = useNavigate();
  const toast = useToast();

  const servicio = useLiveQuery(async () => (await db.servicios.get(id)) ?? null, [id]);
  const pendientes =
    useLiveQuery(
      () => db.cola.where('tipo').equals('evidencia').filter((it) => String(it.payload.servicioId) === id).toArray(),
      [id]
    ) ?? [];

  const [subidas, setSubidas] = useState([]);
  const [nuevas, setNuevas] = useState([]); // { id, blob, url, filename, nota }
  const [fase, setFase] = useState('idle'); // idle | preparando | subiendo
  const [progreso, setProgreso] = useState(0);
  const [msg, setMsg] = useState(null); // { tipo: 'warn' | 'error', texto }
  const inputGaleria = useRef(null);
  const inputCamara = useRef(null);

  // Para liberar las vistas previas al salir de la pantalla
  const nuevasRef = useRef([]);
  nuevasRef.current = nuevas;
  useEffect(() => () => nuevasRef.current.forEach((n) => URL.revokeObjectURL(n.url)), []);

  const cargarSubidas = useCallback(async () => {
    try {
      const { data } = await api.get(`/servicios/${id}`);
      setSubidas(data.evidencias ?? []);
      await db.detalles.put({ id, registros: data.registros ?? [], evidencias: data.evidencias ?? [] });
    } catch {
      const d = await db.detalles.get(id);
      if (d) setSubidas(d.evidencias ?? []);
    }
  }, [id]);

  useEffect(() => {
    cargarSubidas();
    window.addEventListener('online', cargarSubidas);
    window.addEventListener('sync-done', cargarSubidas);
    return () => {
      window.removeEventListener('online', cargarSubidas);
      window.removeEventListener('sync-done', cargarSubidas);
    };
  }, [cargarSubidas]);

  if (servicio === undefined) return <p className="nota-carga">Cargando…</p>;
  if (servicio === null) return <Navigate to="/agenda" replace />;

  const ocupado = fase !== 'idle';
  const soloLectura = servicio.estado === 'Completed' || servicio.estado === 'Canceled';

  async function agregar(archivos) {
    if (soloLectura) return;
    const imagenes = archivos.filter((f) => f.type.startsWith('image/'));
    if (imagenes.length === 0) {
      setMsg({ tipo: 'error', texto: 'Selecciona archivos de imagen (JPG o PNG).' });
      return;
    }
    setMsg(null);
    setFase('preparando');
    const listas = [];
    for (const f of imagenes) {
      if (nuevasRef.current.length + listas.length >= MAX_POR_LOTE) {
        setMsg({ tipo: 'warn', texto: `Puedes guardar hasta ${MAX_POR_LOTE} fotos a la vez.` });
        break;
      }
      try {
        if (f.size > 25 * 1024 * 1024) throw new Error(`"${f.name}" pesa demasiado (máx. 25 MB).`);
        const blob = await comprimirImagen(f);
        listas.push({ id: uuid(), blob, url: URL.createObjectURL(blob), filename: f.name, nota: '' });
      } catch (err) {
        setMsg({ tipo: 'error', texto: err.message });
      }
    }
    setNuevas((prev) => [...prev, ...listas]);
    setFase('idle');
  }

  function alElegir(e) {
    const archivos = e.target.files ? [...e.target.files] : []; // copiar antes de limpiar el input
    e.target.value = '';
    agregar(archivos);
  }

  function quitar(n) {
    URL.revokeObjectURL(n.url);
    setNuevas((prev) => prev.filter((x) => x.id !== n.id));
  }

  function setNota(fotoId, nota) {
    setNuevas((prev) => prev.map((x) => (x.id === fotoId ? { ...x, nota } : x)));
  }

  /**
   * Sube y evalúa el resultado. El éxito solo se anuncia cuando cada foto
   * llegó al backend (EspoCRM Attachment o Supabase) y la acción ya no está en la cola.
   */
  async function subirYEvaluar(ids) {
    const avance = {};
    setProgreso(0);
    setFase('subiendo');
    await sincronizar({
      onProgress: (idItem, p) => {
        if (!ids.includes(idItem)) return;
        avance[idItem] = p;
        setProgreso(Math.round(ids.reduce((a, k) => a + (avance[k] ?? 0), 0) / ids.length));
      },
    });
    setFase('idle');

    const restantes = (await Promise.all(ids.map((k) => db.cola.get(k)))).filter(Boolean);
    if (restantes.length === 0) {
      toast('Fotos guardadas correctamente.');
      navigate(`/servicio/${id}`);
    } else if (!navigator.onLine) {
      setMsg({ tipo: 'warn', texto: 'Sin conexión: las fotos quedaron guardadas en tu dispositivo y se subirán solas al reconectar.' });
    } else {
      const motivo = restantes[0].error ? `: ${restantes[0].error}` : '';
      setMsg({ tipo: 'error', texto: `No se pudieron subir ${restantes.length} ${restantes.length === 1 ? 'foto' : 'fotos'}${motivo}.` });
    }
  }

  async function guardar() {
    if (nuevas.length === 0 || ocupado) return;
    const lote = nuevas;
    setMsg(null);
    setFase('subiendo');
    for (const n of lote) {
      await encolarEvidencia(servicio, n.blob, n.id, {
        filename: n.filename,
        nota: n.nota.trim() || undefined,
      }); // primero a IndexedDB: no se pierde nada
    }
    lote.forEach((n) => URL.revokeObjectURL(n.url));
    setNuevas([]);
    await subirYEvaluar(lote.map((n) => n.id));
  }

  const total = nuevas.length + pendientes.length + subidas.length;
  const estadoInsignia =
    nuevas.length > 0
      ? { tono: 'pendiente', label: 'Sin guardar' }
      : pendientes.length > 0
        ? { tono: 'en-proceso', label: 'Pendiente de envío' }
        : { tono: 'guardado', label: 'Guardado' };

  return (
    <>
      <PageHeading
        eyebrow={`Mis asignaciones / ${servicio.descripcion}`}
        title="Evidencia fotográfica"
        description="Toma fotos del trabajo realizado para respaldar el servicio."
      />

      <section className="card upload-card">
        {soloLectura && (
          <p className="aviso warn">El servicio está cerrado. Las evidencias se muestran en modo solo lectura.</p>
        )}

        {!soloLectura && (
          <>
            <input ref={inputGaleria} type="file" accept="image/*" multiple hidden onChange={alElegir} />
            <input ref={inputCamara} type="file" accept="image/*" capture="environment" hidden onChange={alElegir} />

            <div
              className="upload-zone"
              role="button"
              tabIndex={0}
              onClick={() => !ocupado && inputGaleria.current.click()}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !ocupado) {
                  e.preventDefault();
                  inputGaleria.current.click();
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!ocupado) agregar([...e.dataTransfer.files]);
              }}
            >
              <span>
                <Icon name="camera" size={28} />
              </span>
              <h3>{fase === 'preparando' ? 'Preparando fotos…' : 'Agregar fotos'}</h3>
              <p>Toca para elegir una foto o tomarla con la cámara, o arrastra imágenes aquí.</p>
              <small>Imágenes JPG o PNG · Se optimizan automáticamente antes de subir</small>
            </div>

            <div className="upload-camera">
              <Button tone="secondary" icon="camera" onClick={() => inputCamara.current.click()} disabled={ocupado}>
                Abrir cámara
              </Button>
            </div>
          </>
        )}

        {fase === 'subiendo' && (
          <div className="progreso" role="progressbar" aria-valuenow={progreso} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${progreso}%` }} />
            <span>Subiendo… {progreso}%</span>
          </div>
        )}

        {msg && (
          <p className={`aviso ${msg.tipo}`} role="alert">
            {msg.texto}
          </p>
        )}

        <div className="uploaded-title">
          <div>
            <h3>Fotos del servicio</h3>
            <p>
              {total} {total === 1 ? 'archivo adjunto' : 'archivos adjuntos'}
            </p>
          </div>
          <Badge tono={estadoInsignia.tono} label={estadoInsignia.label} />
        </div>

        {total === 0 ? (
          <p className="nota-vacia">Aún no hay fotos para este servicio.</p>
        ) : (
          <div className="uploaded-grid">
            {nuevas.map((n) => (
              <div className="nueva-foto" key={n.id}>
                <Foto fondo={n.url} etiqueta="Nueva" onQuitar={ocupado ? undefined : () => quitar(n)} />
                <input
                  type="text"
                  className="foto-nota"
                  placeholder="Observación (opcional)"
                  value={n.nota}
                  maxLength={1000}
                  disabled={ocupado}
                  onChange={(e) => setNota(n.id, e.target.value)}
                  aria-label="Observación de la foto"
                />
              </div>
            ))}
            {pendientes.map((it) => (
              <FotoPendiente key={it.id} item={it} bloqueado={ocupado || !navigator.onLine} onReintentar={(k) => subirYEvaluar([k])} />
            ))}
            {subidas.map((ev) => (
              <Foto
                key={ev.id}
                fondo={ev.url}
                etiqueta={`✔ ${fechaHora(ev.subido_en)}${ev.subido_por ? ` · ${ev.subido_por}` : ''}`}
              />
            ))}
          </div>
        )}

        <div className="upload-actions">
          <Button tone="secondary" onClick={() => navigate(`/servicio/${id}`)} disabled={ocupado}>
            Volver
          </Button>
          {!soloLectura && (
            <Button icon="upload" onClick={guardar} disabled={nuevas.length === 0 || ocupado}>
              {nuevas.length > 1 ? `Guardar ${nuevas.length} fotos` : 'Guardar fotos'}
            </Button>
          )}
        </div>
      </section>
    </>
  );
}
