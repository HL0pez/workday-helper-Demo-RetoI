import { copy } from '../copy.js'

export default function WelcomePanel({ status, data, onRetry, onExample, examplesDisabled }) {
  if (status === 'loading') {
    return (
      <section className="welcome">
        <p className="secondary">{copy['welcome.loading']}</p>
      </section>
    )
  }
  if (status === 'error') {
    return (
      <section className="welcome">
        <div className="alert" role="alert">
          <p>{copy['error.capabilities']}</p>
          <button type="button" onClick={onRetry}>
            {copy['action.retry']}
          </button>
        </div>
      </section>
    )
  }
  return (
    <section className="welcome">
      <h2>{copy['welcome.title']}</h2>
      <p>{copy['welcome.intro']}</p>
      <h3>{copy['welcome.capabilitiesHeading']}</h3>
      <ul>
        {data.capabilities.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      <h3>{copy['welcome.limitationsHeading']}</h3>
      <ul>
        {data.limitations.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      <h3>{copy['welcome.examplesHeading']}</h3>
      <div className="examples">
        {data.examples.map((example, index) => (
          <button
            key={index}
            type="button"
            className="example"
            disabled={examplesDisabled}
            onClick={() => onExample(example)}
          >
            {example}
          </button>
        ))}
      </div>
      <p className="disclaimer">{data.disclaimer}</p>
    </section>
  )
}
