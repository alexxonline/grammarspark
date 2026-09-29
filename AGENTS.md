## Stack
- Frontend: Preact + Vite in gs-front, client-side components only. Always run `npm run build` to check it compiles after touching frontend code.
- Backend: Python FastAPI in gs-back. Always use the virtualenv in gs-back/.venv.

## Running
- Backend runs on port 8001 (port 8000 is used by another service): `cd gs-back && .venv/bin/python main.py` (Windows: `.venv/Scripts/python.exe`)
- Frontend: `cd gs-front && npm run dev`. Vite proxies /api to the backend.
- OPENROUTER_API_KEY lives in gs-back/.env.

## Backend
- All AI endpoints (/api/analyze, /api/tone, /api/missing) call OpenRouter with the `MODEL` in main.py, through the shared helpers `build_payload`, `complete`, `open_stream` and `stream_content`.
- Reuse the shared `http_client` created in the FastAPI lifespan. Keep `reasoning.effort` low and use `json_mode=True` for structured output; both matter for latency.
- /api/analyze streams NDJSON: `metrics` first, then one `grammar_error` per error, or `fail`. /api/tone streams plain text. /api/missing returns plain JSON.
- Always provide fallback values when parsing AI output fails.

## Frontend
- The AI does NOT return character positions. `locateError` in app.tsx finds each `error.original` by searching from the start of the text and skipping occurrences that overlap errors already located, so duplicate words each get their own position.
- The editor is a contenteditable div, and highlights are rebuilt as innerHTML. Error data is stored in `data-error` as `btoa(encodeURIComponent(json))`.
- Update the light mode media query when adding new panels or components.
