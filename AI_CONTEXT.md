# AI_CONTEXT — Parametric Studio

## Стек и структура проекта
- **Backend:** `backend/dev_server.py` (локальный сервер на `http://127.0.0.1:8000/frontend/studio.html`, endpoint `POST /api/export-dxf`).
- **Core:** `core/heightmap.js`, `core/heightmap.py`, `core/params_schema.json`.
- **Frontend (модульный):**
  - `frontend/studio.html` — чистая разметка (~300 строк), без встроенных стилей и JS. Обязателен `<script type="importmap">` для `three` и `three/addons/`.
  - `frontend/studio.css` — единая оранжевая тема Formuco (`#ea580c`), левый и правый рейлы, аккордеоны.
  - `frontend/app.js` — состояние `params`, UI, 6 режимов рельефа + загрузка своей карты высот, Flip H/V, Invert, защита от разной толщины фанеры (`bpThick !== slatThick` -> баннер `#thick-mismatch-notice` с кнопкой синхронизации).
  - `frontend/nesting.js` — нестинг с реальными профилями ламелей, интерактивный холст раскроя (drag/rotate/zoom), всегда видимые номера деталей, отдельный лист `Задняя панель (BP)` с точными пазами, запись `params.layout`.
  - `frontend/viewer.js` — 3D-сцена Three.js.
- **Exports:** `exports/export_dxf.py` (использует `ezdxf`). **Важно:** `backend/dev_server.py` импортирует функцию `build_slats_dxf(params, out_path)`.

## Станок и ограничения производства
- **Станок:** Woodtec H2030C (6 кВт, воздух), лимит поля для нестинга **2970×2970 мм**.
- **ПО для УП:** Vectric Aspire / ArtCAM 2018.
- **Единицы DXF:** обязательно прописывать `doc.header["$INSUNITS"] = 4` и `doc.header["$MEASUREMENT"] = 1` (миллиметры), иначе Aspire масштабирует в 1000 раз.
- **Слои DXF:** `CUT` (контуры ламелей с крюками/шипами), `ENGRAVE` (номера деталей), `BACKPLATE` (контур задней панели и сквозные пазы), `SHEET` (рамка листа).

## Геометрия замков («папа–мама»)
- Папа — выступ на тыльной кромке ламели, мама — сквозной паз в задней панели (`BP`).
- Поддерживаются 2 режима: **`lhook` (L-Hook с носиком)** и **`tenon` (прямой шип «папа–мама»)**. (Режимы T-Hook убраны).
- **Критичная формула:**
  - `neck = bpThick + clearance` — прорезь (шейка) под заднюю панель с учётом зазора на ЛКП.
  - Для `lhook`: общий вылет `hd = neck + lipThick`.
  - Для `tenon`: общий вылет `hd = neck`.
  - Ширина паза в BP: `slatThick + clearance`.
  - Длина паза в BP: `hookWidth + clearance + (lip if lhook else 0)`.
- Настройки крюков находятся **только** в левой вкладке **«Крюки»** (`data-panel="hooks"`), без дублей во вкладках «Рейки» и правой панели.

## Что можно делать дальше (backlog)
- Синхронизировать отображение крюков и пазов в 3D-сцене (`frontend/viewer.js`).
- Добавить генерацию Dogbones для пазов и углов крюков в `exports/export_dxf.py`.
- Проверить поворот на 90° (`rot: 90`) для ламелей с крюками в `nesting.js` и `export_dxf.py`.
