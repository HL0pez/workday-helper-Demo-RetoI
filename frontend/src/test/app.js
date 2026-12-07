import { expect, vi } from 'vitest'
import { createFakeApi } from './fakeApi.js'
import { COPY } from './microcopy.js'
import {
  click,
  cleanup,
  getButton,
  getByLabelText,
  getByText,
  pressKey,
  queryAllButtons,
  queryAllByText,
  queryByLabelText,
  render,
  setFieldValue,
  waitFor,
} from './dom.js'

export const STORAGE_KEY = 'workday-helper.conversationId'

export function installFakeApi() {
  globalThis.localStorage.clear()
  const api = createFakeApi()
  vi.stubGlobal('fetch', api.fetch)
  return api
}

export async function teardown() {
  await cleanup()
  vi.unstubAllGlobals()
  globalThis.localStorage.clear()
}

export function storageKeys() {
  const keys = []
  for (let index = 0; index < globalThis.localStorage.length; index += 1) {
    keys.push(globalThis.localStorage.key(index))
  }
  return keys
}

export function getHeader() {
  const element = document.querySelector('header')
  expect(element).not.toBeNull()
  return element
}

export function getHeaderNewConversation() {
  return getButton(COPY['action.newConversation'], getHeader())
}

export function getNotFoundAction() {
  const message = getByText(COPY['error.conversationNotFound'])
  const alert = message.closest('[role="alert"]')
  const inAlert = alert ? queryAllButtons(COPY['action.newConversation'], alert) : []
  const button = inAlert.length > 0 ? inAlert[0] : getHeaderNewConversation()
  expect(button.disabled).toBe(false)
  return button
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
