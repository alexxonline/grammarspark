# GrammarSpark

![GrammarSpark Screenshot](screenshot.png)

An AI-powered writing assistant that helps you improve your text with grammar analysis, readability metrics, tone adjustments, and content suggestions.

## Features

- **Grammar Analysis** - Detects grammar errors with suggestions and explanations
- **Readability Metrics** - Analyzes reading level, sentence complexity, passive voice, jargon, and more
- **Tone Rewriting** - Rewrite text in 15 different tones (casual, professional, persuasive, etc.)
- **What's Missing** - Identifies counterarguments, clarifications, examples, and CTAs that could strengthen your writing

## Tech Stack

- **Backend**: Python FastAPI with OpenRouter API (Google Gemini 3.8 Flash, `google/gemini-3.8-flash`)
- **Frontend**: Preact with Vite

## Prerequisites

- Python 3.10+
- Node.js 18+
- OpenRouter API key

## Setup

1. Clone the repository
2. Create a `.env` file in `gs-back/` with your OpenRouter API key:
   ```
   OPENROUTER_API_KEY=your_api_key_here
   ```

## Running the Application

### Backend

Linux / macOS / WSL:

```bash
cd gs-back
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python main.py
```

Windows:

```bash
cd gs-back
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python main.py
```

Backend runs on http://localhost:8001

### Frontend

```bash
cd gs-front
npm install
npm run dev
```

Frontend runs on http://localhost:5173 and proxies `/api` requests to the backend.

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/analyze` | POST | Analyze text for grammar errors and readability metrics |
| `/api/tone` | POST | Rewrite text in a specified tone |
| `/api/missing` | POST | Identify missing content suggestions |

## License

MIT
