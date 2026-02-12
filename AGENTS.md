## Intro
- Use Preact and a router solution for front. Client side components only.
- Use Python FastAPI for backend
- Always use virtualenv in gs-back/.venv for backend work.
- Always test your changes compiles when touching frontend code.

## Running the Application
- Backend runs on port 8001 (port 8000 is used by another service)
- To start backend: `cd gs-back && .venv/Scripts/python.exe main.py`
- To start frontend: `cd gs-front && npm run dev`
- Vite dev server proxies /api requests to backend at http://localhost:8001

## Grammar Analyzer
- Uses OpenRouter API with google/gemini-3-flash-preview model
- Requires OPENROUTER_API_KEY environment variable (.env file has it)
- API endpoint: POST /api/analyze
- Returns grammar errors with original text, suggestions, explanations, and character positions
- IMPORTANT: The AI's character indices (start_index, end_index) are often inaccurate. The frontend must correct these by searching for the actual position of `error.original` in the text. Use a position-tracking approach to handle duplicate words correctly - each occurrence needs its own position tracked to avoid all errors pointing to the first occurrence.

## Frontend Tips
- Use contenteditable div for text editors that need inline styling/highlighting (not textarea)
- When checking refs for conditional UI (like disabling a button), use state instead of ref.current - refs don't trigger re-renders
- For contenteditable placeholders, use CSS `:empty::before` with `attr(data-placeholder)`
- When storing JSON in HTML data attributes, use `btoa(encodeURIComponent(json))` to encode and `JSON.parse(decodeURIComponent(atob(encoded)))` to decode - this avoids issues with quotes and special characters being corrupted by HTML escaping