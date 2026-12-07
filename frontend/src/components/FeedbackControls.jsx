import { useEffect, useId, useRef, useState } from 'react'
import { copy, fill } from '../copy.js'
import { ApiError, putFeedback } from '../api/client.js'

export const COMMENT_MAX_LENGTH = 500

function initialFeedback(feedback) {
  if (!feedback || (feedback.rating !== 'positive' && feedback.rating !== 'negative')) {
    return null
  }
  return { rating: feedback.rating, comment: feedback.comment ?? null }
}

function normalizeComment(text) {
  return text.trim() === '' ? null : text
}

export default function FeedbackControls({ messageId, feedback, onReload, reloadDisabled, onFocusFallback }) {
  const [confirmed, setConfirmed] = useState(() => initialFeedback(feedback))
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [commentOpen, setCommentOpen] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const savingRef = useRef(false)
  const mountedRef = useRef(false)
  const focusRef = useRef(null)
  const commentButtonRef = useRef(null)
  const positiveRef = useRef(null)
  const negativeRef = useRef(null)
  const textareaRef = useRef(null)
  const fieldId = useId()
  const counterId = `${fieldId}-counter`
  const tooLongId = `${fieldId}-too-long`

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    const target = focusRef.current
    if (target === null) {
      return
    }
    focusRef.current = null
    const targets = { textarea: textareaRef, commentButton: commentButtonRef, positive: positiveRef, negative: negativeRef }
    const element = targets[target] ? targets[target].current : null
    if (element) {
      element.focus()
    }
  })

  const rating = confirmed ? confirmed.rating : null
  const commentLength = [...commentDraft].length
  const commentTooLong = commentLength > COMMENT_MAX_LENGTH

  async function submit(request) {
    if (savingRef.current) {
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await putFeedback(messageId, request.payload)
      if (!mountedRef.current) {
        return
      }
      setConfirmed(request.payload)
      if (request.kind === 'comment') {
        setCommentOpen(false)
        setCommentDraft('')
        setNotice('commentSaved')
        focusRef.current = 'commentButton'
      } else {
        setNotice('thanks')
      }
    } catch (failure) {
      if (!mountedRef.current) {
        return
      }
      const status = failure instanceof ApiError ? failure.status : null
      if (status === 404) {
        setError({ kind: 'notFound' })
      } else if (status === 422) {
        setError({ kind: 'validation' })
      } else {
        setError({ kind: 'retry', request })
      }
    } finally {
      savingRef.current = false
      if (mountedRef.current) {
        const active = document.activeElement
        if (request.kind === 'rating' && focusRef.current === null && (active === null || active === document.body)) {
          focusRef.current = request.payload.rating
        }
        setSaving(false)
      }
    }
  }

  function rate(value) {
    if (savingRef.current || rating === value) {
      return
    }
    submit({ kind: 'rating', payload: { rating: value, comment: confirmed ? confirmed.comment : null } })
  }

  function openComment() {
    setCommentDraft(confirmed && confirmed.comment ? confirmed.comment : '')
    setCommentOpen(true)
    if (error && error.kind === 'validation') {
      setError(null)
    }
    focusRef.current = 'textarea'
  }

  function closeComment() {
    setCommentOpen(false)
    setCommentDraft('')
    if (error && error.kind === 'validation') {
      setError(null)
    }
    focusRef.current = 'commentButton'
  }

  function saveComment() {
    if (savingRef.current || commentTooLong || !confirmed) {
      return
    }
    submit({ kind: 'comment', payload: { rating: confirmed.rating, comment: normalizeComment(commentDraft) } })
  }

  function retry() {
    if (!error || error.kind !== 'retry') {
      return
    }
    if (onFocusFallback) {
      onFocusFallback()
    }
    submit(error.request)
  }

  function handleCommentKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeComment()
    }
  }

  let statusText = ''
  if (saving) {
    statusText = copy['feedback.saving']
  } else if (notice === 'thanks') {
    statusText = copy['feedback.thanks']
  } else if (notice === 'commentSaved') {
    statusText = copy['feedback.commentSaved']
  }

  const hasComment = Boolean(confirmed && confirmed.comment)

  return (
    <div className="feedback">
      <div className="feedback-row">
        <p className="feedback-prompt">{copy['feedback.prompt']}</p>
        <div className="feedback-buttons">
          <button
            ref={positiveRef}
            type="button"
            aria-pressed={rating === 'positive' ? 'true' : 'false'}
            disabled={saving}
            onClick={() => rate('positive')}
          >
            {copy['feedback.positive']}
          </button>
          <button
            ref={negativeRef}
            type="button"
            aria-pressed={rating === 'negative' ? 'true' : 'false'}
            disabled={saving}
            onClick={() => rate('negative')}
          >
            {copy['feedback.negative']}
          </button>
        </div>
      </div>
      <div className="feedback-row">
        {confirmed && !commentOpen && (
          <button ref={commentButtonRef} type="button" className="feedback-link" onClick={openComment}>
            {hasComment ? copy['feedback.editComment'] : copy['feedback.addComment']}
          </button>
        )}
        <p className="feedback-status" aria-live="polite">
          {statusText}
        </p>
      </div>
      {commentOpen && (
        <div className="feedback-comment">
          <label htmlFor={fieldId}>{copy['feedback.commentLabel']}</label>
          <textarea
            id={fieldId}
            ref={textareaRef}
            rows={3}
            value={commentDraft}
            placeholder={copy['feedback.commentPlaceholder']}
            aria-describedby={commentTooLong ? `${counterId} ${tooLongId}` : counterId}
            aria-invalid={commentTooLong ? 'true' : undefined}
            onChange={(event) => setCommentDraft(event.target.value)}
            onKeyDown={handleCommentKeyDown}
          />
          <span id={counterId} className={commentTooLong ? 'counter counter-error' : 'counter'}>
            {fill(copy['feedback.commentCounter'], commentLength)}
          </span>
          {commentTooLong && (
            <p id={tooLongId} className="alert" role="alert">
              {copy['feedback.commentTooLong']}
            </p>
          )}
          <div className="feedback-comment-actions">
            <button type="button" className="feedback-save" disabled={saving || commentTooLong} onClick={saveComment}>
              {copy['feedback.submitComment']}
            </button>
            <button type="button" onClick={closeComment}>
              {copy['feedback.cancel']}
            </button>
          </div>
        </div>
      )}
      {error && error.kind === 'retry' && (
        <div className="alert" role="alert">
          <p>{copy['error.feedback']}</p>
          <button type="button" onClick={retry} disabled={saving}>
            {copy['action.retry']}
          </button>
        </div>
      )}
      {error && error.kind === 'notFound' && (
        <div className="alert" role="alert">
          <p>{copy['error.feedbackNotFound']}</p>
          <button type="button" onClick={onReload} disabled={reloadDisabled}>
            {copy['action.reloadConversation']}
          </button>
        </div>
      )}
      {error && error.kind === 'validation' && (
        <div className="alert" role="alert">
          <p>{copy['error.feedbackValidation']}</p>
        </div>
      )}
    </div>
  )
}
