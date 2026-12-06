import { expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY } from './test/microcopy.js'

const COPY_MODULE = './copy.js'

describeStage(5, 'AC-5.12 microcopy en español rioplatense', () => {
  it('AC-5.12 src/copy.js exporta copy con exactamente las claves y textos de la sección 10', async () => {
    const module = await import(COPY_MODULE)
    expect(module.copy).toEqual(COPY)
  })
})
