import type { EngineInterface, Register } from 'claude-code'

import type { Loaded } from './rules'
import {
  fillLists,
  fixNames,
  idOf,
  isLoaded,
  isLocked,
  loadedOf,
  trimInstructions,
  trimSkills,
} from './rules'

const loadSkills = async ($: EngineInterface): Promise<string[]> => {
  const kept = await $.store.get('skills').catch(() => undefined)

  return Array.isArray(kept) ? kept.filter(one => typeof one === 'string') : []
}

const loadInstructions = async ($: EngineInterface) =>
  ((await $.store.get('instructions').catch(() => undefined)) ?? {}) as Record<string, string>

const listIds = async ($: EngineInterface) => [
  ...new Set((await $.tool.list()).map(({ name }) => idOf(name))),
]

// An installed copy sits in `cache/<marketplace>/<plugin>/<version>`. Only there
// may the lists change: a source folder stays free of anyone's own tool names.
const isInstalled = (root: string) =>
  /\/cache\/[^/]+\/postpone-tools\/[^/]+\/?$/.test(root.replaceAll('\\', '/'))

// Lists what is postponed below each setting, in this plugin's own plugin.json.
const refresh = async ($: EngineInterface, loaded: Loaded) => {
  if (!isInstalled($.plugin.root)) return
  const manifest = `${$.plugin.root}/.claude-plugin/plugin.json`
  const ids = [...(await listIds($)), ...(await loadSkills($)).map(name => `skill:${name}`)]
  const before = await $.fs.read(manifest)
  const text = fillLists(before, loaded, ids)
  if (text !== before) await $.fs.write(manifest, text)
}

export const register: Register = (on, options) => {
  const loaded = loadedOf(options)
  // Whose instructions Claude, or a subagent, has been given since they were cut.
  const given = new Set<string>()
  let announced = false

  on('session.start', async ($, e, next) => {
    // Also runs after a save, which reloads the plugin.
    announced = false
    await refresh($, loaded).catch(() => undefined)

    return next(e)
  })

  // Servers may connect after the start, so the lists are filled again after a turn.
  on('turn.complete', async ($, e, next) => {
    await refresh($, loaded).catch(() => undefined)

    return next(e)
  })

  // Claude Code writes the first list of names before it asks `tool.describe`, so
  // that list still lacks what only this plugin postpones. A subagent may have
  // fewer tools than `tool.list` gives: nothing is added to its list.
  on('prompt.attachment', { type: 'deferred_tools_delta' }, async ($, e, next) => {
    const isFirst = !e.agentId && !announced
    const add = isFirst ? (await $.tool.list()).map(({ name }) => name) : []
    if (isFirst) announced = true
    const text = fixNames(e.text, loaded, add)

    return text === null ? { text } : next({ ...e, text })
  }).catch(($, e, next) => next(e))

  on('tool.describe', async (_, e, next) => {
    const told = await next(e)
    if (!isLoaded(loaded, idOf(e.tool))) return { ...told, isDeferred: true }

    return e.isDeferred && !isLocked(e.tool) ? { ...told, isDeferred: false } : told
  })

  on('prompt.attachment', { type: 'skill_listing' }, async ($, e, next) => {
    const { text, skills } = trimSkills(e.text, loaded)
    const before = await loadSkills($)
    const all = [...new Set([...before, ...skills])].sort()
    if (all.length > before.length) await $.store.set('skills', all).catch(() => undefined)

    return next({ ...e, text })
  })

  // A postponed server's instructions wait until ToolSearch loads one of its tools.
  on('prompt.attachment', { type: 'mcp_instructions_delta' }, async ($, e, next) => {
    const { text, cut } = trimInstructions(e.text, loaded, await listIds($))
    const ids = Object.keys(cut)
    if (ids.length === 0) return next(e)
    // Not kept means not cut: Claude would never get them.
    await $.store.set('instructions', { ...(await loadInstructions($)), ...cut })
    for (const id of ids) given.delete(`${e.agentId} ${id}`)

    return text === null ? { text } : next({ ...e, text })
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'ToolSearch' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny !== undefined || ran.isError) return ran
    const instructions = await loadInstructions($)
    const context: string[] = []
    for (const id of new Set(ran.result.matches.map(idOf))) {
      const key = `${e.agentId} ${id}`
      const text = instructions[id]
      if (!text || isLoaded(loaded, id) || given.has(key)) continue
      given.add(key)
      context.push(text)
    }

    return context.length > 0 ? { ...ran, context: [...(ran.context ?? []), ...context] } : ran
  }).catch(($, e, next) => next(e))
}
