import { useEffect, useRef, useState } from "react";
import {
  WandSparkles,
  ImagePlus,
  Images,
  Boxes,
  Settings as SettingsIcon,
  Activity,
  PanelLeft,
  PanelRight,
  ShieldCheck,
  ArrowUpRight,
  Upload,
  Download,
  Copy,
  FolderOpen,
  RefreshCw,
  Pencil,
  Star,
  Maximize2,
  X,
  Scan,
  ChevronRight,
  Clock3,
} from "lucide-react";
import type {
  Page,
  Params,
  Job,
  Model,
  Settings,
  InputImage,
  Template,
} from "./types";
import {
  api,
  imageURL,
  saveImage,
  copyImage,
  statuses,
  terminal,
} from "./services/api";
import { IconButton, Empty } from "./components/ui";
import { Inspector } from "./components/Inspector";
import { Library } from "./pages/Library";
import { Models } from "./pages/Models";
import { Preferences, Diagnostics } from "./pages/Preferences";
const defaults: Params = {
  prompt: "",
  model: "6bit",
  width: 1024,
  height: 768,
  steps: 16,
  seed: null,
  low_memory: true,
  upsampler: null,
  inputs: [],
};
const initialSettings: Settings = {
  language: "ru",
  theme: "system",
  output_folder: "",
  export_format: "png",
  width: 1024,
  height: 768,
  steps: 16,
  seed: null,
  low_memory: true,
};
const navigation: { id: Page; name: string; icon: typeof Images }[] = [
  { id: "generate", name: "Генерация", icon: WandSparkles },
  { id: "edit", name: "Редактирование", icon: ImagePlus },
  { id: "gallery", name: "Галерея", icon: Images },
  { id: "models", name: "Модели", icon: Boxes },
  { id: "settings", name: "Настройки", icon: SettingsIcon },
  { id: "diagnostics", name: "Диагностика", icon: Activity },
];
function restore(): Params {
  try {
    return {
      ...defaults,
      ...JSON.parse(localStorage.getItem("flux-draft") || "{}"),
      inputs: [],
    };
  } catch {
    return defaults;
  }
}
export default function App() {
  const [page, setPage] = useState<Page>("generate"),
    [params, setParams] = useState<Params>(restore),
    [settings, setSettings] = useState(initialSettings),
    [models, setModels] = useState<Model[]>([]),
    [jobs, setJobs] = useState<Job[]>([]),
    [inputs, setInputs] = useState<InputImage[]>([]),
    [templates, setTemplates] = useState<Template[]>([]),
    [selected, setSelected] = useState<Job | null>(null),
    [left, setLeft] = useState(true),
    [right, setRight] = useState(true),
    [submitting, setSubmitting] = useState(false),
    [toast, setToast] = useState(""),
    [connected, setConnected] = useState(false),
    [compare, setCompare] = useState(50),
    [comparing, setComparing] = useState(false),
    [zoom, setZoom] = useState(false),
    [revision, setRevision] = useState(0),
    [tick, setTick] = useState(0),
    [dragging, setDragging] = useState(false),
    [modal, setModal] = useState<{ title: string; model?: Model } | null>(null),
    [templateName, setTemplateName] = useState(""),
    [queueOpen, setQueueOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    submittingRef = useRef(false),
    toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    booted = useRef(false),
    dialogRef = useRef<HTMLDialogElement>(null),
    canvasRef = useRef<HTMLDivElement>(null),
    finished = useRef(new Set<string>());
  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 6000);
  };
  async function refreshModels() {
    try {
      setModels(await api<Model[]>("/models"));
    } catch (e) {
      notify((e as Error).message);
    }
  }
  useEffect(() => {
    let alive = true;
    async function boot() {
      try {
        await api("/session", "POST");
        const [s, m, j, t] = await Promise.all([
          api<Settings>("/settings"),
          api<Model[]>("/models"),
          api<Job[]>("/jobs"),
          api<Template[]>("/templates"),
        ]);
        if (!alive) return;
        setSettings(s);
        setModels(m);
        if (
          !m.some(
            (item) => item.ready && (item.id === "6bit" || item.id === "8bit"),
          )
        )
          setPage("models");
        setJobs(j);
        j.filter(terminal).forEach((item) => finished.current.add(item.id));
        setTemplates(t);
        if (!localStorage.getItem("flux-draft"))
          setParams((p) => ({
            ...p,
            width: s.width,
            height: s.height,
            steps: s.steps,
            seed: s.seed,
            low_memory: s.low_memory,
          }));
        setSelected(j.find((i) => !!i.detail.output) || null);
        setConnected(true);
        booted.current = true;
      } catch (e) {
        if (alive) notify((e as Error).message);
      }
    }
    void boot();
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (booted.current)
      localStorage.setItem("flux-draft", JSON.stringify(params));
  }, [params]);
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);
  const pending = jobs.filter((j) => !terminal(j)),
    active = pending.find((j) => j.status !== "QUEUED") || pending[0];
  useEffect(() => {
    if (!connected || !pending.length) return;
    const timer = setInterval(
      () =>
        api<Job[]>("/jobs")
          .then((rows) => {
            rows.forEach(observeCompletion);
            setJobs(rows);
          })
          .catch(() => setConnected(false)),
      2000,
    );
    return () => clearInterval(timer);
  }, [connected, pending.length]);
  const watch = active?.id;
  // EventSource is closed on task change/unmount; see react.dev/reference/react/useEffect.
  useEffect(() => {
    if (!watch) return;
    const source = new EventSource("/api/jobs/" + watch + "/events");
    source.onmessage = (event) => {
      const job: Job = JSON.parse(event.data);
      setJobs((old) => old.map((j) => (j.id === job.id ? job : j)));
      if (terminal(job)) {
        source.close();
        observeCompletion(job);
      }
    };
    return () => source.close();
  }, [watch]);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [!!active]);
  useEffect(() => {
    if (modal) {
      dialogRef.current?.showModal();
    } else dialogRef.current?.close();
  }, [modal]);
  function observeCompletion(job: Job) {
    if (!terminal(job) || finished.current.has(job.id)) return;
    finished.current.add(job.id);
    if (job.status === "COMPLETED") {
      if (job.detail.output) {
        setSelected(job);
        setRevision((r) => r + 1);
        notify("Изображение готово");
        if (
          document.hidden &&
          "Notification" in window &&
          Notification.permission === "granted"
        )
          new Notification("FLUX Studio", { body: "Изображение готово" });
      }
      void refreshModels();
    } else if (job.status === "FAILED")
      notify(job.detail.error || "Ошибка генерации");
  }
  async function uploadFiles(list: FileList | File[]) {
    if (inputs.length + list.length > 10) {
      notify("Можно добавить до 10 изображений");
      return;
    }
    try {
      const images: InputImage[] = [];
      for (const image of Array.from(list)) {
        const form = new FormData();
        form.append("file", image);
        images.push(await api<InputImage>("/inputs", "POST", form));
      }
      setInputs((old) => [...old, ...images].slice(0, 10));
      setPage("edit");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function generate() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const body = {
        ...params,
        inputs: page === "edit" ? inputs.map((i) => i.id) : [],
      };
      const job = await api<Job>(
        page === "edit" ? "/edit" : "/generate",
        "POST",
        body,
      );
      setJobs((old) => [job, ...old]);
      notify("Задача добавлена в очередь");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setTimeout(() => {
        submittingRef.current = false;
        setSubmitting(false);
      }, 700);
    }
  }
  function reuse(job: Job, variation = false) {
    const { prompt, model, width, height, steps, seed, low_memory, upsampler } =
      job.payload;
    setParams({
      prompt,
      model,
      width,
      height,
      steps,
      seed: variation ? null : seed,
      low_memory,
      upsampler,
      inputs: [],
    });
    const refs = job.payload.inputs || [];
    setInputs(
      refs.map((id) => ({ id, url: "/api/inputs/" + id, width: 0, height: 0 })),
    );
    setPage(refs.length ? "edit" : "generate");
    notify(
      variation
        ? "Новый Seed будет выбран при запуске"
        : "Параметры восстановлены",
    );
  }
  async function editResult(job: Job) {
    try {
      const im = await api<InputImage>("/gallery/" + job.id + "/edit", "POST");
      setInputs([im]);
      setPage("edit");
      setParams((p) => ({
        ...p,
        prompt: "",
        width: job.detail.width || p.width,
        height: job.detail.height || p.height,
      }));
      setComparing(false);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function download(model: Model) {
    setModal({
      title: `Загрузить ${model.name} ${model.quantization}?`,
      model,
    });
  }
  async function confirmDownload() {
    if (!modal?.model) return;
    try {
      const j = await api<Job>("/models/download", "POST", {
        model: modal.model.id,
      });
      setJobs((old) => (old.some((i) => i.id === j.id) ? old : [j, ...old]));
      setModal(null);
      notify("Загрузка добавлена в очередь");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function saveTemplate() {
    try {
      const t = await api<Template>("/templates", "POST", {
        name: templateName,
        prompt: params.prompt,
      });
      setTemplates((old) => [...old, t]);
      setModal(null);
      setTemplateName("");
      notify("Шаблон сохранён");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function saveSettings(s: Settings) {
    const saved = await api<Settings>("/settings", "PATCH", s);
    setSettings(saved);
    setParams((p) => ({
      ...p,
      width: s.width,
      height: s.height,
      steps: s.steps,
      seed: s.seed,
      low_memory: s.low_memory,
    }));
    notify("Настройки сохранены");
  }
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (document.querySelector('dialog[open], [role="menu"]')) return;
      const typing =
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable;
      if (e.key === "Escape") {
        setZoom(false);
        setModal(null);
        setComparing(false);
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "Enter" &&
        (page === "generate" || page === "edit")
      ) {
        e.preventDefault();
        if (params.prompt.trim()) void generate();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        file.current?.click();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && selected) {
        e.preventDefault();
        saveImage(selected.id, settings.export_format);
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "c" &&
        !typing &&
        !window.getSelection()?.toString() &&
        selected
      ) {
        e.preventDefault();
        void copyImage(selected.id)
          .then(() => notify("Изображение скопировано"))
          .catch(() => notify("Копирование недоступно"));
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  });
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (
        (event.target as HTMLElement).tagName === "TEXTAREA" ||
        (event.target as HTMLElement).tagName === "INPUT"
      )
        return;
      const files = Array.from(event.clipboardData?.files || []);
      if (files.length) {
        event.preventDefault();
        void uploadFiles(files);
      }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [inputs]);
  const studio = page === "generate" || page === "edit";
  const elapsed = active?.detail.started
    ? Math.max(0, Math.floor(Date.now() / 1000 - active.detail.started))
    : 0;
  void tick;
  return (
    <div
      className={`app ${left ? "" : "sidebar-collapsed"} ${right ? "" : "inspector-collapsed"}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void uploadFiles(e.dataTransfer.files);
      }}
    >
      <header className="titlebar">
        <div className="app-brand">
          <div className="brand-mark">
            <Scan size={19} />
          </div>
          <strong>
            FLUX <span>Studio</span>
          </strong>
        </div>
        <div className="workspace-title">
          {navigation.find((n) => n.id === page)?.name}
          <ChevronRight size={12} />
          <span>Локальное пространство</span>
        </div>
        <div className="titlebar-actions">
          <span className={`connection ${connected ? "online" : ""}`}>
            <i />
            {connected ? "На вашем Mac" : "Подключение…"}
          </span>
          <IconButton
            label={left ? "Скрыть навигацию" : "Показать навигацию"}
            onClick={() => setLeft(!left)}
          >
            <PanelLeft size={17} />
          </IconButton>
          {studio && (
            <IconButton
              label={right ? "Скрыть параметры" : "Показать параметры"}
              onClick={() => setRight(!right)}
            >
              <PanelRight size={17} />
            </IconButton>
          )}
        </div>
      </header>
      <aside className="sidebar">
        <nav aria-label="Разделы приложения">
          {navigation.map(({ id, name, icon: Icon }, i) => (
            <button
              key={id}
              title={name}
              aria-label={name}
              className={`${page === id ? "active" : ""} ${i === 3 ? "nav-divider" : ""}`}
              onClick={() => {
                setPage(id);
                setZoom(false);
              }}
            >
              <Icon size={18} />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-info">
            <ShieldCheck size={18} />
            <div>
              <strong>Только на вашем Mac</strong>
              <small>Без облака и подписок</small>
            </div>
          </div>
          <span className="app-version">
            FLUX Studio <span>0.3.0</span>
          </span>
        </div>
      </aside>
      {studio ? (
        <>
          <main className="workspace">
            <div className="canvas-toolbar">
              <div className="inline-actions">
                <span className="canvas-name">
                  {selected ? "Результат" : "Новый холст"}
                </span>
                {selected && (
                  <span className="muted">
                    {selected.detail.width} × {selected.detail.height}
                  </span>
                )}
              </div>
              <div className="inline-actions">
                {page === "edit" && selected && inputs.length > 0 && (
                  <button
                    className={comparing ? "selected" : ""}
                    onClick={() => setComparing(!comparing)}
                  >
                    До / после
                  </button>
                )}
                <IconButton
                  label="Развернуть изображение"
                  disabled={!selected}
                  onClick={() => setZoom(!zoom)}
                >
                  <Maximize2 size={16} />
                </IconButton>
              </div>
            </div>
            <div
              ref={canvasRef}
              className={`canvas ${zoom ? "zoomed" : ""}`}
              tabIndex={0}
              aria-label="Область просмотра изображения"
            >
              {zoom && (
                <IconButton
                  label="Закрыть полный экран"
                  onClick={() => setZoom(false)}
                >
                  <X />
                </IconButton>
              )}
              {selected ? (
                <div className="image-stage">
                  <img
                    className="result-image"
                    src={imageURL(selected.id)}
                    alt={selected.payload.prompt}
                  />
                  {comparing && inputs[0] && (
                    <>
                      <img
                        className="before-image"
                        style={{ clipPath: `inset(0 ${100 - compare}% 0 0)` }}
                        src={inputs[0].url}
                        alt="До редактирования"
                      />
                      <div
                        className="compare-line"
                        style={{ left: `${compare}%` }}
                      />
                      <input
                        className="compare-range"
                        type="range"
                        min="0"
                        max="100"
                        value={compare}
                        onChange={(e) => setCompare(Number(e.target.value))}
                        aria-label="Сравнение до и после"
                      />
                      <span className="before-label">До</span>
                      <span className="after-label">После</span>
                    </>
                  )}
                </div>
              ) : (
                <Empty
                  icon={<Scan size={38} strokeWidth={1} />}
                  title={
                    page === "edit"
                      ? "Новый взгляд на ваше изображение"
                      : "От идеи к изображению"
                  }
                >
                  {page === "edit" ? (
                    <>
                      Перетащите изображение сюда
                      <br />
                      или{" "}
                      <button
                        className="text-button"
                        onClick={() => file.current?.click()}
                      >
                        выберите файл
                      </button>
                    </>
                  ) : (
                    <>
                      Опишите то, что хотите увидеть.
                      <br />
                      FLUX создаст изображение на вашем Mac.
                    </>
                  )}
                </Empty>
              )}
              {active && (
                <div className="job-status" role="status">
                  <div className="status-top">
                    <span className="spinner" />
                    <strong>{statuses[active.status] || active.status}</strong>
                    <span>{elapsed} с</span>
                    <IconButton
                      label="Отменить задачу"
                      onClick={() =>
                        api("/jobs/" + active.id + "/cancel", "POST")
                          .then(() => notify("Отмена запрошена"))
                          .catch((e) => notify(e.message))
                      }
                    >
                      <X size={15} />
                    </IconButton>
                  </div>
                  {active.status === "GENERATING" && (
                    <>
                      <progress
                        max={active.detail.total}
                        value={active.detail.step}
                      />
                      <small>
                        Шаг {active.detail.step} из {active.detail.total}
                      </small>
                    </>
                  )}
                  {active.status === "DOWNLOADING_MODEL" && (
                    <small>
                      Размер в кеше обновляется в разделе «Модели». Настройки
                      сети не изменяются.
                    </small>
                  )}
                </div>
              )}
            </div>
            <div className="result-toolbar">
              <div className="inline-actions">
                <IconButton
                  label="Сохранить результат"
                  disabled={!selected}
                  onClick={() =>
                    selected && saveImage(selected.id, settings.export_format)
                  }
                >
                  <Download size={17} />
                </IconButton>
                <IconButton
                  label="Копировать изображение"
                  disabled={!selected}
                  onClick={() =>
                    selected &&
                    copyImage(selected.id)
                      .then(() => notify("Изображение скопировано"))
                      .catch(() => notify("Копирование недоступно"))
                  }
                >
                  <Copy size={17} />
                </IconButton>
                <IconButton
                  label="Показать в Finder"
                  disabled={!selected}
                  onClick={() =>
                    selected &&
                    api("/gallery/" + selected.id + "/reveal", "POST").catch(
                      (e) => notify(e.message),
                    )
                  }
                >
                  <FolderOpen size={17} />
                </IconButton>
                <span className="toolbar-separator" />
                <IconButton
                  label="Редактировать результат"
                  disabled={!selected}
                  onClick={() => selected && editResult(selected)}
                >
                  <Pencil size={17} />
                </IconButton>
                <IconButton
                  label="Вариация с новым Seed"
                  disabled={!selected}
                  onClick={() => selected && reuse(selected, true)}
                >
                  <WandSparkles size={17} />
                </IconButton>
                <IconButton
                  label="Повторить параметры"
                  disabled={!selected}
                  onClick={() => selected && reuse(selected)}
                >
                  <RefreshCw size={17} />
                </IconButton>
                <IconButton
                  label="Добавить в избранное"
                  disabled={!selected}
                  onClick={() =>
                    selected &&
                    api<Job>("/gallery/" + selected.id, "PATCH", {
                      favorite: !selected.favorite,
                    })
                      .then((j) => {
                        setSelected(j);
                        setJobs((old) =>
                          old.map((i) => (i.id === j.id ? j : i)),
                        );
                        setRevision((r) => r + 1);
                      })
                      .catch((e) => notify(e.message))
                  }
                >
                  <Star
                    size={17}
                    fill={selected?.favorite ? "currentColor" : "none"}
                  />
                </IconButton>
              </div>
              <span className="result-metrics">
                {selected?.detail.duration_s
                  ? `${selected.detail.duration_s} с · ${selected.detail.peak_memory_gb} ГБ MLX`
                  : "Готов к работе"}
              </span>
            </div>
            {selected && (
              <div className="result-details">
                <p>{selected.payload.prompt}</p>
                {selected.detail.prompt &&
                  selected.detail.prompt !== selected.payload.prompt && (
                    <details>
                      <summary>Улучшенный промпт</summary>
                      <p>{selected.detail.prompt}</p>
                    </details>
                  )}
                <small>
                  Seed {selected.payload.seed} · Klein {selected.payload.model}{" "}
                  · {selected.payload.steps} шагов
                </small>
                {selected.detail.export_error && (
                  <p className="warning">{selected.detail.export_error}</p>
                )}
              </div>
            )}
            <section className="recent-strip" aria-label="Последние результаты">
              <div className="strip-heading">
                <span>Последние</span>
                <button
                  className="text-button"
                  onClick={() => setPage("gallery")}
                >
                  Вся галерея
                  <ArrowUpRight size={12} />
                </button>
              </div>
              <div className="recent-images">
                {jobs
                  .filter((j) => j.detail.output && j.status === "COMPLETED")
                  .slice(0, 16)
                  .map((j) => (
                    <button
                      key={j.id}
                      className={selected?.id === j.id ? "selected" : ""}
                      onClick={() => {
                        setSelected(j);
                        setComparing(false);
                      }}
                      title={j.payload.prompt}
                    >
                      <img
                        loading="lazy"
                        src={imageURL(j.id, true)}
                        alt={j.payload.prompt}
                      />
                    </button>
                  ))}
                {!jobs.some((j) => j.detail.output) && (
                  <p>История ваших идей начнётся здесь</p>
                )}
              </div>
            </section>
          </main>
          <Inspector
            params={params}
            setParams={setParams}
            models={models}
            jobs={jobs}
            inputs={inputs}
            setInputs={setInputs}
            editing={page === "edit"}
            upload={() => file.current?.click()}
            generate={() => void generate()}
            submitting={submitting}
            templates={templates}
            saveTemplate={() => setModal({ title: "Сохранить шаблон" })}
            notify={notify}
          />
        </>
      ) : page === "gallery" ? (
        <Library
          exportFormat={settings.export_format}
          revision={revision}
          onReuse={reuse}
          onEdit={editResult}
          notify={notify}
        />
      ) : page === "models" ? (
        <Models models={models} download={download} refresh={refreshModels} />
      ) : page === "settings" ? (
        <Preferences
          settings={settings}
          onSave={saveSettings}
          onHistoryClear={() => {
            setSelected(null);
            setRevision((r) => r + 1);
            api<Job[]>("/jobs")
              .then(setJobs)
              .catch((e) => notify(e.message));
          }}
          notify={notify}
        />
      ) : (
        <Diagnostics notify={notify} />
      )}
      <footer className="statusbar">
        <span>
          <span className="status-dot" />{" "}
          {models.find((m) => m.id === "6bit")?.ready
            ? "Klein 6-bit доступна"
            : "Проверьте загрузку модели"}
        </span>
        <button className="text-button" onClick={() => setPage("diagnostics")}>
          <Activity size={12} />
          Диагностика
        </button>
        {pending.length > 0 && (
          <button
            className="text-button queue-summary"
            aria-expanded={queueOpen}
            onClick={() => setQueueOpen(!queueOpen)}
          >
            <Clock3 size={12} />
            {pending.length} в очереди
          </button>
        )}
      </footer>
      {queueOpen && (
        <section className="queue-panel" aria-label="Очередь задач">
          <div className="section-label">
            Очередь
            <IconButton
              label="Закрыть очередь"
              onClick={() => setQueueOpen(false)}
            >
              <X size={14} />
            </IconButton>
          </div>
          {pending.length ? (
            pending.map((j) => (
              <div className="queue-row" key={j.id}>
                <div>
                  <strong>
                    {j.payload.operation === "download"
                      ? "Загрузка " + j.payload.model
                      : j.payload.prompt}
                  </strong>
                  <small>{statuses[j.status]}</small>
                </div>
                <IconButton
                  label="Отменить эту задачу"
                  onClick={() =>
                    api("/jobs/" + j.id + "/cancel", "POST")
                      .then(() => api<Job[]>("/jobs"))
                      .then(setJobs)
                      .catch((e) => notify(e.message))
                  }
                >
                  <X size={14} />
                </IconButton>
              </div>
            ))
          ) : (
            <p className="muted">Очередь пуста</p>
          )}
        </section>
      )}
      <input
        ref={file}
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        onChange={(e) => {
          if (e.target.files) void uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {dragging && (
        <div className="drop-overlay" onDragLeave={() => setDragging(false)}>
          <Upload size={36} />
          <h2>Добавить в редактор</h2>
          <p>До 10 изображений</p>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <IconButton label="Закрыть уведомление" onClick={() => setToast("")}>
            <X size={14} />
          </IconButton>
        </div>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby="modal-title"
        className="confirm-dialog"
        onCancel={() => setModal(null)}
        onClose={() => setModal(null)}
      >
        {modal && (
          <>
            <h2 id="modal-title">{modal.title}</h2>
            {modal.model ? (
              <>
                <p>
                  Файлы будут загружены из Hugging Face в существующий кеш.{" "}
                  {modal.model.expected_gb
                    ? `Полный размер — примерно ${modal.model.expected_gb} ГБ.`
                    : "Размер зависит от выбранного квантования."}{" "}
                  Скачанные файлы повторно не загружаются.
                </p>
                <p>
                  Если загрузка уже выполняется в терминале, дождитесь её
                  завершения и нажмите «Проверить».
                </p>
              </>
            ) : (
              <FieldInput value={templateName} onChange={setTemplateName} />
            )}
            <div className="dialog-actions">
              <button onClick={() => setModal(null)}>Отмена</button>
              <button
                className="primary"
                disabled={!modal.model && !templateName.trim()}
                onClick={() =>
                  modal.model ? confirmDownload() : saveTemplate()
                }
              >
                {modal.model ? "Загрузить" : "Сохранить"}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
function FieldInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <label className="field">
      <span>Название шаблона</span>
      <input
        autoFocus
        maxLength={80}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Мой шаблон"
      />
    </label>
  );
}
