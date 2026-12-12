import { z } from 'zod'
import { TOOLS, TOOL_NAMES } from '../engine/tools'
import type { GmToolDef } from './types'

// Keywords that strict tool schemas do not accept. Bounds are enforced by the
// engine's handlers instead.
const UNSUPPORTED = new Set([
  '$schema', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', 'format', 'default',
])

function sanitise(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitise)
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) {
      if (!UNSUPPORTED.has(key)) out[key] = sanitise(value)
    }
    return out
  }
  return node
}

/**
 * The tool list sent to the model. Built once, in a fixed order, so the cached
 * prompt prefix never changes between requests.
 */
export const GM_TOOLS: GmToolDef[] = TOOL_NAMES.map((name) => ({
  name,
  description: TOOLS[name].description,
  input_schema: sanitise(z.toJSONSchema(TOOLS[name].schema)) as Record<string, unknown>,
}))
