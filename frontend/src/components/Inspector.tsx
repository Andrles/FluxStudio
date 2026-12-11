import { useState } from "react";
import {
  ChevronDown,
  Shuffle,
  WandSparkles,
  ArrowUp,
  X,
  ChevronLeft,
  ChevronRight,
  Plus,
  BookmarkPlus,
  Copy,
} from "lucide-react";
import type { Params, Model, InputImage, Template, Job } from "../types";
import { Field, IconButton } from "./ui";
export const builtins: Template[] = [
  {
    name: "Фотореализм",
    prompt:
      "A quiet morning by a misty lake, natural soft light, realistic textures, editorial photography",
  },
  {
    name: "Автомобили",
    prompt:
      "Photorealistic black BMW M5 on a coastal road at sunset, cinematic lighting, three-quarter front view, 85mm lens",
  },
  {
    name: "Портрет",
    prompt:
      "An expressive portrait by a large window, soft overcast daylight, authentic skin texture, 85mm portrait lens",
  },
  {
    name: "Архитектура",
    prompt:
      "Contemporary timber house in a pine forest, architectural photography, warm evening light, precise geometry",
  },
  {
    name: "Интерьер",
    prompt:
      "A calm modern living room, natural oak, linen furniture, soft morning light, interior photography",
  },
  {
    name: "Предметы",
    prompt:
      "A ceramic cup on a stone surface, natural side lighting, carefully composed product photograph",
  },
  {
    name: "Кино",
    prompt:
      "A lone traveler at a rainy train station at night, cinematic framing, subtle film grain, atmospheric lighting",
  },
  {
    name: "Иллюстрация",
    prompt:
      "A floating botanical garden, detailed digital illustration, delicate muted colors, imaginative composition",
  },
  {
    name: "Пейзаж",
    prompt:
      "A remote mountain valley at dawn, layers of mist, natural colors, landscape photography",
  },
  {
    name: "Реклама",
    prompt:
      "A minimal perfume bottle on pale stone, refined studio lighting, premium advertising photography",
  },
];
const ratios = [
  ["1:1", 768, 768],
  ["4:3", 1024, 768],
  ["3:4", 768, 1024],
  ["16:9", 1024, 576],
  ["9:16", 576, 1024],
  ["3:2", 1152, 768],
  ["2:3", 768, 1152],
] as const;
interface Props {
  params: Params;
  setParams: (p: Params) => void;
  models: Model[];
  jobs: Job[];
  inputs: InputImage[];
  setInputs: (i: InputImage[]) => void;
  editing: boolean;
  upload: () => void;
  generate: () => void;
  submitting: boolean;
  templates: Template[];
  saveTemplate: () => void;
  notify: (s: string) => void;
}
export function Inspector({
  params: p,
  setParams: set,
  models,
  jobs,
  inputs,
  setInputs,
  editing,
  upload,
  generate,
  submitting,
  templates,
  saveTemplate,
  notify,
}: Props) {
  const [advanced, setAdvanced] = useState(false);
  const ready = models.find((m) => m.id === p.model)?.ready;
  return (
    <aside className="inspector">
      <div className="inspector-heading">
        <h2>{editing ? "Редактирование" : "Параметры"}</h2>
        <span>FLUX 3</span>
      </div>
      <div className="inspector-scroll">
        {editing && (
          <section>
            <div className="section-label">
              Исходные изображения <span>{inputs.length}/10</span>
            </div>
            <div className="input-images">
              {inputs.map((im, i) => (
                <div className="input-tile" key={im.id}>
                  <img src={im.url} alt={`Исходное изображение ${i + 1}`} />
                  <IconButton
                    label={`Удалить изображение ${i + 1}`}
                    onClick={() => setInputs(inputs.filter((_, n) => n !== i))}
                  >
                    <X size={12} />
                  </IconButton>
                  <div className="reorder">
                    <IconButton
                      label="Переместить влево"
                      disabled={i === 0}
                      onClick={() => {
                        const a = [...inputs];
                        [a[i - 1], a[i]] = [a[i], a[i - 1]];
                        setInputs(a);
                      }}
                    >
                      <ChevronLeft size={12} />
                    </IconButton>
                    <IconButton
                      label="Переместить вправо"
                      disabled={i === inputs.length - 1}
                      onClick={() => {
                        const a = [...inputs];
                        [a[i + 1], a[i]] = [a[i], a[i + 1]];
                        setInputs(a);
                      }}
                    >
                      <ChevronRight size={12} />
                    </IconButton>
                  </div>
                </div>
              ))}
              {inputs.length < 10 && (
                <button
                  className="add-input"
                  onClick={upload}
                  title="Добавить изображение"
                >
                  <Plus size={19} />
                </button>
              )}
            </div>
            <small>PNG, JPEG, WebP · до 25 МБ. Копии до 2048 px.</small>
          </section>
        )}
        <section className="prompt-section">
          <div className="section-label">
            <label htmlFor="prompt">
              {editing ? "Что изменить" : "Описание изображения"}
            </label>
            <span className="inline-actions">
              <IconButton
                label="Копировать промпт"
                onClick={() =>
                  navigator.clipboard
                    .writeText(p.prompt)
                    .then(() => notify("Промпт скопирован"))
                    .catch(() => notify("Буфер обмена недоступен"))
                }
              >
                <Copy size={14} />
              </IconButton>
              <IconButton
                label="Очистить промпт"
                disabled={!p.prompt}
                onClick={() => set({ ...p, prompt: "" })}
              >
                <X size={14} />
              </IconButton>
            </span>
          </div>
          <textarea
            id="prompt"
            value={p.prompt}
            maxLength={12000}
            onChange={(e) => set({ ...p, prompt: e.target.value })}
            placeholder={
              editing
                ? "Например: сделай свет теплее, сохрани композицию…"
                : "Опишите сцену, свет, материалы и настроение…"
            }
          />
          <div className="prompt-foot">
            <span>Русский или английский</span>
            <span>{p.prompt.length.toLocaleString("ru")}</span>
          </div>
          <details className="prompt-history">
            <summary>Недавние и избранные промпты</summary>
            <select
              aria-label="История промптов"
              value=""
              onChange={(e) => {
                const job = jobs.find((j) => j.id === e.target.value);
                if (job) set({ ...p, prompt: job.payload.prompt });
              }}
            >
              <option value="">Выберите описание</option>
              {[true, false].map((f) => (
                <optgroup key={String(f)} label={f ? "Избранные" : "Недавние"}>
                  {jobs
                    .filter((j) => !!j.payload.prompt && j.favorite === f)
                    .slice(0, 30)
                    .map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.payload.prompt.slice(0, 100)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </details>
          <div className="template-row">
            <select
              aria-label="Шаблон промпта"
              value=""
              onChange={(e) => {
                const t = [...builtins, ...templates].find(
                  (t) => t.name === e.target.value,
                );
                if (t) set({ ...p, prompt: t.prompt });
              }}
            >
              <option value="">Шаблоны описаний</option>
              {[...builtins, ...templates].map((t, i) => (
                <option key={i} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
            <IconButton
              label="Сохранить как шаблон"
              disabled={!p.prompt.trim()}
              onClick={saveTemplate}
            >
              <BookmarkPlus size={16} />
            </IconButton>
          </div>
        </section>
        <section>
          <Field label="Модель">
            <select
              value={p.model}
              onChange={(e) =>
                set({ ...p, model: e.target.value as Params["model"] })
              }
            >
              <option value="6bit">Klein 6-bit · рекомендуется</option>
              <option value="8bit">Klein 8-bit · для 24+ ГБ</option>
            </select>
          </Field>
          <Field label="Соотношение сторон">
            <div className="ratio-grid">
              {ratios.map(([label, w, h]) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={p.width === w && p.height === h}
                  className={p.width === w && p.height === h ? "selected" : ""}
                  onClick={() => set({ ...p, width: w, height: h })}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
          <div className="two-columns">
            <Field label="Ширина">
              <input
                type="number"
                min="256"
                max="2048"
                step="16"
                value={p.width}
                onChange={(e) => set({ ...p, width: Number(e.target.value) })}
              />
            </Field>
            <Field label="Высота">
              <input
                type="number"
                min="256"
                max="2048"
                step="16"
                value={p.height}
                onChange={(e) => set({ ...p, height: Number(e.target.value) })}
              />
            </Field>
          </div>
          {p.width * p.height > 1048576 && (
            <p className="warning">
              Высокое разрешение увеличивает расход памяти.
            </p>
          )}
          <Field label={`Шаги · ${p.steps}`}>
            <input
              type="range"
              min="1"
              max="50"
              value={p.steps}
              onChange={(e) => set({ ...p, steps: Number(e.target.value) })}
            />
          </Field>
        </section>
        <button
          className="disclosure"
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          Дополнительные параметры
          <ChevronDown size={15} className={advanced ? "rotated" : ""} />
        </button>
        {advanced && (
          <section className="advanced">
            <Field label="Seed" hint="Пустое поле — новый случайный Seed">
              <div className="seed-row">
                <input
                  type="number"
                  min="0"
                  max="4294967295"
                  placeholder="Случайный"
                  value={p.seed ?? ""}
                  onChange={(e) =>
                    set({
                      ...p,
                      seed:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
                <IconButton
                  label="Случайный Seed"
                  onClick={() =>
                    set({
                      ...p,
                      seed: crypto.getRandomValues(new Uint32Array(1))[0],
                    })
                  }
                >
                  <Shuffle size={17} />
                </IconButton>
              </div>
            </Field>
            <label className="check">
              <input
                type="checkbox"
                checked={p.low_memory}
                onChange={(e) => set({ ...p, low_memory: e.target.checked })}
              />
              Экономия памяти
            </label>
            <Field
              label="Локальное улучшение промпта"
              hint="Оригинал сохраняется. Дополнительная модель должна быть загружена."
            >
              <select
                value={p.upsampler ?? ""}
                onChange={(e) =>
                  set({
                    ...p,
                    upsampler: (e.target.value || null) as Params["upsampler"],
                  })
                }
              >
                <option value="">Выключено</option>
                <option
                  value="4bit"
                  disabled={!models.find((m) => m.id === "pup4bit")?.ready}
                >
                  Prompt Upsampler 4-bit
                </option>
                <option
                  value="8bit"
                  disabled={!models.find((m) => m.id === "pup8bit")?.ready}
                >
                  Prompt Upsampler 8-bit
                </option>
              </select>
            </Field>
          </section>
        )}
      </div>
      <div className="generate-footer">
        {!ready && (
          <small className="warning">
            Модель ещё не готова. Проверьте раздел «Модели».
          </small>
        )}
        <button
          className="primary generate"
          onClick={generate}
          disabled={
            submitting ||
            !p.prompt.trim() ||
            !ready ||
            (editing && !inputs.length)
          }
        >
          <WandSparkles size={17} />
          {submitting
            ? "Добавление…"
            : editing
              ? "Применить изменения"
              : "Создать изображение"}
          <ArrowUp size={15} />
        </button>
        <div className="shortcut-hint">
          ⌘ Enter <span>Вычисления на вашем Mac</span>
        </div>
      </div>
    </aside>
  );
}
