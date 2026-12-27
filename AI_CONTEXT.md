# AI_CONTEXT — Parametric Studio

## Стек и структура проекта
- **Backend:** `backend/dev_server.py` (http://127.0.0.1:8000/frontend/studio.html, `POST /api/export-dxf`).
- **Core:** `core/heightmap.js` и зеркальный `core/heightmap.py` (6 режимов: `waves` Поток, `dunes` Дюны, `voronoi` Аура, `noise` Органика, `fluting` Рифление, `heightmap` своя карта; параметры: `frequency`, `amplitude`, `angle`, `phase`, `warp`, `flipH`, `flipV`, `invert`).
- **Frontend (модульный):**
  - `frontend/studio.html` — чистая разметка, левая/правая панели, импорт-мап для Three.js, баннер несовпадения толщины фанеры (`#thick-mismatch-notice`).
  - `frontend/studio.css` — оранжевая тема (`#ea580c`), оформленный вьюпорт в рамке с плавающей панелью кнопок (`Взрыв-схема`, `Сброс вида`, `Скачать DXF`).
  - `frontend/app.js` — состояние `params`, UI, синхронизация 3D и раскроя, защита от разной толщины `bpThick !== slatThick`.
  - `frontend/nesting.js` — раскрой с реальными профилями ламелей и крюков, интерактивный холст, отдельный лист `Задняя панель (BP)` с пазами, запись `params.layout`.
  - `frontend/viewer.js` — 3D-сцена Three.js:
    - Вертикальные рейки по умолчанию, лицом на нас (`+Z`), крюками назад (`-Z`). Поворот для вертикальных: `rotation.order = 'YXZ'`, `rotation.z = Math.PI / 2`, `rotation.y = Math.PI / 2`.
    - Материалы (`plywood`, `wood`, `metal`, `plastic`) и выбор цветов (`slatColor`, `bpColor`).
    - Кнопка `Взрыв-схема` (`toggleExplode()`): отодвигает BP назад (`-Z`) и выдвигает ламели вперёд (`+Z`).
- **Exports:** `exports/export_dxf.py` (`ezdxf`). **Важно:** `backend/dev_server.py` импортирует `build_slats_dxf(params, out_path)`.

## Станок и ограничения производства
- **Станок:** Woodtec H2030C (6 кВт, воздух), лимит рабочего поля **3000×2000 мм**.
- **ПО для УП:** Vectric Aspire / ArtCAM 2018.
- **Единицы DXF:** обязательно `doc.header["$INSUNITS"] = 4` и `doc.header["$MEASUREMENT"] = 1` (миллиметры).
- **Слои DXF:** `CUT` (ламели с крюками/шипами), `ENGRAVE` (номера деталей), `BACKPLATE` (задняя панель и сквозные пазы), `SHEET` (рамка листа).

## Геометрия замков («папа–мама»)
- Папа — выступ на тыльной кромке ламели, мама — сквозной паз в задней панели (`BP`).
- 2 режима: **`lhook` (L-Hook с носиком)** и **`tenon` (прямой шип «папа–мама»)**. (T-Hook убраны).
- **Критичная формула:**
  - `neck = bpThick + clearance` — прорезь (шейка) под заднюю панель с учётом зазора на ЛКП.
  - Для `lhook`: общий вылет `hd = neck + lipThick`.
  - Для `tenon`: общий вылет `hd = neck`.
  - Паз в BP: ширина `slatThick + clearance`, длина `hookWidth + clearance + (lip if lhook else 0)`.
- Настройки крюков находятся **только** в левой вкладке **«Крюки»** (`data-panel="hooks"`).

## Backlog (следующие шаги)
- Генерация Dogbones для пазов и углов крюков в `exports/export_dxf.py`.
- Проверка поворота на 90° (`rot: 90`) для ламелей с крюками в `nesting.js` и `export_dxf.py`.
- Проверка и выравнивание отступов/сброса кэша модулей при новых правках (`?v=`).
