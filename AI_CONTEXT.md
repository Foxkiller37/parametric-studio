# AI_CONTEXT — Параметрический конфигуратор стен

## 1. Цель проекта
Браузерный 3D-конфигуратор реечных параметрических стен (референс: formuco.com).
На первом этапе разворачивается как изолированный проект (песочница),
затем интегрируется в основной Django-сайт.

## 2. Стек и ограничения
- Backend: Django + DRF (хранение параметров в `JSONField`, генерация DXF/SVG через `ezdxf` / `svgwrite`).
- Frontend: Three.js + OrbitControls + Canvas 2D (live heightmap & preview раскроя).
- Хостинг: shared-хостинг Beget (учитывать ограничения по ресурсам/фоновым задачам).
- ЧПУ-ограничения: рабочее поле станка Woodtec H2030C (безопасный предел `2970 × 2970 мм`).

## 3. Структура модулей
- [x] `core/params_schema.json` — единый JSON-контракт параметров проекта
- [x] `core/heightmap.js` — математика рельефа (waves, noise, voronoi, musgrave, fluting, heightmap) + `baseDepth = 50 мм`
- [x] `core/heightmap.py` — порт математики рельефа на Python для бэкенда/экспорта + `baseDepth = 50 мм`
- [x] `frontend/viewer.js` — 3D-сцена Three.js + оверлей Depth Map (синхронизирован с `sampleDepthMm`)
- [x] `frontend/studio.html` — левый и правый рейлы, единая вкладка «Рельеф», правая панель «Раскладка / ЧПУ / Экспорт», интерактивный «Холст раскроя» с реальным профилем ламелей
- [x] `exports/export_dxf.py` — экспорт контуров (слой CUT) и маркировки деталей (слой ENGRAVE)
- [x] `backend/dev_server.py` — локальный dev-сервер с эндпоинтом `POST /api/export-dxf`
- [ ] `backend/models.py` / `views.py` — Django API для сохранения `params_json`

## 4. Текущая точка остановки (подсказки)
- **Последний коммит:** `feat(nesting): draw real slat relief profiles in nesting preview and sheet canvas`.
- **Что сделано:**
  - В правой панели («Раскладка / ЧПУ / Экспорт») и на большом «Холсте раскроя» вместо прямоугольников теперь отрисовываются **реальные волнистые профили** каждой ламели (с учётом `baseDepth = 50 мм`, `maxDepth` и поворота на 90°).
  - Настроен сбор ручных сдвигов и поворотов деталей в `params.layout`.
- **ВАЖНО про запуск (почему не работал DXF):**
  - Обычный `python -m http.server 8000` **не умеет** отдавать DXF!
  - Запускать только через: `py backend/dev_server.py` → `http://127.0.0.1:8000/frontend/studio.html`.
- **Следующий шаг:**
  1. Проверить скачивание DXF через `py backend/dev_server.py`.
  2. Научить `exports/export_dxf.py` читать ручные координаты и повороты из `params["layout"]`.
  3. Передать загруженную картинку карты высот (heightmap) на Python-бэкенд для экспорта в DXF.
