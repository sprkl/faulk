/**
 * What the field of a point's value (and the ramp's) says when it does not read a text (#984): for a choice, the options as the
 * interface names them and their numbers; for a whole number, its range; else how to write a value. Pure: the words come from
 * the catalogue it is given.
 */

import type { MessageKey } from '../../../lib/i18n'
import type { Axis } from './model'

type Say = (key: MessageKey, vars?: Record<string, string | number>) => string

/** The message of a refused value; `shift` says whether a shift ("+1.5") is also read, which the ramp's field does not. */
export function refusedValue(axis: Axis, say: Say, example: string, shift: boolean): string {
  const options = axis.options
  if (options && options.length > 0 && axis.numbered) {
    return say(shift ? 'automation.invalidNumberedShift' : 'automation.invalidNumbered', { list: options.map((o) => o.label).join(', ') })
  }
  if (options && options.length > 0) {
    return say(shift ? 'automation.invalidChoiceShift' : 'automation.invalidChoice', {
      list: options.map((o) => o.label).join(', '),
      min: options[0]!.value,
      max: options[options.length - 1]!.value,
    })
  }
  if (axis.steps) return say(shift ? 'automation.invalidWholeShift' : 'automation.invalidWhole', { min: axis.min, max: axis.max })
  return say(shift ? 'automation.pointInvalid' : 'automation.rampBadValue', { example })
}
