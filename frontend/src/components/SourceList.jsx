import { copy } from '../copy.js'

export default function SourceList({ sources }) {
  if (!sources || sources.length === 0) {
    return null
  }
  return (
    <section className="sources">
      <h3 className="sources-heading">{copy['sources.heading']}</h3>
      <ul className="sources-list">
        {sources.map((source, index) => (
          <li key={index} className="source-card">
            {source.is_example && <span className="badge">{copy['sources.badge']}</span>}
            <p className="source-title">{source.title}</p>
            <p className="source-excerpt">{source.excerpt}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
