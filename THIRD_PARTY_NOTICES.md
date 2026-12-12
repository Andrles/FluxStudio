# Сторонние компоненты

FLUX Studio использует flux3-mlx, MLX/MLX Metal, FastAPI, Uvicorn, Pillow, Hugging Face Hub, React, Vite, Lucide и другие зависимости проверенного Python-окружения. Сборка автономного runtime выполняется PyInstaller.

- Текст лицензии движка flux3-mlx: [Apache-2.0](docs/licenses/flux3-mlx-APACHE-2.0.txt).
- Условия весов: [FLUX Kommunity License](docs/licenses/FLUX-Kommunity-License.md). Веса не включены в установщик и скачиваются отдельно по явному действию пользователя.
- Проверенные версии Python-пакетов: [backend/requirements-existing.txt](backend/requirements-existing.txt).
- Зафиксированные версии frontend-зависимостей: [frontend/package-lock.json](frontend/package-lock.json).

Автономная .app сохраняет метаданные Python-пакетов и поставляемые ими тексты лицензий в `Contents/Resources/runtime/FluxBackend/_internal`, включая каталоги `*.dist-info`. Лицензии движка и весов дополнительно находятся в `Contents/Resources/project/docs/licenses`.

Эти уведомления не заменяют условия правообладателей компонентов. Названия FLUX и Black Forest Labs принадлежат соответствующим правообладателям; проект независим от них.
