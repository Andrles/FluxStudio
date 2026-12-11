import { useEffect, useState, useRef } from "react";
import {
  Image,
  Search,
  Star,
  Download,
  FolderOpen,
  RefreshCw,
  Trash2,
  Pencil,
  Copy,
  Maximize2,
} from "lucide-react";
import { api, imageURL, saveImage, copyImage } from "../services/api";
import type { Job } from "../types";
import { Empty, IconButton } from "../components/ui";
export function Library({
  onReuse,
  onEdit,
  notify,
  revision,
  exportFormat,
}: {
  onReuse: (j: Job) => void;
  onEdit: (j: Job) => void;
  notify: (s: string) => void;
  revision: number;
  exportFormat: string;
}) {
  const [items, setItems] = useState<Job[]>([]),
    [query, setQuery] = useState(""),
    [favorite, setFavorite] = useState(false),
    [model, setModel] = useState(""),
    [resolution, setResolution] = useState(""),
    [order, setOrder] = useState("desc"),
    [size, setSize] = useState(210),
    [offset, setOffset] = useState(0),
    [more, setMore] = useState(false),
    [selected, setSelected] = useState<Job | null>(null),
    [context, setContext] = useState<{ job: Job; x: number; y: number } | null>(
      null,
    ),
    [reload, setReload] = useState(0),
    [loading, setLoading] = useState(true);
  const previewRef = useRef<HTMLDialogElement>(null);
  const contextRef = useRef<HTMLDivElement>(null);
  const contextSource = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!context) return;
    contextRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!contextRef.current?.contains(event.target as Node)) setContext(null);
    };
    window.addEventListener("pointerdown", dismiss);
    return () => window.removeEventListener("pointerdown", dismiss);
  }, [context]);
  useEffect(() => {
    if (selected && !previewRef.current?.open) previewRef.current?.showModal();
  }, [selected]);
  useEffect(() => {
    setOffset(0);
    setItems([]);
  }, [query, favorite, model, resolution, order]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api<Job[]>(
        `/gallery?${new URLSearchParams({ q: query, favorite: String(favorite), model, resolution, order, offset: String(offset), limit: "40" })}`,
      )
        .then((rows) => {
          if (alive) {
            setItems((old) => (offset ? [...old, ...rows] : rows));
            setMore(rows.length === 40);
          }
        })
        .catch((e) => {
          if (alive) notify(e.message);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, favorite, model, resolution, order, offset, reload, revision]);
  async function toggle(j: Job, preview = true) {
    try {
      const result = await api<Job>("/gallery/" + j.id, "PATCH", {
        favorite: !j.favorite,
      });
      setItems(items.map((i) => (i.id === j.id ? result : i)));
      if (preview) setSelected(result);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function remove(j: Job) {
    if (
      !confirm(
        "Удалить изображение и запись истории? Экспортированные копии сохранятся.",
      )
    )
      return;
    try {
      await api("/gallery/" + j.id, "DELETE");
      setSelected(null);
      setReload(reload + 1);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <main className="content-page library">
      <div className="page-heading">
        <div>
          <h1>Галерея</h1>
          <p>Ваша локальная коллекция</p>
        </div>
        <div className="thumbnail-size">
          <Image size={15} />
          <input
            aria-label="Размер миниатюр"
            type="range"
            min="150"
            max="340"
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </div>
      </div>
      <div className="gallery-filters">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Поиск по промптам"
            placeholder="Поиск по описанию"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          aria-pressed={favorite}
          className={favorite ? "selected" : ""}
          onClick={() => setFavorite(!favorite)}
        >
          <Star size={15} />
          Избранное
        </button>
        <select
          aria-label="Фильтр модели"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          <option value="">Все модели</option>
          <option value="6bit">6-bit</option>
          <option value="8bit">8-bit</option>
        </select>
        <select
          aria-label="Фильтр разрешения"
          value={resolution}
          onChange={(e) => setResolution(e.target.value)}
        >
          <option value="">Все размеры</option>
          <option value="768x768">768 × 768</option>
          <option value="1024x768">1024 × 768</option>
          <option value="768x1024">768 × 1024</option>
        </select>
        <select
          aria-label="Сортировка"
          value={order}
          onChange={(e) => setOrder(e.target.value)}
        >
          <option value="desc">Сначала новые</option>
          <option value="asc">Сначала старые</option>
        </select>
      </div>
      {!items.length ? (
        <Empty
          icon={<Image size={30} />}
          title={
            loading
              ? "Загрузка коллекции…"
              : query || favorite || model || resolution
                ? "Ничего не найдено"
                : "Здесь появятся ваши изображения"
          }
        >
          {query || favorite || model || resolution
            ? "Попробуйте изменить фильтры."
            : "Создайте первое изображение — оно автоматически сохранится здесь."}
        </Empty>
      ) : (
        <div
          className="gallery-grid"
          style={{
            gridTemplateColumns: `repeat(auto-fill,minmax(min(100%,${size}px),1fr))`,
          }}
        >
          {items.map((j) => (
            <button
              className="gallery-item"
              key={j.id}
              onClick={() => setSelected(j)}
              onContextMenu={(e) => {
                e.preventDefault();
                contextSource.current = e.currentTarget;
                setContext({
                  job: j,
                  x: Math.max(8, Math.min(e.clientX, window.innerWidth - 238)),
                  y: Math.max(8, Math.min(e.clientY, window.innerHeight - 322)),
                });
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "ContextMenu" ||
                  (e.shiftKey && e.key === "F10")
                ) {
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  contextSource.current = e.currentTarget;
                  setContext({
                    job: j,
                    x: Math.max(
                      8,
                      Math.min(rect.left, window.innerWidth - 238),
                    ),
                    y: Math.max(
                      8,
                      Math.min(rect.top + 32, window.innerHeight - 322),
                    ),
                  });
                }
              }}
            >
              <img
                src={imageURL(j.id, true)}
                alt={j.payload.prompt}
                loading="lazy"
              />
              <span className="gallery-caption">
                <span>{j.payload.prompt}</span>
                {j.favorite && <Star size={14} fill="currentColor" />}
              </span>
              <small>
                {j.detail.width} × {j.detail.height}
                <span>{new Date(j.created).toLocaleDateString("ru")}</span>
              </small>
            </button>
          ))}
        </div>
      )}
      {more && (
        <button
          className="load-more"
          disabled={loading}
          onClick={() => setOffset(offset + 40)}
        >
          Загрузить ещё
        </button>
      )}
      {context && (
        <div
          ref={contextRef}
          role="menu"
          aria-label="Действия с изображением"
          className="gallery-context"
          style={{ left: context.x, top: context.y }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setContext(null);
              contextSource.current?.focus();
            }
            if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
              e.preventDefault();
              const buttons = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
              );
              const index = buttons.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const next =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? buttons.length - 1
                    : (index +
                        (e.key === "ArrowDown" ? 1 : -1) +
                        buttons.length) %
                      buttons.length;
              buttons[next]?.focus();
            }
            if (e.key === "Tab") setContext(null);
          }}
        >
          <button
            role="menuitem"
            onClick={() => {
              setSelected(context.job);
              setContext(null);
            }}
          >
            <Maximize2 size={16} />
            Открыть изображение
          </button>
          <button
            role="menuitem"
            onClick={() => {
              void toggle(context.job, false);
              setContext(null);
            }}
          >
            <Star size={16} />
            {context.job.favorite ? "Убрать из избранного" : "В избранное"}
          </button>
          <button
            role="menuitem"
            onClick={() => {
              onEdit(context.job);
              setContext(null);
            }}
          >
            <Pencil size={16} />
            Редактировать
          </button>
          <button
            role="menuitem"
            onClick={() => {
              onReuse(context.job);
              setContext(null);
            }}
          >
            <RefreshCw size={16} />
            Повторить параметры
          </button>
          <button
            role="menuitem"
            onClick={() => {
              void copyImage(context.job.id)
                .then(() => notify("Изображение скопировано"))
                .catch(() => notify("Копирование недоступно"));
              setContext(null);
            }}
          >
            <Copy size={16} />
            Копировать изображение
          </button>
          <button
            role="menuitem"
            onClick={() => {
              saveImage(context.job.id, exportFormat);
              setContext(null);
            }}
          >
            <Download size={16} />
            Экспортировать
          </button>
          <button
            role="menuitem"
            onClick={() => {
              void api("/gallery/" + context.job.id + "/reveal", "POST").catch(
                (e) => notify(e.message),
              );
              setContext(null);
            }}
          >
            <FolderOpen size={16} />
            Показать в Finder
          </button>
          <button
            role="menuitem"
            onClick={() => {
              void remove(context.job);
              setContext(null);
            }}
          >
            <Trash2 size={16} />
            Удалить…
          </button>
        </div>
      )}
      {selected && (
        <dialog
          ref={previewRef}
          aria-labelledby="preview-title"
          onCancel={() => setSelected(null)}
          className="preview-dialog"
          onKeyDown={(e) => {
            if (e.key === "Escape") setSelected(null);
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
              e.preventDefault();
              e.stopPropagation();
              saveImage(selected.id, exportFormat);
            }
            if (
              (e.metaKey || e.ctrlKey) &&
              e.key.toLowerCase() === "c" &&
              !window.getSelection()?.toString()
            ) {
              e.preventDefault();
              e.stopPropagation();
              void copyImage(selected.id)
                .then(() => notify("Изображение скопировано"))
                .catch(() => notify("Копирование недоступно"));
            }
          }}
        >
          <div className="preview-top">
            <span id="preview-title">
              Изображение · {selected.detail.width} × {selected.detail.height}
            </span>
            <button autoFocus onClick={() => setSelected(null)}>
              Закрыть · Esc
            </button>
          </div>
          <img
            className="preview-image"
            src={imageURL(selected.id)}
            alt={selected.payload.prompt}
          />
          <p>{selected.payload.prompt}</p>
          <div className="result-actions">
            <IconButton label="Избранное" onClick={() => toggle(selected)}>
              <Star fill={selected.favorite ? "currentColor" : "none"} />
            </IconButton>
            <IconButton
              label="Экспортировать"
              onClick={() => saveImage(selected.id, exportFormat)}
            >
              <Download />
            </IconButton>
            <IconButton
              label="Копировать изображение"
              onClick={() =>
                copyImage(selected.id)
                  .then(() => notify("Изображение скопировано"))
                  .catch(() => notify("Копирование недоступно"))
              }
            >
              <Copy />
            </IconButton>
            <IconButton
              label="Показать в Finder"
              onClick={() =>
                api("/gallery/" + selected.id + "/reveal", "POST").catch((e) =>
                  notify(e.message),
                )
              }
            >
              <FolderOpen />
            </IconButton>
            <IconButton
              label="Повторить параметры"
              onClick={() => {
                onReuse(selected);
                setSelected(null);
              }}
            >
              <RefreshCw />
            </IconButton>
            <IconButton
              label="Редактировать"
              onClick={() => {
                onEdit(selected);
                setSelected(null);
              }}
            >
              <Pencil />
            </IconButton>
            <IconButton
              label="На весь экран"
              onClick={() =>
                document
                  .querySelector(".preview-image")
                  ?.requestFullscreen()
                  .catch(() => notify("Полный экран недоступен"))
              }
            >
              <Maximize2 />
            </IconButton>
            <IconButton label="Удалить" onClick={() => remove(selected)}>
              <Trash2 />
            </IconButton>
          </div>
        </dialog>
      )}
    </main>
  );
}
