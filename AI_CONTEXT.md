# AI_CONTEXT — Параметрический конфигуратор стен

## 1. Цель проекта
Браузерный 3D-конфигуратор реечных параметрических стен (референс: formuco.com).
На первом этапе разворачивается как изолированный проект (песочница),
затем интегрируется в основной Django-сайт.

## 2. Стек и ограничения
- Backend: Django + DRF (хранение параметров в `JSONField`, генерация DXF/SVG через `ezdxf` / `svgwrite`).
- Frontend: Three.js + OrbitControls + Canvas 2D (live heightmap & preview реек).
- Хостинг: shared-хостинг Beget (учитывать ограничения по ресурсам/фоновым задачам).
- ЧПУ-ограничения: учитывать рабочее поле станка (безопасный предел `2970 × 2970 мм`).

## 3. Структура модулей
- [x] `core/params_schema.json` — единый JSON-контракт параметров проекта
- [x] `core/heightmap.js` — чистая математика рельефа (волны, кольца, noise, turbulence, симметрия)
- [x] `core/heightmap.py` — порт математики рельефа на Python для бэкенда/экспорта
- [x] `frontend/viewer.js` — 3D-сцена Three.js + оверлей Depth Map
- [x] `frontend/studio.html` — UI с ползунками, Live 2D Relief и кнопкой «Скачать DXF»
- [x] `exports/export_dxf.py` — экспорт контуров (слой CUT) и маркировки деталей (слой ENGRAVE)
- [x] `backend/dev_server.py` — локальный dev-сервер с эндпоинтом `POST /api/export-dxf`
- [ ] `backend/models.py` / `views.py` — Django API для сохранения `params_json`

## 4. Текущая точка остановки
- **Последний коммит:** `feat(dxf): add Python heightmap, DXF exporter, dev server and export button`.
- **Что сделано:** полный локальный цикл работает — 3D-вьюпорт, Live 2D Relief, генерация и скачивание DXF со слоями `CUT` и `ENGRAVE` по текущим ползункам.
- **Запуск локально:** `py backend/dev_server.py` → `http://127.0.0.1:8000/frontend/studio.html`.
- **Следующий шаг:** нестинг по листам 2440×1220 мм в `export_dxf.py` либо перенос в Django (модели + API).
- **Известные проблемы / TODO:** нет.
