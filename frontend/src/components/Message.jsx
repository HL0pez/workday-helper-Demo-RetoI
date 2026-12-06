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

export function AssistantMessage({ message }) {
  return (
    <article className="message message-assistant">
      <p className="message-label">{copy['message.assistantLabel']}</p>
      <p className="message-content">{message.content}</p>
      <SourceList sources={message.sources} />
      <FeedbackControls feedback={message.feedback} />
    </article>
  )
}

export function WaitingMessage({ bubbleRef }) {
  return (
    <article ref={bubbleRef} className="message message-assistant">
      <p className="message-label">{copy['message.assistantLabel']}</p>
      <div className="waiting" aria-hidden="true">
        <span className="dots">
          <span className="dot" />
          <span className="dot" />
          <span className="dot" />
        </span>
        <span>{copy['status.waiting']}</span>
      </div>
    </article>
  )
}
