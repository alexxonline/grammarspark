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