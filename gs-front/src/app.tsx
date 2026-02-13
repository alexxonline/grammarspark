import { useState, useCallback, useRef, useEffect } from 'preact/hooks'
import './app.css'

interface GrammarError {
  original: string
  suggestion: string
  explanation: string
  start_index: number
  end_index: number
}

interface ReadabilityMetrics {
  reading_level: string
  sentence_complexity: string
  passive_voice_density: string
  jargon_density: string
  fluff_score: string
  readability_score: number
}

interface MissingSuggestion {
  category: string
  suggestion: string
}

const TONES = [
  { key: 'casual', label: 'Casual' },
  { key: 'professional', label: 'Professional' },
  { key: 'direct', label: 'Direct' },
  { key: 'friendly', label: 'Friendly' },
  { key: 'empathetic', label: 'Empathetic' },
  { key: 'diplomatic', label: 'Diplomatic' },
  { key: 'constructive', label: 'Constructive' },
  { key: 'confident', label: 'Confident' },
  { key: 'assertive', label: 'Assertive' },
  { key: 'persuasive', label: 'Persuasive' },
  { key: 'inspirational', label: 'Inspirational' },
  { key: 'detailed', label: 'Detailed' },
  { key: 'instructive', label: 'Instructive' },
  { key: 'simplify', label: 'Simplify it' },
  { key: 'shorten', label: 'Shorten it' },
] as const

type ToneKey = typeof TONES[number]['key']

export function App() {
  const [errors, setErrors] = useState<GrammarError[]>([])
  const [metrics, setMetrics] = useState<ReadabilityMetrics | null>(null)
  const [loading, setLoading] = useState(false)
  const [missingLoading, setMissingLoading] = useState(false)
  const [toneLoading, setToneLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hasText, setHasText] = useState(false)
  const [missingSuggestions, setMissingSuggestions] = useState<MissingSuggestion[]>([])
  const editorRef = useRef<HTMLDivElement>(null)
  const [plainText, setPlainText] = useState('')
  const [wordCount, setWordCount] = useState(0)

  const changeTone = useCallback(async (tone: ToneKey) => {
    const text = editorRef.current?.textContent || ''
    if (!text.trim()) return
    
    setToneLoading(tone)
    setError(null)
    
    try {
      const response = await fetch('/api/tone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, tone })
      })
      
      if (!response.ok) {
        throw new Error('Failed to change tone')
      }
      
      const data = await response.json()
      if (editorRef.current) {
        editorRef.current.textContent = data.text
        setPlainText(data.text)
        setWordCount(data.text.trim().split(/\s+/).filter(Boolean).length)
      }
      setErrors([])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setToneLoading(null)
    }
  }, [])

  const correctErrorIndices = useCallback((apiErrors: GrammarError[], text: string): GrammarError[] => {
    const sortedByApiIndex = [...apiErrors].sort((a, b) => a.start_index - b.start_index)
    const correctedErrors: GrammarError[] = []
    const usedPositions = new Set<number>()
    
    sortedByApiIndex.forEach(err => {
      let actualStart = -1
      
      const apiStart = Math.max(0, Math.min(err.start_index, text.length - 1))
      const searchStart = Math.max(0, apiStart - 10)
      const nearbyIndex = text.indexOf(err.original, searchStart)
      if (nearbyIndex !== -1 && Math.abs(nearbyIndex - apiStart) <= 20) {
        actualStart = nearbyIndex
      }
      
      if (actualStart === -1) {
        let searchPos = 0
        while (searchPos < text.length) {
          const foundIndex = text.indexOf(err.original, searchPos)
          if (foundIndex === -1) break
          
          let alreadyUsed = false
          for (const used of usedPositions) {
            if (foundIndex >= used && foundIndex < used + err.original.length) {
              alreadyUsed = true
              break
            }
            if (used >= foundIndex && used < foundIndex + err.original.length) {
              alreadyUsed = true
              break
            }
          }
          
          if (!alreadyUsed) {
            actualStart = foundIndex
            break
          }
          searchPos = foundIndex + 1
        }
      }
      
      if (actualStart !== -1) {
        correctedErrors.push({
          ...err,
          start_index: actualStart,
          end_index: actualStart + err.original.length
        })
        usedPositions.add(actualStart)
      }
    })
    
    return correctedErrors
  }, [])

  const analyzeText = useCallback(async () => {
    const text = editorRef.current?.textContent || ''
    if (!text.trim()) return
    
    setLoading(true)
    setError(null)
    setErrors([])
    setMissingSuggestions([])

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      })

      if (!response.ok) {
        throw new Error('Failed to analyze text')
      }

      const data = await response.json()
      const corrected = correctErrorIndices(data.errors, text)
      setErrors(corrected)
      setMetrics(data.metrics)
      setPlainText(text)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [correctErrorIndices])

  const analyzeMissing = useCallback(async () => {
    const text = editorRef.current?.textContent || ''
    if (!text.trim()) return
    
    setMissingLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/missing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      })

      if (!response.ok) {
        throw new Error('Failed to analyze text')
      }

      const data = await response.json()
      setMissingSuggestions(data.suggestions)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setMissingLoading(false)
    }
  }, [])

  useEffect(() => {
    if (errors.length > 0 && editorRef.current && plainText) {
      const sortedErrors = [...errors].sort((a, b) => a.start_index - b.start_index)
      let html = ''
      let lastIndex = 0

      sortedErrors.forEach((err) => {
        if (err.start_index > lastIndex) {
          html += escapeHtml(plainText.slice(lastIndex, err.start_index))
        }
        const escapedOriginal = escapeHtml(plainText.slice(err.start_index, err.end_index))
        const encodedErr = btoa(encodeURIComponent(JSON.stringify(err)))
        html += `<span class="grammar-error" data-error="${encodedErr}" title="${escapeHtml(err.suggestion)}\n\n${escapeHtml(err.explanation)}">${escapedOriginal}</span>`
        lastIndex = err.end_index
      })

      if (lastIndex < plainText.length) {
        html += escapeHtml(plainText.slice(lastIndex))
      }

      editorRef.current.innerHTML = html
    }
  }, [errors, plainText])

  const handleErrorClick = useCallback((e: Event) => {
    const target = e.target as HTMLElement
    const errorSpan = target.closest('.grammar-error') as HTMLElement | null
    if (!errorSpan) return

    const dataError = errorSpan.getAttribute('data-error')
    if (!dataError) return

    try {
      const err: GrammarError = JSON.parse(decodeURIComponent(atob(dataError)))
      const currentText = editorRef.current?.textContent || ''
      const newText = currentText.slice(0, err.start_index) + err.suggestion + currentText.slice(err.end_index)
      
      if (editorRef.current) {
        editorRef.current.textContent = newText
      }
      
      setErrors(prev => {
        const updated = prev.filter(e => e.start_index !== err.start_index || e.end_index !== err.end_index)
        if (updated.length === 0) {
          setPlainText('')
          return []
        }
        const offset = err.suggestion.length - (err.end_index - err.start_index)
        const adjusted = updated.map(e => {
          if (e.start_index > err.end_index) {
            return { ...e, start_index: e.start_index + offset, end_index: e.end_index + offset }
          }
          return e
        })
        setPlainText(newText)
        return adjusted
      })
    } catch {
      console.error('Failed to parse error data')
    }
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (editor) {
      editor.addEventListener('click', handleErrorClick)
      return () => editor.removeEventListener('click', handleErrorClick)
    }
  }, [handleErrorClick])

  const handleInput = () => {
    const text = editorRef.current?.textContent || ''
    setHasText(!!text.trim())
    setWordCount(text.trim().split(/\s+/).filter(Boolean).length)
    if (errors.length > 0) {
      setErrors([])
    }
  }

  return (
    <div class="container">
      <h1>GrammarSpark</h1>
      <p class="subtitle">English Grammar Analyzer</p>
      
      <div
        ref={editorRef}
        class="text-editor"
        contentEditable
        onInput={handleInput}
        data-placeholder="Enter your text here..."
      />

      <div class="word-count">{wordCount} word{wordCount !== 1 ? 's' : ''}</div>

      <div class="analyze-buttons">
        <button 
          class="analyze-btn" 
          onClick={analyzeText}
          disabled={loading || !hasText}
        >
          {loading ? 'Analyzing...' : 'Analyze'}
        </button>
        <button 
          class="analyze-btn missing-btn" 
          onClick={analyzeMissing}
          disabled={missingLoading || !hasText}
        >
          {missingLoading ? 'Analyzing...' : "What's missing?"}
        </button>
      </div>

      <div class="tone-buttons">
        {TONES.map(tone => (
          <button
            key={tone.key}
            class={`tone-btn ${toneLoading === tone.key ? 'loading' : ''}`}
            onClick={() => changeTone(tone.key)}
            disabled={toneLoading !== null || !hasText}
          >
            {toneLoading === tone.key ? '...' : tone.label}
          </button>
        ))}
      </div>

      {error && <div class="error-message">{error}</div>}

      {metrics && (
        <div class="metrics-panel">
          <div class="readability-meter">
            <div class="meter-bar">
              <div class="meter-gradient" />
              <div class="meter-indicator" style={{ left: `${100 - metrics.readability_score}%` }} />
            </div>
            <div class="meter-labels">
              <span>Clear</span>
              <span>Dense</span>
              <span>Hard to scan</span>
            </div>
          </div>
          <div class="metrics-grid">
            <div class="metric-item">
              <span class="metric-label">Reading Level</span>
              <span class="metric-value">{metrics.reading_level}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Sentence Complexity</span>
              <span class="metric-value">{metrics.sentence_complexity}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Passive Voice</span>
              <span class="metric-value">{metrics.passive_voice_density}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Jargon</span>
              <span class="metric-value">{metrics.jargon_density}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Fluff</span>
              <span class="metric-value">{metrics.fluff_score}</span>
            </div>
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <div class="errors-list">
          <h3>Found {errors.length} error{errors.length > 1 ? 's' : ''}</h3>
          <ul>
            {errors.map((err, idx) => (
              <li key={idx}>
                <strong>"{err.original}"</strong> → <strong>"{err.suggestion}"</strong>
                <p>{err.explanation}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {missingSuggestions.length > 0 && (
        <div class="missing-panel">
          <h3>What's missing</h3>
          <ul>
            {missingSuggestions.map((s, idx) => (
              <li key={idx}>
                <span class="missing-category">{s.category}</span>
                <p>{s.suggestion}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function escapeHtml(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}
