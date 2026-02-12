import { useState, useCallback, useRef, useEffect } from 'preact/hooks'
import './app.css'

interface GrammarError {
  original: string
  suggestion: string
  explanation: string
  start_index: number
  end_index: number
}

export function App() {
  const [errors, setErrors] = useState<GrammarError[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasText, setHasText] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)
  const [plainText, setPlainText] = useState('')

  const analyzeText = useCallback(async () => {
    const text = editorRef.current?.textContent || ''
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
      setPlainText(text)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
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
    setHasText(!!editorRef.current?.textContent?.trim())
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

      <button 
        class="analyze-btn" 
        onClick={analyzeText}
        disabled={loading || !hasText}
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

function escapeHtml(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}
