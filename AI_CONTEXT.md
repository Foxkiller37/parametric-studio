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
- [ ] `core/heightmap.py` — порт математики рельефа на Python для бэкенда/экспорта
- [x] `frontend/viewer.js` — 3D-сцена Three.js + оверлей Depth Map (исправлен поворот вертикальных реек)
- [x] `frontend/studio.html` — UI с ползунками и превью Live 2D Relief (исправлен синтаксис шаблонной строки)
- [ ] `backend/models.py` / `views.py` — Django API для сохранения `params_json`
- [ ] `exports/export_dxf.py` — экспорт контуров и маркировки деталей (Part Labels)

## 4. Текущая точка остановки
- **Последний коммит:** `fix(frontend): fix slat rotation and template string syntax in studio.html`.
- **Что сделано:** рабочий MVP фронтенда в браузере (3D-вьюпорт + 2D heightmap + Depth Map + симметрия + вертикальная/горизонтальная ориентация).
- **Следующий шаг:** выбрать направление — (А) `exports/export_dxf.py` + `core/heightmap.py` для генерации реальных DXF-контуров реек, либо (Б) `backend/` (Django API для сохранения проектов).
- **Известные проблемы / TODO:** нет.
