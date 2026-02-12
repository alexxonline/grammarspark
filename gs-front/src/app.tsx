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
        html += `<span class="grammar-error" title="${escapeHtml(err.suggestion)}\n\n${escapeHtml(err.explanation)}">${escapedOriginal}</span>`
        lastIndex = err.end_index
      })

      if (lastIndex < plainText.length) {
        html += escapeHtml(plainText.slice(lastIndex))
      }

      const selection = window.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      const cursorPos = range ? getCaretPosition(editorRef.current, range) : null

      editorRef.current.innerHTML = html

      if (cursorPos !== null && cursorPos > 0) {
        setCaretPosition(editorRef.current, cursorPos)
      }
    }
  }, [errors, plainText])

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

function getCaretPosition(element: HTMLElement, range: Range): number {
  const preCaretRange = range.cloneRange()
  preCaretRange.selectNodeContents(element)
  preCaretRange.setEnd(range.endContainer, range.endOffset)
  return preCaretRange.toString().length
}

function setCaretPosition(element: HTMLElement, position: number): void {
  const range = document.createRange()
  const selection = window.getSelection()
  
  let charCount = 0
  let found = false
  
  function traverseNodes(node: Node): boolean {
    if (node.nodeType === Node.TEXT_NODE) {
      const nextCount = charCount + (node as Text).length
      if (position <= nextCount) {
        range.setStart(node, position - charCount)
        range.collapse(true)
        found = true
        return true
      }
      charCount = nextCount
    } else {
      for (const child of Array.from(node.childNodes)) {
        if (traverseNodes(child)) return true
      }
    }
    return false
  }
  
  traverseNodes(element)
  
  if (!found) {
    range.selectNodeContents(element)
    range.collapse(false)
  }
  
  selection?.removeAllRanges()
  selection?.addRange(range)
}
