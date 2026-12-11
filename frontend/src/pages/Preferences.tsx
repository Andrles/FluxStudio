import { useEffect, useState } from "react";
import { FolderOpen, Copy, FileText, Check, ShieldCheck } from "lucide-react";
import type { Settings, SystemReport } from "../types";
import { api, native } from "../services/api";
import { Field } from "../components/ui";
export function Preferences({
  settings,
  onSave,
  onHistoryClear,
  notify,
}: {
  settings: Settings;
  onSave: (s: Settings) => Promise<void>;
  onHistoryClear: () => void;
  notify: (s: string) => void;
}) {
  const [draft, setDraft] = useState(settings),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const listener = (event: Event) =>
      setDraft((d) => ({
        ...d,
        output_folder: (event as CustomEvent<string>).detail,
      }));
    window.addEventListener("flux-folder", listener);
    return () => window.removeEventListener("flux-folder", listener);
  }, []);
  return (
    <main className="content-page preferences">
      <div className="page-heading">
        <div>
          <h1>Настройки</h1>
          <p>Рабочее пространство под ваш привычный процесс</p>
        </div>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSave(draft);
            setSaved(true);
          } catch (error) {
            notify((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        onChange={() => setSaved(false)}
      >
        <section className="settings-section">
          <h2>Оформление</h2>
          <div className="settings-fields">
            <Field label="Тема">
              <select
                value={draft.theme}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: e.target.value as Settings["theme"],
                  })
                }
              >
                <option value="system">Как в системе</option>
                <option value="light">Светлая</option>
                <option value="dark">Тёмная</option>
              </select>
            </Field>
            <Field label="Язык">
              <select value="ru" disabled>
                <option value="ru">Русский</option>
              </select>
            </Field>
          </div>
        </section>
        <section className="settings-section">
          <h2>Сохранение</h2>
          <div className="settings-fields">
            <Field
              label="Папка автоэкспорта"
              hint="Оставьте пустым для сохранения только в галерею. Экспортированные копии не удаляются вместе с историей."
            >
              <div className="seed-row">
                <input
                  placeholder="Например: /Users/user/Pictures/FLUX"
                  value={draft.output_folder}
                  onChange={(e) =>
                    setDraft({ ...draft, output_folder: e.target.value })
                  }
                />
                {window.webkit && (
                  <button
                    type="button"
                    title="Выбрать папку"
                    onClick={() => native({ action: "folder" })}
                  >
                    <FolderOpen size={16} />
                  </button>
                )}
              </div>
            </Field>
            <Field label="Формат экспорта">
              <select
                value={draft.export_format}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    export_format: e.target.value as Settings["export_format"],
                  })
                }
              >
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WebP</option>
              </select>
            </Field>
          </div>
          <p className="fine-print">
            История хранится локально. Отдельные записи и изображения можно
            удалить с подтверждением в галерее. Кеш моделей приложение не
            удаляет.
          </p>
        </section>
        <section className="settings-section">
          <h2>История и кеш</h2>
          <div className="settings-fields">
            <p className="fine-print">
              История хранится на этом Mac. Очистка удаляет завершённые записи,
              результаты и миниатюры. Экспортированные копии, исходники и
              активные задачи сохраняются.
            </p>
            <div className="history-actions">
              <button
                type="button"
                onClick={async () => {
                  if (
                    !confirm(
                      "Удалить всю завершённую историю, результаты и миниатюры? Это действие нельзя отменить.",
                    )
                  )
                    return;
                  try {
                    const result = await api<{ deleted: number }>(
                      "/history",
                      "DELETE",
                    );
                    onHistoryClear();
                    notify("Удалено записей: " + result.deleted);
                  } catch (e) {
                    notify((e as Error).message);
                  }
                }}
              >
                Очистить историю
              </button>
              <button
                type="button"
                onClick={() =>
                  api("/models/cache/open", "POST").catch((e) =>
                    notify(e.message),
                  )
                }
              >
                Открыть кеш моделей
              </button>
            </div>
            <small>Кеш моделей приложение не удаляет.</small>
          </div>
        </section>
        <section className="settings-section">
          <h2>Параметры по умолчанию</h2>
          <div className="settings-fields">
            <div className="two-columns">
              <Field label="Ширина">
                <input
                  type="number"
                  step="16"
                  min="256"
                  max="2048"
                  value={draft.width}
                  onChange={(e) =>
                    setDraft({ ...draft, width: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Высота">
                <input
                  type="number"
                  step="16"
                  min="256"
                  max="2048"
                  value={draft.height}
                  onChange={(e) =>
                    setDraft({ ...draft, height: Number(e.target.value) })
                  }
                />
              </Field>
            </div>
            <Field label="Шаги">
              <input
                type="number"
                min="1"
                max="50"
                value={draft.steps}
                onChange={(e) =>
                  setDraft({ ...draft, steps: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Seed" hint="Пустое поле — случайный">
              <input
                type="number"
                min="0"
                max="4294967295"
                placeholder="Случайный"
                value={draft.seed ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    seed: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </Field>
            <label className="check">
              <input
                type="checkbox"
                checked={draft.low_memory}
                onChange={(e) =>
                  setDraft({ ...draft, low_memory: e.target.checked })
                }
              />
              Экономия памяти
            </label>
          </div>
        </section>
        <div className="settings-footer">
          <button className="primary" disabled={busy} type="submit">
            {saved ? (
              <>
                <Check size={15} />
                Сохранено
              </>
            ) : busy ? (
              "Сохранение…"
            ) : (
              "Сохранить настройки"
            )}
          </button>
        </div>
      </form>
      <section className="about">
        <ShieldCheck size={20} />
        <div>
          <h2>FLUX Studio 0.2.0</h2>
          <p>Локальные вычисления. Без аналитики и облачных API.</p>
          <button
            onClick={() =>
              api("/logs/open", "POST").catch((e) => notify(e.message))
            }
          >
            <FileText size={14} />
            Открыть папку логов
          </button>
        </div>
      </section>
    </main>
  );
}
export function Diagnostics({ notify }: { notify: (s: string) => void }) {
  const [report, setReport] = useState<SystemReport | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    setError("");
    try {
      setReport(await api<SystemReport>("/system"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const gb = (n: number | null) =>
    n === null ? "Нет данных" : (n / 1e9).toFixed(2) + " ГБ";
  return (
    <main className="content-page diagnostics">
      <div className="page-heading">
        <div>
          <h1>Диагностика</h1>
          <p>Реальные данные системы и последнего запуска</p>
        </div>
        <div className="inline-actions">
          <button disabled={busy} onClick={load}>
            {busy ? "Проверка…" : "Обновить"}
          </button>
          <button
            disabled={!report}
            onClick={() =>
              navigator.clipboard
                .writeText(JSON.stringify(report, null, 2))
                .then(() => notify("Отчёт скопирован"))
                .catch(() => notify("Буфер обмена недоступен"))
            }
          >
            <Copy size={15} />
            Копировать отчёт
          </button>
        </div>
      </div>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {report && (
        <>
          <dl className="diagnostic-table">
            {Object.entries({
              Сервер: "Работает · " + report.server,
              macOS: report.macos,
              Архитектура: report.architecture,
              Процессор: report.cpu,
              "Модель 6-bit":
                report.model_state === "ready"
                  ? "Готова"
                  : report.model_state === "partial"
                    ? "Загрузка не завершена"
                    : "Не загружена",
              Worker: report.worker_active
                ? "Выполняется задача"
                : "Остановлен · память модели освобождена",
              "Объединённая память": gb(report.ram_bytes),
              "Память системы, оценка": gb(report.memory_used_bytes),
              "Свободно на диске": gb(report.disk_free_bytes),
              Python: report.python,
              Metal:
                report.metal === null
                  ? "Проверка недоступна"
                  : report.metal
                    ? "Доступен"
                    : "Недоступен",
              ...report.packages,
              "Каталог данных": report.data_path,
              "Последняя генерация": report.last_generation
                ? `${report.last_generation.duration_s} с`
                : "Ещё не запускалась",
              "Пиковая память MLX": report.last_generation?.peak_memory_gb
                ? report.last_generation.peak_memory_gb + " ГБ"
                : "Нет измерений",
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v ?? "Не установлен"}</dd>
              </div>
            ))}
          </dl>
          <h2>Последние ошибки</h2>
          {report.errors.length ? (
            report.errors.map((e) => (
              <p className="error-message" key={e.id}>
                {e.error}
              </p>
            ))
          ) : (
            <p className="muted">Ошибок нет.</p>
          )}
        </>
      )}
    </main>
  );
}
