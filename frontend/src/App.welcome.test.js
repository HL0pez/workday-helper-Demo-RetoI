import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY } from './test/microcopy.js'
import { CAPABILITIES, deferred, jsonResponse, networkError } from './test/fakeApi.js'
import {
  accessibleName,
  click,
  closestAlert,
  getButton,
  getByText,
  pressKey,
  queryAllButtons,
  queryAllByText,
  settle,
  waitFor,
} from './test/dom.js'
import {
  getComposer,
  installFakeApi,
  messagePosts,
  renderApp,
  renderReadyApp,
  renderReadyAppWithWelcome,
  teardown,
} from './test/app.js'

let api

beforeEach(() => {
  api = installFakeApi()
})

afterEach(async () => {
  await teardown()
})

const capabilityFailures = [
  ['falla de red', () => networkError()],
  ['500', () => jsonResponse({ detail: 'error' }, 500)],
]

function header() {
  const element = document.querySelector('header')
  expect(element).not.toBeNull()
  return element
}

describeStage(5, 'AC-5.1 estructura: encabezado y aviso permanente', () => {
  it('AC-5.1 el encabezado muestra app.title y notice.simulated mientras cargan las capacidades', async () => {
    const pending = deferred()
    api.queue('GET /api/capabilities', () => pending.promise)
    await renderApp()
    expect(queryAllByText(COPY['app.title'], header()).length).toBeGreaterThan(0)
    expect(queryAllByText(COPY['notice.simulated'], header())).toHaveLength(1)
  })

  it.each(capabilityFailures)('AC-5.1 el aviso permanente se ve aunque /api/capabilities falle (%s)', async (_, failure) => {
    api.queue('GET /api/capabilities', failure)
    await renderApp()
    await waitFor(() => {
      expect(queryAllByText(COPY['error.capabilities'])).toHaveLength(1)
    })
    expect(queryAllByText(COPY['app.title'], header()).length).toBeGreaterThan(0)
    expect(queryAllByText(COPY['notice.simulated'], header())).toHaveLength(1)
  })

  it('AC-5.1 index.html declara lang="es"', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    expect(html).toMatch(/<html[^>]*\slang="es"/)
  })

  it('AC-5.1 el aviso no tiene botón para cerrarlo', async () => {
    await renderReadyApp()
    const notice = getByText(COPY['notice.simulated'], header())
    expect(notice.querySelectorAll('button')).toHaveLength(0)
    for (const button of header().querySelectorAll('button')) {
      expect(accessibleName(button)).toBe(COPY['action.newConversation'])
    }
  })
})

describeStage(5, 'AC-5.2 panel de bienvenida desde /api/capabilities', () => {
  it('AC-5.2 muestra welcome.loading mientras se espera /api/capabilities', async () => {
    const pending = deferred()
    api.queue('GET /api/capabilities', () => pending.promise)
    await renderApp()
    await settle()
    expect(queryAllByText(COPY['welcome.loading'])).toHaveLength(1)
    expect(queryAllByText(CAPABILITIES.disclaimer)).toHaveLength(0)
    expect(api.callsTo('GET /api/capabilities')).toHaveLength(1)
  })

  it('AC-5.2 muestra título, introducción, capacidades, limitaciones, ejemplos y disclaimer', async () => {
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    for (const key of [
      'welcome.title',
      'welcome.intro',
      'welcome.capabilitiesHeading',
      'welcome.limitationsHeading',
      'welcome.examplesHeading',
    ]) {
      expect(queryAllByText(COPY[key]), key).toHaveLength(1)
    }
    for (const text of [...CAPABILITIES.capabilities, ...CAPABILITIES.limitations]) {
      const element = getByText(text)
      expect(element.closest('li'), text).not.toBeNull()
    }
    expect(queryAllByText(CAPABILITIES.disclaimer)).toHaveLength(1)
    expect(queryAllByText(COPY['welcome.loading'])).toHaveLength(0)
  })

  it('AC-5.2 cada ejemplo es un <button> con el texto recibido', async () => {
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    for (const example of CAPABILITIES.examples) {
      const button = getButton(example)
      expect(button.tagName).toBe('BUTTON')
    }
  })

  it.each(capabilityFailures)(
    'AC-5.2 si /api/capabilities falla (%s) muestra error.capabilities en role=alert y Reintentar repite el GET',
    async (_, failure) => {
      api.queue('GET /api/capabilities', failure)
      await renderApp()
      const message = await waitFor(() => getByText(COPY['error.capabilities']))
      expect(closestAlert(message)).not.toBeNull()
      expect(queryAllByText(COPY['welcome.loading'])).toHaveLength(0)
      await click(getButton(COPY['action.retry']))
      await waitFor(() => {
        expect(queryAllByText(CAPABILITIES.disclaimer)).toHaveLength(1)
      })
      expect(api.callsTo('GET /api/capabilities')).toHaveLength(2)
      expect(queryAllByText(COPY['error.capabilities'])).toHaveLength(0)
      expect(queryAllButtons(COPY['action.retry'])).toHaveLength(0)
    },
  )

  it('AC-5.2 si /api/capabilities falla el chat sigue disponible', async () => {
    api.queue('GET /api/capabilities', () => networkError())
    await renderApp()
    await waitFor(() => {
      expect(queryAllByText(COPY['error.capabilities'])).toHaveLength(1)
      expect(getComposer().disabled).toBe(false)
    })
  })
})

describeStage(5, 'AC-5.3 ejemplos', () => {
  it('AC-5.3 activar un ejemplo copia el texto al área, le pone el foco y no envía', async () => {
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    const example = CAPABILITIES.examples[1]
    await click(getButton(example))
    await settle()
    const composer = getComposer()
    expect(composer.value).toBe(example)
    expect(document.activeElement).toBe(composer)
    expect(messagePosts(api)).toHaveLength(0)
  })

  it('AC-5.3 los ejemplos están deshabilitados hasta que existe la conversación', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations', () => pending.promise)
    await renderApp()
    await waitFor(() => {
      expect(queryAllButtons(CAPABILITIES.examples[0])).toHaveLength(1)
    })
    for (const example of CAPABILITIES.examples) {
      expect(getButton(example).disabled, example).toBe(true)
    }
    pending.resolve(jsonResponse({ id: '00000000-0000-4000-8000-0000000000aa', created_at: '2026-01-01T12:00:00Z' }, 201))
    await waitFor(() => {
      for (const example of CAPABILITIES.examples) {
        expect(getButton(example).disabled, example).toBe(false)
      }
    })
  })

  it('AC-5.3 el ejemplo copiado se puede enviar con Enter', async () => {
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    const example = CAPABILITIES.examples[0]
    await click(getButton(example))
    await pressKey(getComposer(), 'Enter')
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    expect(messagePosts(api)[0].json).toEqual({ content: example })
  })
})
