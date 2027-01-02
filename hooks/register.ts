import type { EngineInterface, Register } from 'claude-code'

import type { Loaded } from './rules'
import {
  addCompanions,
  fillLists,
  fixNames,
  idOf,
  isLoaded,
  isLocked,
  listedIn,
  loadedOf,
  trimAgents,
  trimInstructions,
  trimSkills,
} from './rules'
import { shorten } from './short'

async function loadSkills($: EngineInterface): Promise<string[]> {
  const kept = await $.store.get('skills').catch(() => undefined)

  return Array.isArray(kept) ? kept.filter(one => typeof one === 'string') : []
}

async function loadInstructions($: EngineInterface) {
  const kept = await $.store.get('instructions').catch(() => undefined)

  return (kept ?? {}) as Record<string, string>
}

async function listIds($: EngineInterface) {
  const tools = await $.tool.list()

  return [...new Set(tools.map(({ name }) => idOf(name)))]
}

// An installed copy sits in `cache/<marketplace>/<plugin>/<version>`. Only there
// may the lists change: a source folder stays free of anyone's own tool names.
const isInstalled = (root: string) =>
  /\/cache\/[^/]+\/postpone-tools\/[^/]+\/?$/.test(root.replaceAll('\\', '/'))

// Lists what is postponed below each setting, in this plugin's own plugin.json.
async function refresh($: EngineInterface, loaded: Loaded) {
  if (!isInstalled($.plugin.root)) return
  const tools = await listIds($)
  const skills = await loadSkills($)
  const ids = [...tools, ...skills.map(name => `skill:${name}`)]
  const before = await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)
  const text = fillLists(before, loaded, ids)
  if (text !== before) await $.fs.write(`${$.plugin.root}/.claude-plugin/plugin.json`, text)
}

export const register: Register = (on, options) => {
  const loaded = loadedOf(options)
  // Whose instructions Claude, or a subagent, has been given since they were cut.
  const given = new Set<string>()
  // The agent lists cut down to names, by who was to get them.
  const agents = new Map<string, string>()
  // The tools ToolSearch has loaded, by who asked.
  const found = new Set<string>()
  let announced = false
  // The first list as Claude Code wrote it, and the names this plugin added to it.
  let listed = new Set<string>()
  let added = new Set<string>()

  on('session.start', async ($, e, next) => {
    // Also runs after a save, which reloads the plugin.
    announced = false
    found.clear()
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
    const names = listedIn(e.text)
    if (isFirst) {
      announced = true
      listed = new Set(names)
      added = new Set(add.filter(name => !listed.has(name)))
    }
    // Claude Code lists the added names itself in the next message: once is enough.
    // A list that repeats the first one is a new start, after compaction: it stays whole.
    const isRepeat = !isFirst && !e.agentId && !names.some(name => listed.has(name))
    const text = fixNames(e.text, loaded, add, isRepeat ? added : undefined)
    if (!isFirst && !e.agentId) added = new Set()

    return text === null ? { text } : next({ ...e, text })
  }).catch(($, e, next) => next(e))

  on('tool.describe', async ($, e, next) => {
    const own = await next(e)
    const told = { ...own, description: shorten(e.tool, own.description) }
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

  // The descriptions of agent types wait until ToolSearch loads Agent. Once loaded it
  // stays so, also after compaction: from then on the list is left whole.
  on('prompt.attachment', { type: 'agent_listing_delta' }, async ($, e, next) => {
    const who = `${e.agentId}`
    const text = trimAgents(e.text)
    if (text === null || isLoaded(loaded, 'Agent') || given.has(`${who} Agent`)) return next(e)
    const before = agents.get(who)
    const isWhole = !before || e.text.startsWith('Available agent types')
    const all = isWhole ? e.text : `${before}\n\n${e.text}`
    // Kept for a resumed session, which has only the store. Not kept means not cut.
    await $.store.set('agents', all)
    agents.set(who, all)

    return next({ ...e, text })
  }).catch(($, e, next) => next(e))

  // A postponed server's instructions wait until ToolSearch loads one of its tools.
  on('prompt.attachment', { type: 'mcp_instructions_delta' }, async ($, e, next) => {
    const servers = await listIds($)
    const { text, cut } = trimInstructions(e.text, loaded, servers)
    const ids = Object.keys(cut)
    if (ids.length === 0) return next(e)
    // Not kept means not cut: Claude would never get them.
    await $.store.set('instructions', { ...(await loadInstructions($)), ...cut })
    for (const id of ids) given.delete(`${e.agentId} ${id}`)

    return text === null ? { text } : next({ ...e, text })
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'ToolSearch' }, async ($, e, next) => {
    const names = new Set((await $.tool.list().catch(() => [])).map(({ name }) => name))
    const query = addCompanions(
      e.query,
      name =>
        names.has(name) && !isLoaded(loaded, idOf(name)) && !found.has(`${e.agentId} ${name}`),
    )
    const ran = await next({ ...e, query })
    if (ran.deny !== undefined || ran.isError) return ran
    for (const name of ran.result.matches) found.add(`${e.agentId} ${name}`)
    const instructions = await loadInstructions($)
    const stored = await $.store.get('agents').catch(() => undefined)
    const kept = typeof stored === 'string' ? stored : undefined
    const context: string[] = []
    for (const id of new Set(ran.result.matches.map(idOf))) {
      const key = `${e.agentId} ${id}`
      const text = id === 'Agent' ? (agents.get(`${e.agentId}`) ?? kept) : instructions[id]
      if (!text || isLoaded(loaded, id) || given.has(key)) continue
      given.add(key)
      context.push(text)
    }

    return context.length > 0 ? { ...ran, context: [...(ran.context ?? []), ...context] } : ran
  }).catch(($, e, next) => next(e))
}
