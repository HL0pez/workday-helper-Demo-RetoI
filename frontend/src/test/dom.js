import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let mounted = []

export async function render(Component, props = {}) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(createElement(Component, props))
  })
  mounted.push({ root, container })
  return container
}

export async function cleanup() {
  for (const { root, container } of mounted) {
    await act(async () => {
      root.unmount()
    })
    container.remove()
  }
  mounted = []
  document.body.innerHTML = ''
}

export function yieldToEventLoop() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

export async function settle(rounds = 10) {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await yieldToEventLoop()
    })
  }
}

export async function waitFor(check, rounds = 100) {
  for (let i = 0; i < rounds; i += 1) {
    try {
      return check()
    } catch {
      await act(async () => {
        await yieldToEventLoop()
      })
    }
  }
  return check()
}

export function normalizeText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

export function visibleText(element) {
  const clone = element.cloneNode(true)
  clone.querySelectorAll('[aria-hidden="true"], script, style, template').forEach((node) => node.remove())
  return normalizeText(clone.textContent)
}

export function textOf(element) {
  return normalizeText(element.textContent)
}

function deepest(elements, matches) {
  return elements.filter((element) => ![...element.children].some((child) => matches(child)))
}

export function queryAllByText(text, root = document.body) {
  const target = normalizeText(text)
  const matches = (element) => textOf(element) === target
  const candidates = [...root.querySelectorAll('*')].filter(
    (element) => !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(element.tagName) && matches(element),
  )
  return deepest(candidates, matches)
}

export function getByText(text, root = document.body) {
  const found = queryAllByText(text, root)
  if (found.length !== 1) {
    throw new Error(`se esperaba un elemento con el texto "${text}" y hay ${found.length}`)
  }
  return found[0]
}

export function queryAllByExactContent(text, root = document.body) {
  const matches = (element) => element.textContent === text
  const candidates = [...root.querySelectorAll('*')].filter(matches)
  return deepest(candidates, matches)
}

export function accessibleName(element) {
  const labelledBy = element.getAttribute('aria-labelledby')
  if (labelledBy) {
    return normalizeText(
      labelledBy
        .split(/\s+/)
        .map((id) => {
          const target = document.getElementById(id)
          return target ? visibleText(target) : ''
        })
        .join(' '),
    )
  }
  const label = element.getAttribute('aria-label')
  if (label) {
    return normalizeText(label)
  }
  return visibleText(element)
}

export function queryAllButtons(name, root = document.body) {
  const buttons = [...root.querySelectorAll('button')]
  if (name === undefined) {
    return buttons
  }
  return buttons.filter((button) => accessibleName(button) === normalizeText(name))
}

export function getButton(name, root = document.body) {
  const found = queryAllButtons(name, root)
  if (found.length !== 1) {
    throw new Error(`se esperaba un boton "${name}" y hay ${found.length}`)
  }
  return found[0]
}

export function queryByLabelText(text) {
  const labels = [...document.querySelectorAll('label')].filter(
    (label) => visibleText(label) === normalizeText(text),
  )
  if (labels.length !== 1) {
    return null
  }
  const label = labels[0]
  if (label.htmlFor) {
    return document.getElementById(label.htmlFor)
  }
  return label.querySelector('textarea, input, select')
}

export function getByLabelText(text) {
  const control = queryByLabelText(text)
  if (control === null) {
    throw new Error(`no hay un control asociado a un <label> "${text}"`)
  }
  return control
}

export function closestAlert(element) {
  return element.closest('[role="alert"]')
}

export function describedByText(element) {
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  return ids.map((id) => {
    const target = document.getElementById(id)
    return target ? textOf(target) : ''
  })
}

export async function setFieldValue(element, value) {
  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')
  await act(async () => {
    descriptor.set.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export async function pressKey(element, key, options = {}) {
  let event
  await act(async () => {
    event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
    element.dispatchEvent(event)
  })
  return event
}

export async function click(element) {
  await act(async () => {
    element.click()
  })
}
