export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: {
      "X-FLUX-Studio": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  });
  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ detail: "Локальный сервер недоступен" }));
    throw new Error(
      typeof error.detail === "string"
        ? error.detail
        : "Проверьте параметры запроса",
    );
  }
  return response.json();
}
export const imageURL = (id: string, thumbnail = false) =>
  `/api/gallery/${id}/image${thumbnail ? "?thumbnail=true" : ""}`;
export const native = (data: Record<string, unknown>) => {
  if (window.webkit?.messageHandlers.studio) {
    window.webkit.messageHandlers.studio.postMessage(data);
    return true;
  }
  return false;
};
export async function copyImage(id: string) {
  if (native({ action: "copy", id })) return;
  const blob = await (await fetch(imageURL(id))).blob();
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
export function saveImage(id: string, format = "png") {
  if (native({ action: "save", id, format })) return;
  const link = document.createElement("a");
  link.href = `/api/gallery/${id}/export?format=${format}`;
  link.download = `flux-${id}.${format}`;
  link.click();
}
export const statuses: Record<string, string> = {
  QUEUED: "В очереди",
  CHECKING_MODEL: "Проверка модели",
  DOWNLOADING_MODEL: "Загрузка модели",
  LOADING_MODEL: "Загрузка в память",
  PREPARING: "Подготовка",
  ENCODING_PROMPT: "Обработка описания",
  GENERATING: "Генерация",
  DECODING: "Проявление изображения",
  SAVING: "Сохранение",
  COMPLETED: "Готово",
  FAILED: "Ошибка",
  CANCELLED: "Отменено",
};
export const terminal = (j: { status: string }) =>
  ["COMPLETED", "FAILED", "CANCELLED"].includes(j.status);
