# Локальный API

Базовый адрес: http://127.0.0.1:7863 . Машиночитаемая схема — GET /openapi.json, без внешнего Swagger CDN.

Сначала POST /api/session с заголовком `X-FLUX-Studio: 1`. Сохраните возвращённую cookie `flux_session`. Для всех изменений нужен тот же заголовок; Origin, если передан, должен быть http://127.0.0.1:7863. Cookie действует до перезапуска сервера, максимум сутки.

| Метод | Путь | Назначение |
|---|---|---|
| GET | /api/health | Готовность сервера и версия, без сессии |
| POST | /api/session | Создание локальной сессии |
| GET | /api/system | Система, версии, Metal, состояние worker, ошибки |
| POST | /api/models/cache/open | Открыть фиксированный кеш Hugging Face в Finder |
| DELETE | /api/history | Очистить завершённую историю и её изображения; подтверждение делает UI |
| GET | /api/models | Четыре модели и реальное состояние кеша |
| POST | /api/models/download | Явная загрузка `{model: 6bit/8bit/pup4bit/pup8bit}` |
| POST | /api/generate | Поставить генерацию в очередь |
| POST | /api/edit | Генерация с 1–10 управляемыми исходниками |
| GET | /api/jobs | Последние 100 задач |
| GET | /api/jobs/{id} | Состояние, параметры, результат |
| POST | /api/jobs/{id}/cancel | Отмена только принадлежащего приложению процесса |
| GET | /api/jobs/{id}/events | SSE: JSON задачи при изменении, heartbeat, закрытие в конечном состоянии |
| POST | /api/inputs | Multipart file, до 25 МБ |
| GET | /api/inputs/{id} | Нормализованный исходник |
| GET | /api/gallery | q, favorite, model, resolution, order, offset, limit |
| GET | /api/gallery/{id} | Метаданные изображения |
| PATCH | /api/gallery/{id} | `{favorite: true/false}` |
| DELETE | /api/gallery/{id} | Удалить запись, мастер и миниатюру; подтверждение делает UI |
| GET | /api/gallery/{id}/image | PNG; `thumbnail=true` для миниатюры |
| GET | /api/gallery/{id}/export | PNG/JPEG/WebP по `format` |
| POST | /api/gallery/{id}/edit | Создать управляемую копию для редактора |
| POST | /api/gallery/{id}/reveal | Показать мастер в Finder |
| GET/PATCH | /api/settings | Прочитать/сохранить типизированные настройки |
| GET/POST | /api/templates | Список/добавление шаблона `{name,prompt}` |
| POST | /api/logs/open | Открыть фиксированную папку логов |
| POST | /api/server/stop | Корректно остановить сервер, созданный scripts/server.py |

Пример тела генерации:

```json
{"prompt":"A wooden house at dawn","model":"6bit","width":1024,"height":768,"steps":16,"seed":42,"low_memory":true,"upsampler":null,"inputs":[]}
```

Поля запроса проверяются Pydantic, неизвестные поля отклоняются. Размеры: 256–2048, кратны 16, не более 2 097 152 пикселей. Шаги 1–50. Seed: null или целое 0–4294967295. `null` заменяется криптографически случайным seed до записи в очередь. Редактирование использует то же тело с UUID исходников. Произвольные файловые пути и модели не принимаются.

Ответ постановки: HTTP 202 и объект `{id,created,updated,status,payload,detail,favorite}`. `detail` пополняется фактическими шагами, временем и пиком MLX; процентов загрузки и прогноза завершения нет. Исходный промпт — payload.prompt, использованный движком — detail.prompt. Сохранены ревизия snapshot и параметры.

Ошибки: 400 — некорректная операция, неполная модель или файл; 401 — нет сессии; 403 — Origin/заголовок; 404 — неизвестный UUID; 409 — операция с незавершённой задачей; 413 — размер тела; 422 — валидация параметров. Тело ошибки содержит detail. Ошибка выполнения задачи хранится в detail.error и статусе FAILED. SSE сообщает её тем же объектом задачи. Повторный запуск — новая задача; отмена завершённой задачи возвращает её без изменения.
