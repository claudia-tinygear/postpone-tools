/** The Settings tab has one text setting for each of these. */
const SECTIONS = [
  { setting: 'preload_tools', prefix: '' },
  { setting: 'preload_servers', prefix: 'mcp__' },
  { setting: 'preload_skills', prefix: 'skill:' },
] as const

const HEADER = 'POSTPONED: '
const NOBODY = 'None'
// Between the list and the notes after it.
const NOTE = ' | '

export type Options = Readonly<Record<string, unknown>>
export type Loaded = ReadonlySet<string>

// ToolSearch loads the postponed ones. The others end a run or hand back its
// result: a model that had to search for them could get stuck.
const LOCKED = ['ToolSearch', 'StructuredOutput', 'EndConversation', 'SubagentHandback']
export const isLocked = (id: string) => LOCKED.includes(id)

/** An MCP tool goes by its server, so a server is one name. */
export const idOf = (tool: string) =>
  tool.startsWith('mcp__') ? tool.split('__').slice(0, 2).join('__') : tool

const low = (name: string) => name.toLowerCase()
const namesIn = (text: unknown) => (typeof text === 'string' ? text.split(/[,\s]+/).filter(Boolean) : [])
const sectionOf = (id: string) => SECTIONS.findLast(({ prefix }) => id.startsWith(prefix))

/** The names typed in the settings, in any case. */
export const loadedOf = (options: Options): Loaded =>
  new Set(
    SECTIONS.flatMap(({ setting, prefix }) =>
      namesIn(options[setting]).map(name => low(prefix + name)),
    ),
  )

/** Anything not named, so anything new, is postponed. */
export const isLoaded = (loaded: Loaded, id: string) => isLocked(id) || loaded.has(low(id))

/** A tool counts as loaded by its server, or by its own full name. */
export const isToolLoaded = (loaded: Loaded, tool: string) =>
  isLoaded(loaded, idOf(tool)) || loaded.has(low(tool))

/** Whether Claude can use any tool of `id` without a search. */
export const isInUse = (loaded: Loaded, id: string) =>
  isLoaded(loaded, id) || [...loaded].some(name => name.startsWith(`${low(id)}__`))

/** The id of a server by the name Claude Code gives it. */
export const serverIdOf = (name: string) => `mcp__${name.replace(/[^\w-]/g, '_')}`

/** What a whole session had: `names` are its tools, servers and skills. */
export type Seen = Readonly<{ options: Options; names: string[]; note?: string }>

/**
 * plugin.json with the postponed names below each setting. With `seen` the lists are
 * made anew, with the typed names it lacks; without, `ids` are added to those listed.
 */
export const fillLists = (manifest: string, loaded: Loaded, ids: string[], seen?: Seen) => {
  const parsed = JSON.parse(manifest)
  const userConfig = { ...parsed.userConfig }
  const names = new Set(seen?.names.map(low))
  for (const section of SECTIONS) {
    const { setting, prefix } = section
    const field = userConfig[setting]
    const [list = ''] = String(field.description ?? '').replace(HEADER, '').split(NOTE)
    const found = ids.filter(id => sectionOf(id) === section).map(id => id.slice(prefix.length))
    // A session without a skill list says nothing about skills: theirs stays as it was.
    const isNew = seen && (setting !== 'preload_skills' || found.length > 0)
    const before = isNew ? [] : namesIn(list)
    const postponed = [...new Set([...before, ...found])]
      .filter(name => name !== NOBODY && !isLoaded(loaded, prefix + name))
      .sort((a, b) => a.localeCompare(b))
    const missing = isNew
      ? namesIn(seen.options[setting]).filter(name => !names.has(low(prefix + name)))
      : []
    const notes = [
      HEADER + (postponed.join(', ') || NOBODY),
      ...(missing.length > 0 ? [`NOT FOUND in the last session: ${missing.join(', ')}`] : []),
      ...(seen?.note && setting === 'preload_tools' ? [seen.note] : []),
    ]
    userConfig[setting] = { ...field, description: notes.join(NOTE) }
  }

  return `${JSON.stringify({ ...parsed, userConfig }, null, 2)}\n`
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The start of a text in at most `max` characters: its first sentence if that fits. */
export const hintOf = (text: string, max: number) => {
  const line = flat(text)
  if (max <= 0 || line.length <= max) return max > 0 ? line : ''
  const sentence = line.match(/^.*?(?<!\b(?:e\.g|i\.e|vs|etc))[.!?](?=\s)/i)?.[0]
  if (sentence && sentence.length <= max) return sentence

  return `${line.slice(0, max).replace(/\s+\S*$/, '')}…`
}

// "- name: " or "- shown name (name): ".
const SKILL = /^- ([\w:.-]+)(?: \(([^)]*)\))?(?:: ([\s\S]*)|\s*)$/

/**
 * The skill list with postponed skills cut down to a hint, or their names. `known` has
 * the descriptions of the commands there are: any other entry is left as it is.
 */
export const trimSkills = (
  list: string,
  loaded: Loaded,
  known: ReadonlyMap<string, string> = new Map(),
  hint = 0,
) => {
  const skills: string[] = []
  const kept: string[] = []
  const hinted: string[] = []
  const names: string[] = []
  let end = ''
  let above = ''
  let aboveText = ''
  const parts = list.split(/\n(?=- \S)/)
  for (const [at, part] of parts.entries()) {
    // After the last skill, a new paragraph may be about the whole list.
    const stop = at === parts.length - 1 && part.startsWith('- ') ? part.search(/\n\s*\n/) : -1
    const entry = stop < 0 ? part : part.slice(0, stop)
    if (stop >= 0) end = part.slice(stop)
    const [, name = '', alias = '', about = ''] = entry.match(SKILL) ?? []
    const command = known.has(name) ? name : alias
    if (!name || (known.size > 0 && !known.has(command))) {
      // A line of the description above goes where that went.
      const isInside = above !== '' && aboveText.includes(flat(entry))
      if (!isInside || isLoaded(loaded, `skill:${above}`)) kept.push(entry)
      continue
    }
    above = name
    aboveText = flat(known.get(command) ?? '')
    skills.push(name)
    const short = hintOf(about, hint)
    if (isLoaded(loaded, `skill:${name}`)) kept.push(entry)
    else if (short) hinted.push(`- ${name}: ${short}`)
    else names.push(name)
  }
  const last = names.length > 0 ? [`- ${names.join(', ')}`] : []

  return { text: [...kept, ...hinted, ...last].join('\n') + end, skills }
}

/** Where a notice starts that something is gone, or -1. */
const noticeAt = (text: string) =>
  text.search(/\n\s*\n(?=[^\n]*(?:no longer|disconnected|removed)[^\n]*:?(?:\n|$))/i)

/** The agent list cut down to names and notices, or null if it holds no descriptions. */
export const trimAgents = (list: string) => {
  const at = noticeAt(list)
  const text = at < 0 ? list : list.slice(0, at)
  const names = [...text.matchAll(/^- ([^\s:]+(?::[^\s:]+)*): /gm)].map(([, name]) => name)
  if (names.length === 0) return null

  return `Agent types: ${names.join(', ')}${at < 0 ? '' : list.slice(at)}`
}

/**
 * The tool servers' instructions with the postponed servers' cut down to a hint, or
 * left out, and those by server. `servers` have tools. Of the others `connected`,
 * nothing is cut: no search would ever bring it back.
 */
export const trimInstructions = (
  list: string,
  loaded: Loaded,
  servers: string[],
  connected: ReadonlySet<string> = new Set(),
  hint = 0,
  isHinted: (id: string) => boolean = () => false,
) => {
  const cut: Record<string, string> = {}
  const at = noticeAt(list)
  const end = at < 0 ? '' : list.slice(at)
  let id = ''
  const kept = (at < 0 ? list : list.slice(0, at)).split(/\n(?=## )/).flatMap(part => {
    // Any heading that names no server belongs to the server above it.
    const [heading = '', name = ''] = part.match(/^## (.+)/) ?? []
    const named = serverIdOf(name)
    if (name && (servers.includes(named) || connected.has(named))) id = named
    if (!servers.includes(id) || isInUse(loaded, id)) return [part]
    const isFirst = !cut[id]
    cut[id] = isFirst ? part : `${cut[id]}\n${part}`
    // A hint written by hand is beside the server's name already.
    const short = isFirst && !isHinted(id) ? hintOf(part.slice(heading.length), hint) : ''

    return short ? [`${heading}\n${short}`] : []
  })
  if (kept.some(part => part.startsWith('## '))) return { text: kept.join('\n') + end, cut }

  // Only the introduction left: nothing to introduce.
  return { text: end.trim() || null, cut }
}
