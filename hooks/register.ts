import type { EngineInterface, Register } from 'claude-code'

import type { Loaded, Options } from './rules'
import {
  fillLists,
  idOf,
  isInUse,
  isLoaded,
  isLocked,
  isToolLoaded,
  loadedOf,
  serverIdOf,
  trimAgents,
  trimInstructions,
  trimSkills,
} from './rules'
import { addCompanions, fixNames, hasHandHint, hasShort, listedIn, shorten, withMoved, withoutMoved } from './tools'

// What was held back is kept by project: a resumed or forked session has only the store.
type Held = { agents?: string; instructions?: Record<string, string> }
const PROJECTS = 10

async function recall($: EngineInterface): Promise<Held> {
  const held = await $.store.get(`project:${await $.session.root()}`)

  return (held ?? {}) as Held
}

async function hold($: EngineInterface, more: Held) {
  const root = await $.session.root()
  const before = await recall($)
  const instructions = { ...before.instructions, ...more.instructions }
  await $.store.set(`project:${root}`, { ...before, ...more, instructions })
  // Only the latest projects stay.
  const listed = await $.store.get('projects')
  const others = Array.isArray(listed) ? listed.filter(one => one !== root) : []
  const all = [...others, root]
  for (const old of all.slice(0, -PROJECTS)) await $.store.delete(`project:${old}`)
  await $.store.set('projects', all.slice(-PROJECTS))
}

// The commands there are, to tell a skill from a line in a skill's description.
async function listCommands($: EngineInterface) {
  const commands = await $.command.list().catch(() => [])

  return new Map(commands.map(({ name, description }) => [name, description ?? '']))
}

async function listIds($: EngineInterface) {
  const tools = await $.tool.list()

  return [...new Set(tools.map(({ name }) => idOf(name)))]
}

// The servers of the session, also those without tools.
async function listServers($: EngineInterface) {
  const { value } = await $.state.get({ plugin: 'engine', key: 'servers' })

  return new Set((value ?? []).map(({ name }) => serverIdOf(name)))
}

// An installed copy sits in `cache/<marketplace>/<plugin>/<version>`. Only there
// may the lists change: a source folder stays free of anyone's own tool names.
const isInstalled = (root: string) =>
  /\/cache\/[^/]+\/tinygear-lazyloader\/[^/]+\/?$/.test(root.replaceAll('\\', '/'))

// Lists what is postponed below each setting, in this plugin's own plugin.json. At the
// start, when servers may still be connecting, names are only added. After a turn, with
// `seen`, the lists are made anew.
async function refresh(
  $: EngineInterface,
  loaded: Loaded,
  seen?: { options: Options; skills: string[]; note: string },
) {
  if (!isInstalled($.plugin.root)) return
  const tools = (await $.tool.list()).map(({ name }) => name)
  const skills = (seen?.skills ?? []).map(name => `skill:${name}`)
  const ids = [...new Set(tools.map(idOf)), ...skills]
  const before = await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)
  const text = fillLists(before, loaded, ids, seen && { ...seen, names: [...tools, ...ids] })
  if (text !== before) await $.fs.write(`${$.plugin.root}/.claude-plugin/plugin.json`, text)
}

export const register: Register = (on, options) => {
  const loaded = loadedOf(options)
  const hint = Number(options.hint_length) || 0
  // The skills listed in this session.
  const seenSkills = new Set<string>()
  // For each tool we have a shorter description for: whether it still fits.
  const shortened = new Map<string, boolean>()
  // The instructions held back, by server.
  const held = new Map<string, string>()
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

  const reset = () => {
    announced = false
    listed = new Set()
    added = new Set()
    for (const one of [given, agents, found, seenSkills, held]) one.clear()
  }

  on('session.start', async ($, e, next) => {
    // Also runs after a save, which reloads the plugin.
    announced = false
    found.clear()
    // Kept by earlier versions, for all projects together.
    for (const old of ['agents', 'instructions', 'skills']) await $.store.delete(old).catch(() => undefined)
    await refresh($, loaded).catch(() => undefined)

    return next(e)
  })

  // After /clear or a resume the process goes on with another conversation, without a
  // `session.start`.
  on('session.end', async ($, e, next) => {
    if (e.reason !== 'unload') reset()

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const fits = [...shortened.values()].filter(Boolean).length
    const note = shortened.size > 0 ? `SHORTER DESCRIPTIONS in use: ${fits} of ${shortened.size}` : ''
    await refresh($, loaded, { options, skills: [...seenSkills], note }).catch(() => undefined)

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
    const text = fixNames(e.text, loaded, add, isRepeat ? added : undefined, hint > 0)
    if (!isFirst && !e.agentId) added = new Set()

    return text === null ? { text } : next({ ...e, text })
  }).catch(($, e, next) => next(e))

  on('tool.describe', async ($, e, next) => {
    const own = await next(e)
    const short = shorten(e.tool, own.description)
    const told = { ...own, description: withMoved(e.tool, short) }
    if (hasShort(e.tool)) shortened.set(e.tool, short !== own.description)
    if (!isToolLoaded(loaded, e.tool)) return { ...told, isDeferred: true }

    return e.isDeferred && !isLocked(e.tool) ? { ...told, isDeferred: false } : told
  })

  // What the system prompt says about one tool goes with that tool.
  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)

    return {
      sections: sections.flatMap(section => {
        const text = withoutMoved(section.text, e.tools)

        return text === null ? [] : [{ ...section, text }]
      }),
    }
  }).catch(($, e, next) => next(e))

  on('prompt.attachment', { type: 'skill_listing' }, async ($, e, next) => {
    const { text, skills } = trimSkills(e.text, loaded, await listCommands($), hint)
    for (const name of skills) seenSkills.add(name)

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
    // Not kept means not cut. A subagent's own list may be shorter: it stays in memory.
    if (!e.agentId) await hold($, { agents: all })
    agents.set(who, all)

    return next({ ...e, text })
  }).catch(($, e, next) => next(e))

  // A postponed server's instructions wait until ToolSearch loads one of its tools.
  on('prompt.attachment', { type: 'mcp_instructions_delta' }, async ($, e, next) => {
    const servers = await listIds($)
    const connected = await listServers($).catch(() => new Set<string>())
    const { text, cut } = trimInstructions(e.text, loaded, servers, connected, hint, hasHandHint)
    const ids = Object.keys(cut)
    if (ids.length === 0) return next(e)
    // Not kept means not cut: Claude would never get them.
    await hold($, { instructions: cut })
    for (const id of ids) {
      held.set(id, cut[id] ?? '')
      given.delete(`${e.agentId} ${id}`)
    }

    return text === null ? { text } : next({ ...e, text })
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'ToolSearch' }, async ($, e, next) => {
    const names = new Set((await $.tool.list().catch(() => [])).map(({ name }) => name))
    const query = addCompanions(
      e.query,
      name =>
        names.has(name) && !isToolLoaded(loaded, name) && !found.has(`${e.agentId} ${name}`),
    )
    const ran = await next({ ...e, query })
    if (ran.deny !== undefined || ran.isError) return ran
    for (const name of ran.result.matches) found.add(`${e.agentId} ${name}`)
    const kept: Held = await recall($).catch(() => ({}))
    const context: string[] = []
    for (const id of new Set(ran.result.matches.map(idOf))) {
      const key = `${e.agentId} ${id}`
      const text = id === 'Agent' ? (agents.get(`${e.agentId}`) ?? kept.agents) : (held.get(id) ?? kept.instructions?.[id])
      if (!text || isInUse(loaded, id) || given.has(key)) continue
      given.add(key)
      context.push(text)
    }

    return context.length > 0 ? { ...ran, context: [...(ran.context ?? []), ...context] } : ran
  }).catch(($, e, next) => next(e))
}
