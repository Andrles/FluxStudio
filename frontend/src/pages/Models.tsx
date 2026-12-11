import {
  HardDrive,
  Download,
  Check,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import type { Model } from "../types";
export function Models({
  models,
  download,
  refresh,
}: {
  models: Model[];
  download: (m: Model) => void;
  refresh: () => void;
}) {
  return (
    <main className="content-page">
      <div className="page-heading">
        <div>
          <h1>Модели</h1>
          <p>Единый кеш Hugging Face. Никаких дубликатов.</p>
        </div>
        <button onClick={refresh}>
          <RefreshCw size={15} />
          Проверить
        </button>
      </div>
      <div className="notice">
        <HardDrive size={19} />
        <div>
          <strong>6-bit — основной вариант для Mac с 16 ГБ</strong>
          <p>
            Веса не входят в установщик. Если готового кеша нет, загрузите Klein
            6-bit (около 8,4 ГБ). Скачивание начинается только после вашего
            подтверждения.
          </p>
        </div>
      </div>
      <div className="model-list">
        {models.map((m) => (
          <article className="model-row" key={m.id}>
            <div className="model-symbol">
              <HardDrive size={24} />
            </div>
            <div className="model-description">
              <h2>
                {m.name} <span>{m.quantization}</span>
                {m.recommended && (
                  <small className="badge">Рекомендуется</small>
                )}
              </h2>
              <p>{m.memory}</p>
              <div className="model-meta">
                <span className={m.ready ? "success" : "muted"}>
                  {m.ready
                    ? "На диске · готова"
                    : m.status === "partial"
                      ? "Загрузка не завершена"
                      : "Не загружена"}
                </span>
                <span>
                  {(m.bytes / 1e9).toFixed(2)} ГБ в кеше
                  {m.expected_gb ? ` / ≈ ${m.expected_gb} ГБ` : ""}
                </span>
                {m.active && <span>Активна</span>}
              </div>
              <details>
                <summary>Расположение и лицензия</summary>
                <code>{m.path}</code>
                {m.missing.length > 0 && (
                  <p>Не хватает: {m.missing.join(", ")}</p>
                )}
                <a
                  href={`https://huggingface.co/${m.repo}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Карточка модели и условия использования{" "}
                  <ExternalLink size={12} />
                </a>
              </details>
            </div>
            {m.ready ? (
              <span className="ready-label">
                <Check size={16} />
                Готова
              </span>
            ) : (
              <button disabled={m.active} onClick={() => download(m)}>
                <Download size={15} />
                {m.active
                  ? "В очереди / загрузка"
                  : m.status === "partial"
                    ? "Продолжить загрузку"
                    : "Загрузить"}
              </button>
            )}
          </article>
        ))}
      </div>
      <p className="fine-print">
        Движок flux3-mlx: Apache-2.0. Веса: FLUX [kommunity] License; действуют
        отдельные условия и ограничения. Лицензия движка не заменяет лицензию
        весов. Перед коммерческим использованием прочитайте полный текст в
        карточке модели.
      </p>
    </main>
  );
}
