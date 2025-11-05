import React, { useState } from 'react'
import toast, { Toaster } from 'react-hot-toast'

const MIN_TEXT_LENGTH = 5
const MAX_TEXT_LENGTH = 1000

function App() {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const validateText = (value) => {
    if (value.length < MIN_TEXT_LENGTH) {
      return `Text must be at least ${MIN_TEXT_LENGTH} characters`
    }
    if (value.length > MAX_TEXT_LENGTH) {
      return `Text must not exceed ${MAX_TEXT_LENGTH} characters`
    }
    return null
  }

  const handleTextChange = (e) => {
    const value = e.target.value
    setText(value)
    setError(null)

    // Real-time validation feedback
    if (value.length > 0) {
      const validationError = validateText(value)
      if (validationError) {
        setError(validationError)
      }
    }
  }

  const analyzeSentiment = async () => {
    // Validate input
    const validationError = validateText(text)
    if (validationError) {
      setError(validationError)
      toast.error(validationError)
      return
    }

    setLoading(true)
    setError(null)
    setResult(null)

    try {
      const response = await fetch('/api/predict', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: text.trim() }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || `Server error: ${response.status}`)
      }

      const data = await response.json()
      setResult(data)
      toast.success('Analysis complete!')
    } catch (err) {
      console.error('Analysis failed:', err)
      const errorMessage = err.message || 'Analysis failed. Please try again.'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      analyzeSentiment()
    }
  }

  const getSentimentColor = (label) => {
    if (label === 'POSITIVE') return 'text-green-600'
    if (label === 'NEGATIVE') return 'text-red-600'
    return 'text-gray-600'
  }

  const getSentimentBgColor = (label) => {
    if (label === 'POSITIVE') return 'bg-green-100'
    if (label === 'NEGATIVE') return 'bg-red-100'
    return 'bg-gray-100'
  }

  const charCount = text.length
  const isValid = charCount >= MIN_TEXT_LENGTH && charCount <= MAX_TEXT_LENGTH

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4 sm:px-6 lg:px-8">
      <Toaster position="top-right" />

      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">
            Sentiment Analysis
          </h1>
          <p className="text-gray-600">
            Analyze the sentiment of any text using AI-powered ML models
          </p>
        </div>

        <div className="bg-white rounded-lg shadow-xl p-6 md:p-8">
          <div className="mb-4">
            <label htmlFor="text-input" className="block text-sm font-medium text-gray-700 mb-2">
              Enter text to analyze
            </label>
            <textarea
              id="text-input"
              value={text}
              onChange={handleTextChange}
              onKeyPress={handleKeyPress}
              placeholder="Type or paste your text here... (Ctrl+Enter to analyze)"
              className={`w-full h-40 px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none ${
                error ? 'border-red-500' : 'border-gray-300'
              }`}
              disabled={loading}
            />

            <div className="flex justify-between items-center mt-2">
              <div className={`text-sm ${charCount > MAX_TEXT_LENGTH ? 'text-red-600' : 'text-gray-500'}`}>
                {charCount} / {MAX_TEXT_LENGTH} characters
                {charCount < MIN_TEXT_LENGTH && charCount > 0 && (
                  <span className="ml-2 text-amber-600">
                    (minimum {MIN_TEXT_LENGTH})
                  </span>
                )}
              </div>

              {error && (
                <div className="text-sm text-red-600">
                  {error}
                </div>
              )}
            </div>
          </div>

          <button
            onClick={analyzeSentiment}
            disabled={loading || !isValid}
            className={`w-full py-3 px-6 rounded-lg font-semibold text-white transition-all duration-200 ${
              loading || !isValid
                ? 'bg-gray-400 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 active:scale-95'
            }`}
          >
            {loading ? (
              <span className="flex items-center justify-center">
                <svg
                  className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                Analyzing...
              </span>
            ) : (
              'Analyze Sentiment'
            )}
          </button>

          {result && (
            <div className="mt-6 p-6 bg-gray-50 rounded-lg border border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Analysis Result</h3>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-gray-700 font-medium">Sentiment:</span>
                  <span className={`text-2xl font-bold ${getSentimentColor(result.label)}`}>
                    {result.label}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-gray-700 font-medium">Confidence:</span>
                  <div className="flex items-center gap-2">
                    <div className="w-32 bg-gray-200 rounded-full h-2.5">
                      <div
                        className={`h-2.5 rounded-full ${
                          result.label === 'POSITIVE' ? 'bg-green-600' : 'bg-red-600'
                        }`}
                        style={{ width: `${(result.score * 100).toFixed(1)}%` }}
                      ></div>
                    </div>
                    <span className="text-gray-900 font-semibold">
                      {(result.score * 100).toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">Model:</span>
                  <span className="text-gray-800 font-mono">{result.model}</span>
                </div>

                {result.cached && (
                  <div className="flex items-center gap-2 text-sm text-blue-600 bg-blue-50 px-3 py-2 rounded">
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    Result served from cache
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 text-center text-sm text-gray-600">
          <p>
            Tip: Press <kbd className="px-2 py-1 bg-gray-200 rounded">Ctrl</kbd> + <kbd className="px-2 py-1 bg-gray-200 rounded">Enter</kbd> to analyze
          </p>
        </div>
      </div>
    </div>
  )
}

export default App
