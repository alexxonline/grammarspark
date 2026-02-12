import { useState, useCallback } from 'preact/hooks'
import type { VNode } from 'preact'
import './app.css'

interface GrammarError {
  original: string
  suggestion: string
  explanation: string
  start_index: number
  end_index: number
}

export function App() {
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<GrammarError[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const analyzeText = useCallback(async () => {
    if (!text.trim()) return
    
    setLoading(true)
    setError(null)
    setErrors([])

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
      setErrors(data.errors)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [text])

  const renderTextWithHighlights = () => {
    if (errors.length === 0) return text

    const sortedErrors = [...errors].sort((a, b) => a.start_index - b.start_index)
    const parts: VNode[] = []
    let lastIndex = 0

    sortedErrors.forEach((err, idx) => {
      if (err.start_index > lastIndex) {
        parts.push(<span key={`text-${idx}`}>{text.slice(lastIndex, err.start_index)}</span>)
      }
      parts.push(
        <span 
          key={`error-${idx}`} 
          class="grammar-error" 
          title={`${err.suggestion}\n\n${err.explanation}`}
        >
          {text.slice(err.start_index, err.end_index)}
        </span>
      )
      lastIndex = err.end_index
    })

    if (lastIndex < text.length) {
      parts.push(<span key="text-end">{text.slice(lastIndex)}</span>)
    }

    return parts
  }

  return (
    <div class="container">
      <h1>GrammarSpark</h1>
      <p class="subtitle">English Grammar Analyzer</p>
      
      <div class="editor-container">
        <textarea
          class="text-input"
          placeholder="Enter your text here..."
          value={text}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          rows={12}
        />
        
        <div class="highlighted-output">
          {renderTextWithHighlights()}
        </div>
      </div>

      <button 
        class="analyze-btn" 
        onClick={analyzeText}
        disabled={loading || !text.trim()}
      >
        {loading ? 'Analyzing...' : 'Analyze'}
      </button>

      {error && <div class="error-message">{error}</div>}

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
    </div>
  )
}
