import { copy } from '../copy.js'

export default function FeedbackControls({ feedback, onRate }) {
  const rating = feedback ? feedback.rating : null
  const disabled = !onRate
  return (
    <div className="feedback">
      <p className="feedback-prompt">{copy['feedback.prompt']}</p>
      <div className="feedback-buttons">
        <button
          type="button"
          aria-pressed={rating === 'positive' ? 'true' : 'false'}
          disabled={disabled}
          onClick={onRate ? () => onRate('positive') : undefined}
        >
          {copy['feedback.positive']}
        </button>
        <button
          type="button"
          aria-pressed={rating === 'negative' ? 'true' : 'false'}
          disabled={disabled}
          onClick={onRate ? () => onRate('negative') : undefined}
        >
          {copy['feedback.negative']}
        </button>
      </div>
    </div>
  )
}
