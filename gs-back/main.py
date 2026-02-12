from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import httpx
import os

load_dotenv()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class AnalyzeRequest(BaseModel):
    text: str

class GrammarError(BaseModel):
    original: str
    suggestion: str
    explanation: str
    start_index: int
    end_index: int

class AnalyzeResponse(BaseModel):
    errors: list[GrammarError]

OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
MODEL = "google/gemini-3-flash-preview"

@app.post("/api/analyze", response_model=AnalyzeResponse)
async def analyze_text(request: AnalyzeRequest):
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")
    
    system_prompt = """You are an English grammar expert. Analyze the given text for grammar errors and return a JSON response.

For each error found, provide:
- original: the exact text with the error
- suggestion: the corrected version
- explanation: brief explanation of the error
- start_index: character position where the error starts (0-based)
- end_index: character position where the error ends (exclusive)

Return a JSON object with an "errors" array. If no errors found, return {"errors": []}.

Example output:
{
  "errors": [
    {
      "original": "He go to school",
      "suggestion": "He goes to school",
      "explanation": "Subject-verb agreement error. Third person singular requires 'goes'.",
      "start_index": 0,
      "end_index": 14
    }
  ]
}

Only return the JSON object, no additional text."""

    async with httpx.AsyncClient() as client:
        response = await client.post(
            OPENROUTER_API_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": MODEL,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": request.text}
                ],
                "temperature": 0.1
            },
            timeout=60.0
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail="OpenRouter API error")
        
        data = response.json()
        content = data["choices"][0]["message"]["content"]
        
        import json
        try:
            result = json.loads(content)
            return AnalyzeResponse(errors=result.get("errors", []))
        except json.JSONDecodeError:
            return AnalyzeResponse(errors=[])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
