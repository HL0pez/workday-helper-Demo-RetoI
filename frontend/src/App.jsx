import { useCallback, useEffect, useRef, useState } from 'react'
import { copy, fill } from './copy.js'
import { ApiError, createConversation, getCapabilities, getConversation, sendMessage } from './api/client.js'
import { consumeExchange } from './api/exchange.js'
import {
  clearStoredConversationId,
  isUuid,
  readStoredConversationId,
  storeConversationId,
} from './conversationStorage.js'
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

function announcementFor(content, sources) {
  const parts = [copy['a11y.responseDone'], content]
  const count = sources ? sources.length : 0
  if (count === 1) {
    parts.push(copy['a11y.sourcesCountOne'])
  } else if (count > 1) {
    parts.push(fill(copy['a11y.sourcesCount'], count))
  }
  return parts.join(' ')
}

function lastInterruptedIndex(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].status === 'error' || messages[index].status === 'cut') {
      return index
    }
  }
  return -1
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
  const [reloading, setReloading] = useState(false)
  const [reloadFailed, setReloadFailed] = useState(false)
  const composerRef = useRef(null)
  const reloadErrorRef = useRef(null)
  const reloadingRef = useRef(false)
  const listRef = useRef(null)
  const waitingRef = useRef(null)
  const draftRef = useRef('')
  const startedRef = useRef(false)
  const followRef = useRef(false)
  const scrollToEndRef = useRef(false)
  const sendingRef = useRef(false)
  const controllerRef = useRef(null)
  const keyRef = useRef(0)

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

  const startConversation = useCallback(async (renewing = false) => {
    setConversation({ status: 'creating', id: null, renewing })
    try {
      const data = await createConversation()
      storeConversationId(data.id)
      setConversation({ status: 'ready', id: data.id })
    } catch {
      setConversation({ status: 'error', id: null, renewing })
    }
  }, [])

  const loadSavedConversation = useCallback(async (id) => {
    setConversation({ status: 'loading', id })
    try {
      const data = await getConversation(id)
      scrollToEndRef.current = data.messages.length > 0
      setMessages(data.messages)
      setConversation({ status: 'ready', id })
    } catch (error) {
      if (statusOf(error) === 404) {
        clearStoredConversationId()
        setConversation({ status: 'missing', id: null })
        setListError({ kind: 'notFound' })
      } else {
        setConversation({ status: 'loadError', id })
      }
    }
  }, [])

  useEffect(() => {
    if (startedRef.current) {
      return
    }
    startedRef.current = true
    loadCapabilities()
    const storedId = readStoredConversationId()
    if (isUuid(storedId)) {
      loadSavedConversation(storedId)
      return
    }
    if (storedId !== null) {
      clearStoredConversationId()
    }
    startConversation()
  }, [loadCapabilities, loadSavedConversation, startConversation])

  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        controllerRef.current.abort()
      }
    }
  }, [])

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
    if (reloadFailed) {
      scrollIntoView(reloadErrorRef.current, 'nearest')
    }
  }, [reloadFailed])

  useEffect(() => {
    if (!scrollToEndRef.current) {
      return
    }
    scrollToEndRef.current = false
    const list = listRef.current
    if (list && typeof list.scrollHeight === 'number') {
      list.scrollTop = list.scrollHeight
    }
  }, [messages])

  useEffect(() => {
    if (!followRef.current || !listRef.current) {
      return
    }
    followRef.current = false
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

  function nextKey() {
    keyRef.current += 1
    return `local-${keyRef.current}`
  }

  function abortActive() {
    if (controllerRef.current) {
      controllerRef.current.abort()
      controllerRef.current = null
    }
    sendingRef.current = false
    setSending(false)
  }

  function finishSend(controller) {
    if (controllerRef.current === controller) {
      controllerRef.current = null
    }
    sendingRef.current = false
    setSending(false)
  }

  function retryCapabilities() {
    focusComposerOrList()
    loadCapabilities()
  }

  function retryCreateConversation() {
    focusComposerOrList()
    startConversation(conversation.renewing === true)
  }

  function applyExample(example) {
    changeDraft(example)
    focusComposer()
  }

  async function reloadConversation() {
    if (reloadingRef.current || sendingRef.current) {
      return
    }
    reloadingRef.current = true
    setReloading(true)
    setReloadFailed(false)
    focusComposer()
    try {
      const data = await getConversation(conversation.id)
      setMessages(data.messages)
      setPendingContent(null)
      setListError(null)
    } catch (error) {
      if (statusOf(error) === 404) {
        setPendingContent(null)
        setListError({ kind: 'notFound' })
      } else {
        setReloadFailed(true)
      }
    }
    reloadingRef.current = false
    setReloading(false)
    focusComposer()
  }

  function updateMessage(key, changes) {
    setMessages((current) => current.map((message) => (message.key === key ? { ...message, ...changes } : message)))
  }

  async function send(content) {
    if (sendingRef.current || reloadingRef.current) {
      return
    }
    sendingRef.current = true
    setReloadFailed(false)
    const id = conversation.id
    const controller = new AbortController()
    controllerRef.current = controller
    focusComposer()
    setSending(true)
    setPendingContent(content)
    setListError(null)
    setValidationError(false)
    setAnnouncement('')
    let response
    try {
      response = await sendMessage(id, content, controller.signal)
    } catch (error) {
      if (controller.signal.aborted) {
        return
      }
      const status = statusOf(error)
      finishSend(controller)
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
    const userKey = nextKey()
    const assistantKey = nextKey()
    let text = ''
    let sources = null
    const result = await consumeExchange(response.body, controller.signal, {
      onMeta(meta) {
        if (draftRef.current === content) {
          changeDraft('')
        }
        setPendingContent(null)
        setMessages((current) => [
          ...current,
          { key: userKey, id: meta.user_message_id, role: 'user', content: content.trim() },
          {
            key: assistantKey,
            id: meta.assistant_message_id,
            role: 'assistant',
            content: '',
            sources: null,
            feedback: null,
            status: 'streaming',
          },
        ])
      },
      onToken(value) {
        text += value
        followRef.current = isListAtBottom()
        updateMessage(assistantKey, { content: text })
      },
      onSources(list) {
        sources = list
        followRef.current = isListAtBottom()
        updateMessage(assistantKey, { sources: list })
      },
    })
    if (result.outcome === 'aborted' || controller.signal.aborted) {
      return
    }
    if (result.outcome === 'done') {
      followRef.current = isListAtBottom()
      updateMessage(assistantKey, { content: text, sources, status: undefined })
      setAnnouncement(announcementFor(text, sources))
      finishSend(controller)
      focusComposer()
      return
    }
    controller.abort()
    finishSend(controller)
    if (result.outcome === 'error') {
      followRef.current = isListAtBottom()
      updateMessage(assistantKey, { status: 'error', errorMessage: result.message })
    } else if (result.afterMeta) {
      followRef.current = isListAtBottom()
      updateMessage(assistantKey, { status: 'cut' })
    } else {
      setListError({ kind: 'send', content })
      focusComposer()
    }
  }

  function submit() {
    send(draft)
  }

  function retryLoadSaved() {
    focusComposerOrList()
    loadSavedConversation(conversation.id)
  }

  function newConversation() {
    if (sendingRef.current || reloadingRef.current) {
      return
    }
    abortActive()
    setMessages([])
    setPendingContent(null)
    setListError(null)
    setValidationError(false)
    setReloadFailed(false)
    setAnnouncement('')
    startConversation(true)
    focusComposerOrList()
  }

  const ready = conversation.status === 'ready'
  const renewing = (conversation.status === 'creating' || conversation.status === 'error') && conversation.renewing === true
  const lastInterrupted = lastInterruptedIndex(messages)
  const busy = sending || reloading
  const starting = conversation.status === 'loading' || conversation.status === 'creating'

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-row">
          <h1>{copy['app.title']}</h1>
          <button type="button" className="header-action" onClick={newConversation} disabled={starting || busy}>
            {copy['action.newConversation']}
          </button>
        </div>
        <p className="notice">{copy['notice.simulated']}</p>
      </header>
      <main className="app-main">
        <div
          ref={listRef}
          className="message-list"
          tabIndex={-1}
          aria-busy={busy || conversation.status === 'loading' ? 'true' : undefined}
        >
          <WelcomePanel
            status={capabilities.status}
            data={capabilities.data}
            onRetry={retryCapabilities}
            onExample={applyExample}
            examplesDisabled={!ready || busy}
          />
          {messages.map((message, index) =>
            message.role === 'user' ? (
              <UserMessage key={message.key ?? message.id} content={message.content} />
            ) : (
              <AssistantMessage
                key={message.key ?? message.id}
                message={message}
                showReload={index === lastInterrupted}
                reloadDisabled={busy}
                reloadFailed={index === lastInterrupted && reloadFailed}
                reloadErrorRef={reloadErrorRef}
                onReload={reloadConversation}
                onFocusFallback={focusComposerOrList}
              />
            ),
          )}
          {conversation.status === 'loading' && <p className="secondary">{copy['conversation.loading']}</p>}
          {conversation.status === 'loadError' && (
            <div className="alert" role="alert">
              <p>{copy['error.reload']}</p>
              <button type="button" onClick={retryLoadSaved}>
                {copy['action.retry']}
              </button>
            </div>
          )}
          {pendingContent !== null && <UserMessage content={pendingContent} />}
          {sending && pendingContent !== null && <WaitingMessage bubbleRef={waitingRef} />}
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
        </div>
        <Composer
          inputRef={composerRef}
          draft={draft}
          onDraftChange={changeDraft}
          onSubmit={submit}
          ready={ready}
          editable={renewing}
          preparing={conversation.status === 'creating'}
          sending={busy}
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
