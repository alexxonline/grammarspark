from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ValidationError
from dotenv import load_dotenv
import httpx
import json
import os

load_dotenv()

# One client for the app's lifetime so OpenRouter connections (TCP + TLS) are reused
http_client: httpx.AsyncClient

@asynccontextmanager
async def lifespan(app: FastAPI):
    global http_client
    http_client = httpx.AsyncClient(timeout=60.0)
    yield
    await http_client.aclose()

app = FastAPI(lifespan=lifespan)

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

class MissingSuggestion(BaseModel):
    category: str
    suggestion: str

class MissingResponse(BaseModel):
    suggestions: list[MissingSuggestion]

class GrammarError(BaseModel):
    original: str
    suggestion: str
    explanation: str

class ReadabilityMetrics(BaseModel):
    reading_level: str
    sentence_complexity: str
    passive_voice_density: str
    jargon_density: str
    fluff_score: str
    readability_score: float

DEFAULT_METRICS = ReadabilityMetrics(
    reading_level="High School",
    sentence_complexity="Moderate",
    passive_voice_density="Low",
    jargon_density="Minimal",
    fluff_score="Concise",
    readability_score=50.0
)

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
MODEL = "google/gemini-3.8-flash"

def get_auth_headers() -> dict[str, str]:
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")
    return {"Authorization": f"Bearer {api_key}"}

def build_payload(system_prompt: str, text: str, temperature: float, json_mode: bool = False, stream: bool = False) -> dict:
    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": text}
        ],
        "temperature": temperature,
        # These tasks don't need deep reasoning; thinking tokens are the main source of latency
        "reasoning": {"effort": "low", "exclude": True},
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    if stream:
        payload["stream"] = True
    return payload

async def complete(payload: dict) -> str:
    response = await http_client.post(OPENROUTER_API_URL, headers=get_auth_headers(), json=payload)
    if response.status_code != 200:
        raise HTTPException(status_code=response.status_code, detail="OpenRouter API error")
    return response.json()["choices"][0]["message"]["content"]

async def open_stream(payload: dict) -> httpx.Response:
    request = http_client.build_request("POST", OPENROUTER_API_URL, headers=get_auth_headers(), json=payload)
    response = await http_client.send(request, stream=True)
    if response.status_code != 200:
        await response.aclose()
        raise HTTPException(status_code=response.status_code, detail="OpenRouter API error")
    return response

async def stream_content(response: httpx.Response) -> AsyncIterator[str]:
    """Yields content deltas from an OpenRouter SSE stream."""
    try:
        async for line in response.aiter_lines():
            if not line.startswith("data: "):
                continue
            data = line[len("data: "):].strip()
            if data == "[DONE]":
                break
            try:
                chunk = json.loads(data)
            except json.JSONDecodeError:
                continue
            if "error" in chunk:
                raise RuntimeError(chunk["error"].get("message", "OpenRouter stream error"))
            choices = chunk.get("choices") or []
            if choices:
                delta = choices[0].get("delta", {}).get("content")
                if delta:
                    yield delta
    finally:
        await response.aclose()

def parse_json(content: str):
    content = content.strip()
    if content.startswith("```"):
        content = content.split("\n", 1)[1] if "\n" in content else ""
        content = content.rsplit("```", 1)[0]
    return json.loads(content)

class StreamingObjectExtractor:
    """Pulls complete objects out of a JSON document while it is still streaming.

    Returns (depth, object) pairs: depth 1 is an object value of the root (e.g. "metrics"),
    depth 2 is an object inside a root-level array (e.g. an item of "errors").
    """

    def __init__(self):
        self.buffer = ""
        self.pos = 0
        self.depth = 0
        self.in_string = False
        self.escape = False
        self.starts: dict[int, int] = {}

    def feed(self, chunk: str) -> list[tuple[int, dict]]:
        self.buffer += chunk
        found = []
        while self.pos < len(self.buffer):
            ch = self.buffer[self.pos]
            if self.in_string:
                if self.escape:
                    self.escape = False
                elif ch == "\\":
                    self.escape = True
                elif ch == '"':
                    self.in_string = False
            elif ch == '"':
                self.in_string = True
            elif ch in "{[":
                if ch == "{" and self.depth in (1, 2):
                    self.starts[self.depth] = self.pos
                self.depth += 1
            elif ch in "}]":
                self.depth -= 1
                start = self.starts.pop(self.depth, None) if ch == "}" else None
                if start is not None:
                    try:
                        obj = json.loads(self.buffer[start:self.pos + 1])
                        if isinstance(obj, dict):
                            found.append((self.depth, obj))
                    except json.JSONDecodeError:
                        pass
            self.pos += 1
        return found

def ndjson(event: dict) -> str:
    return json.dumps(event) + "\n"

ANALYZE_PROMPT = """You are an English grammar and readability expert. Analyze the given text and return a JSON response with two parts:

1. READABILITY METRICS:
- reading_level: one of "Elementary", "Middle School", "High School", "College", "Graduate"
- sentence_complexity: one of "Simple", "Moderate", "Complex"
- passive_voice_density: one of "Low", "Medium", "High"
- jargon_density: one of "Minimal", "Moderate", "Heavy"
- fluff_score: one of "Concise", "Moderate", "Verbose"
- readability_score: a number from 0-100 where 0 is very hard to read and 100 is very easy to read

2. GRAMMAR ERRORS - For each error found, in the order they appear in the text, provide:
- original: the exact text with the error, copied verbatim from the input
- suggestion: the corrected version
- explanation: brief explanation of the error (at most 15 words)

Return a JSON object with the "metrics" object first, then the "errors" array. Example:
{
  "metrics": {
    "reading_level": "High School",
    "sentence_complexity": "Moderate",
    "passive_voice_density": "Low",
    "jargon_density": "Minimal",
    "fluff_score": "Concise",
    "readability_score": 75
  },
  "errors": [
    {
      "original": "He go to school",
      "suggestion": "He goes to school",
      "explanation": "Subject-verb agreement error."
    }
  ]
}

Only return the JSON object, no additional text."""

@app.post("/api/analyze")
async def analyze_text(request: AnalyzeRequest):
    """Streams NDJSON events: {"type": "metrics"}, {"type": "grammar_error"} and, on failure, {"type": "fail"}."""
    response = await open_stream(build_payload(ANALYZE_PROMPT, request.text, 0.1, json_mode=True, stream=True))

    async def events() -> AsyncIterator[str]:
        extractor = StreamingObjectExtractor()
        metrics_sent = False
        errors_seen = 0

        def grammar_error_event(item) -> str | None:
            try:
                return ndjson({"type": "grammar_error", "error": GrammarError(**item).model_dump()})
            except (ValidationError, TypeError):
                return None

        try:
            async for delta in stream_content(response):
                for depth, obj in extractor.feed(delta):
                    if depth == 1 and not metrics_sent:
                        try:
                            yield ndjson({"type": "metrics", "metrics": ReadabilityMetrics(**obj).model_dump()})
                            metrics_sent = True
                        except ValidationError:
                            pass
                    elif depth == 2:
                        errors_seen += 1
                        event = grammar_error_event(obj)
                        if event:
                            yield event
        except (RuntimeError, httpx.HTTPError) as e:
            yield ndjson({"type": "fail", "message": str(e) or "OpenRouter stream error"})
            return

        # Fall back to parsing the whole document for anything the incremental pass missed
        try:
            result = parse_json(extractor.buffer)
            if not metrics_sent:
                yield ndjson({"type": "metrics", "metrics": ReadabilityMetrics(**result.get("metrics", {})).model_dump()})
                metrics_sent = True
            for item in result.get("errors", [])[errors_seen:]:
                event = grammar_error_event(item)
                if event:
                    yield event
        except (json.JSONDecodeError, ValidationError, TypeError, AttributeError):
            pass
        if not metrics_sent:
            yield ndjson({"type": "metrics", "metrics": DEFAULT_METRICS.model_dump()})

    return StreamingResponse(events(), media_type="application/x-ndjson")

@app.post("/api/tone")
async def change_tone(request: ToneRequest):
    """Streams the rewritten text as plain text chunks."""
    tone_key = request.tone.lower()
    tone_prompt = TONE_PROMPTS.get(tone_key)
    if not tone_prompt:
        raise HTTPException(status_code=400, detail=f"Unknown tone: {request.tone}")
    
    system_prompt = f"""{tone_prompt}

Only return the rewritten text, no additional explanation or commentary."""

    response = await open_stream(build_payload(system_prompt, request.text, 0.7, stream=True))
    return StreamingResponse(stream_content(response), media_type="text/plain; charset=utf-8")

MISSING_PROMPT = """You are a writing improvement expert. Analyze the given text and identify what's missing to make it more complete and effective. 

For each suggestion, provide:
- category: one of "Counterarguments", "Clarifications", "Missing Examples", "Missing CTA"
- suggestion: specific, actionable suggestion

Return a JSON object with "suggestions" array. Example:
{
  "suggestions": [
    {
      "category": "Counterarguments",
      "suggestion": "Address the potential objection that this approach might be too expensive"
    },
    {
      "category": "Missing Examples",
      "suggestion": "Add a concrete example of how this works in practice"
    }
  ]
}

Focus on meaningful improvements. If nothing significant is missing for a category, skip it. Return at most 8 suggestions total.

Only return the JSON object, no additional text."""

@app.post("/api/missing", response_model=MissingResponse)
async def analyze_missing(request: AnalyzeRequest):
    content = await complete(build_payload(MISSING_PROMPT, request.text, 0.3, json_mode=True))

    try:
        result = parse_json(content)
        suggestions = []
        for s in result.get("suggestions", []):
            try:
                suggestions.append(MissingSuggestion(**s))
            except (ValidationError, TypeError):
                continue
        return MissingResponse(suggestions=suggestions)
    except (json.JSONDecodeError, AttributeError):
        return MissingResponse(suggestions=[])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
