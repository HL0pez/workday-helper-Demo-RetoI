import { copy } from '../copy.js'
import FeedbackControls from './FeedbackControls.jsx'
import SourceList from './SourceList.jsx'

export function UserMessage({ content }) {
  return (
    <article className="message message-user">
      <p className="message-label">{copy['message.userLabel']}</p>
      <p className="message-content">{content}</p>
    </article>
  )
}

function WaitingIndicator() {
  return (
    <div className="waiting" aria-hidden="true">
      <span className="dots">
        <span className="dot" />
        <span className="dot" />
        <span className="dot" />
      </span>
      <span>{copy['status.waiting']}</span>
    </div>
  )
}

function ReloadButton({ onReload, disabled }) {
  return (
    <button type="button" onClick={onReload} disabled={disabled}>
      {copy['action.reloadConversation']}
    </button>
  )
}

function ReloadError({ errorRef }) {
  return (
    <p ref={errorRef} className="reload-error">
      {copy['error.reload']}
    </p>
  )
}

export function AssistantMessage({
  message,
  showReload,
  reloadDisabled,
  reloadFailed,
  reloadErrorRef,
  onReload,
  onFocusFallback,
}) {
  const { status, content } = message
  const streaming = status === 'streaming'
  const interrupted = status === 'error' || status === 'cut'
  const hasText = content !== ''
  return (
    <article className="message message-assistant">
      <p className="message-label">{copy['message.assistantLabel']}</p>
      {streaming && !hasText && <WaitingIndicator />}
      {hasText && (
        <p className="message-text">
          <span className="message-content">{content}</span>
          {streaming && <span className="cursor" aria-hidden="true" />}
        </p>
      )}
      {streaming && hasText && (
        <p className="streaming-label secondary" aria-hidden="true">
          {copy['status.streaming']}
        </p>
      )}
      {interrupted && hasText && <p className="incomplete-label secondary">{copy['message.incomplete']}</p>}
      <SourceList sources={message.sources} />
      {status === 'error' && (
        <div className="alert" role="alert">
          <div className="alert-text">
            <p>{copy['error.stream']}</p>
            {message.errorMessage && <p className="secondary">{message.errorMessage}</p>}
            {reloadFailed && <ReloadError errorRef={reloadErrorRef} />}
          </div>
          {showReload && <ReloadButton onReload={onReload} disabled={reloadDisabled} />}
        </div>
      )}
      {status === 'cut' && (
        <div className="alert" role="alert">
          <div className="alert-text">
            <p>{copy['error.streamCut']}</p>
            {reloadFailed && <ReloadError errorRef={reloadErrorRef} />}
          </div>
          {showReload && <ReloadButton onReload={onReload} disabled={reloadDisabled} />}
        </div>
      )}
      {!status && (
        <FeedbackControls
          messageId={message.id}
          feedback={message.feedback}
          onReload={onReload}
          reloadDisabled={reloadDisabled}
          onFocusFallback={onFocusFallback}
        />
      )}
    </article>
  )
}

export function WaitingMessage({ bubbleRef }) {
  return (
    <article ref={bubbleRef} className="message message-assistant">
      <p className="message-label">{copy['message.assistantLabel']}</p>
      <WaitingIndicator />
    </article>
  )
}
