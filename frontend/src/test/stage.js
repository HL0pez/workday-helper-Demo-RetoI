import { describe } from 'vitest'

export const MIN_STAGE = 1
export const MAX_STAGE = 8

function isValidStage(value) {
  return Number.isInteger(value) && value >= MIN_STAGE && value <= MAX_STAGE
}

export function parseStage(value) {
  if (value === undefined || value === null || value.trim() === '') {
    return null
  }
  const text = value.trim()
  if (!/^[0-9]+$/.test(text) || !isValidStage(Number(text))) {
    throw new Error(
      `HARNESS_STAGE invalida: '${value}'; se espera un entero entre ${MIN_STAGE} y ${MAX_STAGE}`,
    )
  }
  return Number(text)
}

export function pendingReason(testStage, currentStage) {
  if (!isValidStage(testStage)) {
    throw new Error(`la etapa del test debe ser un entero entre ${MIN_STAGE} y ${MAX_STAGE}`)
  }
  if (currentStage === null || testStage <= currentStage) {
    return null
  }
  return `pendiente: etapa ${testStage}`
}

export function describeStage(stage, name, fn) {
  const reason = pendingReason(stage, parseStage(process.env.HARNESS_STAGE))
  const title = reason === null ? name : `${name} (${reason})`
  return describe.skipIf(reason !== null)(title, fn)
}
