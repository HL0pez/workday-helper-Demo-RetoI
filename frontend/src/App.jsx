import { useCallback, useEffect, useRef, useState } from 'react'
import { copy, fill } from './copy.js'
import { ApiError, createConversation, getCapabilities, getConversation, readToEnd, sendMessage } from './api/client.js'
import Composer from './components/Composer.jsx'
import WelcomePanel from './components/WelcomePanel.jsx'
import { AssistantMessage, UserMessage, WaitingMessage } from './components/Message.jsx'
import './App.css'

function statusOf(error) {
  return error instanceof ApiError ? error.status : null
}

function scrollIntoView(element, block) {
  if (element && element.scrollIntoView) {
    element.scrollIntoView({ block, behavior: 'auto' })
  }
}

function announcementFor(message) {
  const parts = [copy['a11y.responseDone'], message.content]
  const count = message.sources ? message.sources.length : 0
  if (count === 1) {
    parts.push(copy['a11y.sourcesCountOne'])
  } else if (count > 1) {
    parts.push(fill(copy['a11y.sourcesCount'], count))
  }
  return parts.join(' ')
}

export default function App() {
  const [capabilities, setCapabilities] = useState({ status: 'loading', data: null })
  const [conversation, setConversation] = useState({ status: 'creating', id: null })
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [pendingContent, setPendingContent] = useState(null)
  const [sending, setSending] = useState(false)
  const [listError, setListError] = useState(null)
  const [validationError, setValidationError] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const composerRef = useRef(null)
  const listRef = useRef(null)
  const waitingRef = useRef(null)
  const draftRef = useRef('')
  const startedRef = useRef(false)
  const scrollToNewRef = useRef(false)

  const focusComposer = useCallback(() => {
    if (composerRef.current) {
      composerRef.current.focus()
    }
  }, [])

  function focusComposerOrList() {
    if (composerRef.current && !composerRef.current.disabled) {
      composerRef.current.focus()
    } else if (listRef.current) {
      listRef.current.focus({ preventScroll: true })
    }
  }

  const loadCapabilities = useCallback(async () => {
    setCapabilities({ status: 'loading', data: null })
    try {
      const data = await getCapabilities()
      setCapabilities({ status: 'ready', data })
    } catch {
      setCapabilities({ status: 'error', data: null })
    }
  }, [])

  const startConversation = useCallback(async () => {
    setConversation({ status: 'creating', id: null })
    try {
      const data = await createConversation()
      setConversation({ status: 'ready', id: data.id })
    } catch {
      setConversation({ status: 'error', id: null })
    }
  }, [])

  useEffect(() => {
    if (startedRef.current) {
      return
    }
    startedRef.current = true
    loadCapabilities()
    startConversation()
  }, [loadCapabilities, startConversation])

  useEffect(() => {
    if (conversation.status === 'ready') {
      focusComposer()
    }
  }, [conversation.status, focusComposer])

  useEffect(() => {
    if (sending) {
      scrollIntoView(waitingRef.current, 'nearest')
    }
  }, [sending])

  useEffect(() => {
    if (!scrollToNewRef.current || !listRef.current) {
      return
    }
    scrollToNewRef.current = false
    const articles = listRef.current.querySelectorAll('article')
    scrollIntoView(articles[articles.length - 1], 'start')
  }, [messages])

  function changeDraft(value) {
    draftRef.current = value
    setDraft(value)
    setValidationError(false)
  }

  function isListAtBottom() {
    const list = listRef.current
    if (!list) {
      return false
    }
    return list.scrollHeight - list.scrollTop - list.clientHeight < 24
  }

  function retryCapabilities() {
    focusComposerOrList()
    loadCapabilities()
  }

  function retryCreateConversation() {
    if (listRef.current) {
      listRef.current.focus({ preventScroll: true })
    }
    startConversation()
  }

  function applyExample(example) {
    changeDraft(example)
    focusComposer()
  }

  async function reloadConversation(id, scrollToNew) {
    try {
      const data = await getConversation(id)
      scrollToNewRef.current = scrollToNew
      setMessages(data.messages)
      setPendingContent(null)
      setListError(null)
      return data.messages
    } catch (error) {
      if (statusOf(error) === 404) {
        setPendingContent(null)
        setListError({ kind: 'notFound' })
      } else {
        setListError({ kind: 'reload' })
      }
      return null
    }
  }

  async function send(content) {
    const id = conversation.id
    focusComposer()
    setSending(true)
    setPendingContent(content)
    setListError(null)
    setValidationError(false)
    setAnnouncement('')
    let response
    try {
      response = await sendMessage(id, content)
    } catch (error) {
      const status = statusOf(error)
      setSending(false)
      if (status === 404) {
        setPendingContent(null)
        setListError({ kind: 'notFound' })
      } else if (status === 422) {
        setPendingContent(null)
        setValidationError(true)
      } else {
        setListError({ kind: 'send', content })
      }
      focusComposer()
      return
    }
    if (draftRef.current === content) {
      changeDraft('')
    }
    try {
      await readToEnd(response)
    } catch {
      setSending(false)
      setListError({ kind: 'reload' })
      return
    }
    const loaded = await reloadConversation(id, isListAtBottom())
    setSending(false)
    if (loaded) {
      const last = loaded.at(-1)
      if (last && last.role === 'assistant') {
        setAnnouncement(announcementFor(last))
      }
    }
    focusComposer()
  }

  function submit() {
    send(draft)
  }

  async function retryReload() {
    focusComposer()
    await reloadConversation(conversation.id, false)
  }

  function newConversation() {
    if (listRef.current) {
      listRef.current.focus({ preventScroll: true })
    }
    setMessages([])
    setPendingContent(null)
    setListError(null)
    setAnnouncement('')
    startConversation()
  }

  const ready = conversation.status === 'ready'

  return (
    <div className="app">
      <header className="app-header">
        <h1>{copy['app.title']}</h1>
        <p className="notice">{copy['notice.simulated']}</p>
      </header>
      <main className="app-main">
        <div ref={listRef} className="message-list" tabIndex={-1} aria-busy={sending ? 'true' : undefined}>
          <WelcomePanel
            status={capabilities.status}
            data={capabilities.data}
            onRetry={retryCapabilities}
            onExample={applyExample}
            examplesDisabled={!ready || sending}
          />
          {messages.map((message) =>
            message.role === 'user' ? (
              <UserMessage key={message.id} content={message.content} />
            ) : (
              <AssistantMessage key={message.id} message={message} />
            ),
          )}
          {pendingContent !== null && <UserMessage content={pendingContent} />}
          {sending && <WaitingMessage bubbleRef={waitingRef} />}
          {listError && listError.kind === 'send' && (
            <div className="alert" role="alert">
              <p>{copy['error.send']}</p>
              <button type="button" onClick={() => send(listError.content)}>
                {copy['action.retrySend']}
              </button>
            </div>
          )}
          {listError && listError.kind === 'notFound' && (
            <div className="alert" role="alert">
              <p>{copy['error.conversationNotFound']}</p>
              <button type="button" onClick={newConversation}>
                {copy['action.newConversation']}
              </button>
            </div>
          )}
          {listError && listError.kind === 'reload' && (
            <div className="alert" role="alert">
              <p>{copy['error.streamCut']}</p>
              <button type="button" onClick={retryReload}>
                {copy['action.reloadConversation']}
              </button>
            </div>
          )}
        </div>
        <Composer
          inputRef={composerRef}
          draft={draft}
          onDraftChange={changeDraft}
          onSubmit={submit}
          ready={ready}
          preparing={conversation.status === 'creating'}
          sending={sending}
          createError={conversation.status === 'error'}
          onRetryCreate={retryCreateConversation}
          validationError={validationError}
        />
      </main>
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  )
}
