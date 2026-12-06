import { describe, expect, it } from 'vitest'
import { describeStage, parseStage, pendingReason } from './stage.js'

describe('AC-1.3 mecanismo de etapas en Vitest', () => {
  it.each([undefined, null, '', '   '])('AC-1.3 sin HARNESS_STAGE (%s) no hay pendientes', (value) => {
    expect(parseStage(value)).toBeNull()
    expect(pendingReason(8, parseStage(value))).toBeNull()
  })

  it.each([
    ['1', 1],
    [' 4 ', 4],
    ['8', 8],
  ])('AC-1.3 HARNESS_STAGE %s se interpreta como %i', (value, expected) => {
    expect(parseStage(value)).toBe(expected)
  })

  it.each(['0', '9', '-1', 'uno', '2.5', '1e0'])('AC-1.3 HARNESS_STAGE %s es invalida', (value) => {
    expect(() => parseStage(value)).toThrow('HARNESS_STAGE invalida')
  })

  it('AC-1.3 un test de etapa mayor queda pendiente con motivo', () => {
    expect(pendingReason(6, 1)).toBe('pendiente: etapa 6')
  })

  it.each([
    [1, 1],
    [2, 5],
    [8, 8],
  ])('AC-1.3 un test de etapa %i corre en la etapa %i', (testStage, current) => {
    expect(pendingReason(testStage, current)).toBeNull()
  })

  it.each([0, 9, 2.5, '3'])('AC-1.3 la etapa de un test (%s) debe ser un entero valido', (stage) => {
    expect(() => pendingReason(stage, 1)).toThrow('la etapa del test')
  })
})

describeStage(1, 'AC-1.3 describeStage ejecuta los tests de la etapa actual', () => {
  it('AC-1.3 se ejecuta en la etapa 1', () => {
    expect(true).toBe(true)
  })
})
