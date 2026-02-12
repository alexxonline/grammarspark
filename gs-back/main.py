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

class ToneRequest(BaseModel):
    text: str
    tone: str

class GrammarError(BaseModel):
    original: str
    suggestion: str
    explanation: str
    start_index: int
    end_index: int

class AnalyzeResponse(BaseModel):
    errors: list[GrammarError]

class ToneResponse(BaseModel):
    text: str

TONE_PROMPTS = {
    "casual": "Rewrite the following text in a casual, relaxed tone. Use informal language, contractions, and a conversational style. Keep the same meaning but make it feel like you're talking to a friend.",
    "professional": "Rewrite the following text in a professional, formal tone. Use proper business language, avoid slang, and maintain a respectful and polished style suitable for workplace communications.",
    "direct": "Rewrite the following text in a direct, straightforward tone. Be concise and get straight to the point. Remove unnecessary words while preserving the core message.",
    "friendly": "Rewrite the following text in a warm, friendly tone. Use welcoming language, show enthusiasm, and make the reader feel comfortable and appreciated.",
    "empathetic": "Rewrite the following text in an empathetic, understanding tone. Show compassion and acknowledge the reader's feelings. Be supportive and validating.",
    "diplomatic": "Rewrite the following text in a diplomatic, tactful tone. Be considerate of different perspectives, use measured language, and avoid causing offense while still conveying your message.",
    "constructive": "Rewrite the following text in a constructive, helpful tone. Focus on solutions and positive outcomes. Provide actionable suggestions while being encouraging.",
    "confident": "Rewrite the following text in a confident, assured tone. Use decisive language, avoid hedging, and convey certainty and conviction in your message.",
    "assertive": "Rewrite the following text in an assertive, firm tone. State your position clearly and stand by it. Be bold without being aggressive.",
    "persuasive": "Rewrite the following text in a persuasive, compelling tone. Use rhetorical techniques, strong arguments, and emotional appeals to convince the reader.",
    "inspirational": "Rewrite the following text in an inspirational, motivating tone. Use uplifting language, powerful imagery, and encourage the reader to take action or believe in themselves.",
    "detailed": "Rewrite the following text with more detail and elaboration. Expand on key points, add relevant examples, and provide thorough explanations while maintaining clarity.",
    "instructive": "Rewrite the following text in an instructive, educational tone. Provide clear guidance, step-by-step explanations where appropriate, and help the reader understand the topic better.",
    "simplify": "Rewrite the following text in a simpler, more accessible way. Use plain language, shorter sentences, and avoid jargon. Make it easy for anyone to understand.",
    "shorten": "Rewrite the following text to be shorter and more concise. Remove redundant phrases, combine ideas where possible, and deliver the message in fewer words while preserving the essential meaning.",
}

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

@app.post("/api/tone", response_model=ToneResponse)
async def change_tone(request: ToneRequest):
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")
    
    tone_key = request.tone.lower()
    tone_prompt = TONE_PROMPTS.get(tone_key)
    if not tone_prompt:
        raise HTTPException(status_code=400, detail=f"Unknown tone: {request.tone}")
    
    system_prompt = f"""{tone_prompt}

Only return the rewritten text, no additional explanation or commentary."""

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
                "temperature": 0.7
            },
            timeout=60.0
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail="OpenRouter API error")
        
        data = response.json()
        content = data["choices"][0]["message"]["content"]
        
        return ToneResponse(text=content)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
