import { expect, vi } from 'vitest'
import { createFakeApi } from './fakeApi.js'
import { COPY } from './microcopy.js'
import {
  click,
  cleanup,
  getButton,
  getByLabelText,
  pressKey,
  queryAllButtons,
  queryAllByText,
  queryByLabelText,
  render,
  setFieldValue,
  waitFor,
} from './dom.js'

export function installFakeApi() {
  const api = createFakeApi()
  vi.stubGlobal('fetch', api.fetch)
  return api
}

export async function teardown() {
  await cleanup()
  vi.unstubAllGlobals()
}

export async function loadApp() {
  const module = await import('../App.jsx')
  return module.default
}

export async function renderApp() {
  const App = await loadApp()
  return render(App)
}

export function getComposer() {
  return getByLabelText(COPY['composer.label'])
}

export function queryComposer() {
  return queryByLabelText(COPY['composer.label'])
}

export function getSendButton() {
  return getButton(COPY['composer.send'])
}

export async function renderReadyApp() {
  const container = await renderApp()
  await waitFor(() => {
    const composer = getComposer()
    expect(composer.disabled).toBe(false)
  })
  return container
}

export async function renderReadyAppWithWelcome(examples) {
  const container = await renderReadyApp()
  await waitFor(() => {
    for (const example of examples) {
      expect(queryAllButtons(example)).toHaveLength(1)
    }
  })
  return container
}

function hasLabel(article, label) {
  return queryAllByText(label, article).length > 0
}

export function messageArticles() {
  const articles = [...document.querySelectorAll('article')].filter(
    (article) => hasLabel(article, COPY['message.userLabel']) || hasLabel(article, COPY['message.assistantLabel']),
  )
  return articles.filter((article) => !articles.some((other) => other !== article && article.contains(other)))
}

export function userMessages() {
  return messageArticles().filter((article) => hasLabel(article, COPY['message.userLabel']))
}

export function assistantMessages() {
  return messageArticles().filter(
    (article) => hasLabel(article, COPY['message.assistantLabel']) && !hasLabel(article, COPY['message.userLabel']),
  )
}

export function messagePosts(api) {
  return api.callsTo('POST /api/conversations/:id/messages')
}

export function conversationGets(api) {
  return api.callsTo('GET /api/conversations/:id')
}

export async function typeAndSend(text) {
  const composer = getComposer()
  await setFieldValue(composer, text)
  await pressKey(composer, 'Enter')
}

export async function sendAndWait(api, text) {
  const before = messagePosts(api).length
  await typeAndSend(text)
  await waitFor(() => {
    expect(messagePosts(api).length).toBeGreaterThan(before)
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
    expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
    expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
  })
}

export { click }
