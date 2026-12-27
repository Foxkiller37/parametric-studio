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
- [x] `core/heightmap.js` — математика рельефа (waves, noise, voronoi, musgrave, fluting, heightmap) + `baseDepth = 50 мм`
- [x] `core/heightmap.py` — порт математики рельефа на Python для бэкенда/экспорта + `baseDepth = 50 мм`
- [x] `frontend/viewer.js` — 3D-сцена Three.js + оверлей Depth Map (синхронизирован с `sampleDepthMm`)
- [x] `frontend/studio.html` — светлый CAD-UI, рейл вкладок, глобальные подсказки `?`, единая вкладка «Рельеф» с 2D-картой и «Движком текстур»
- [x] `exports/export_dxf.py` — экспорт контуров (слой CUT) и маркировки деталей (слой ENGRAVE)
- [x] `backend/dev_server.py` — локальный dev-сервер с эндпоинтом `POST /api/export-dxf`
- [ ] `backend/models.py` / `views.py` — Django API для сохранения `params_json`

## 4. Текущая точка остановки
- **Последний коммит:** `feat(relief): unify Relief tab, fix sampleDepthMm import and enforce 50mm baseDepth`.
- **Что сделано:**
  - Светлая тема и вертикальный рейл навигации (Лист / Стена / Рейки / Рельеф).
  - Карточка 2D-карты рельефа и «Движок текстур» (6 генераторов, Flip H/V, Invert, загрузка картинки) объединены во вкладке «Рельеф» без дублей.
  - Исправлен регистр импорта `sampleDepthMm` в `frontend/viewer.js` — все 6 режимов синхронно работают в 2D и 3D.
  - Добавлен ползунок «Мин. вылет (База)» (по умолчанию `50 мм`) с защитой от выхода ламелей в ноль.
- **Запуск локально:** `py backend/dev_server.py` → `http://127.0.0.1:8000/frontend/studio.html`.
- **Следующий шаг:** передача загруженной карты высот в экспорт DXF на Python, нестинг по листам или перенос в Django.
