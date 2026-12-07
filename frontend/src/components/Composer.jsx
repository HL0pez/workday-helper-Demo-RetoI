import { copy, fill } from '../copy.js'

export const MAX_LENGTH = 1000

export function messageLength(text) {
  return [...text.trim()].length
}

export default function Composer({
  inputRef,
  draft,
  onDraftChange,
  onSubmit,
  ready,
  editable,
  preparing,
  sending,
  createError,
  onRetryCreate,
  validationError,
}) {
  const length = messageLength(draft)
  const tooLong = length > MAX_LENGTH
  const canSend = ready && !sending && length >= 1 && !tooLong

  function handleKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {
      return
    }
    event.preventDefault()
    if (canSend) {
      onSubmit()
    }
  }

  return (
    <div className="composer">
      {preparing && <p className="secondary">{copy['composer.preparing']}</p>}
      {createError && (
        <div className="alert" role="alert">
          <p>{copy['error.createConversation']}</p>
          <button type="button" onClick={onRetryCreate}>
            {copy['action.retry']}
          </button>
        </div>
      )}
      {validationError && (
        <div className="alert" role="alert">
          <p>{copy['error.validation']}</p>
        </div>
      )}
      <label htmlFor="composer-input" className="composer-label">
        {copy['composer.label']}
      </label>
      <div className="composer-row">
        <textarea
          id="composer-input"
          ref={inputRef}
          rows={3}
          value={draft}
          placeholder={copy['composer.placeholder']}
          disabled={!ready && !editable}
          aria-describedby={tooLong ? 'composer-counter composer-hint composer-too-long' : 'composer-counter composer-hint'}
          aria-invalid={tooLong ? 'true' : undefined}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="button" className="send" disabled={!canSend} onClick={onSubmit}>
          {copy['composer.send']}
        </button>
      </div>
      <div className="composer-meta">
        <span id="composer-hint" className="secondary">
          {copy['composer.hint']}
        </span>
        <span id="composer-counter" className={tooLong ? 'counter counter-error' : 'counter'}>
          {fill(copy['composer.counter'], length)}
        </span>
      </div>
      {tooLong && (
        <p id="composer-too-long" className="alert" role="alert">
          {copy['composer.tooLong']}
        </p>
      )}
    </div>
  )
}
