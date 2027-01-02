/** The Settings tab has one text setting for each of these. */
const SECTIONS = [
  { setting: 'preload_tools', prefix: '' },
  { setting: 'preload_servers', prefix: 'mcp__' },
  { setting: 'preload_skills', prefix: 'skill:' },
] as const

const HEADER = 'POSTPONED: '
const NOBODY = 'None'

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

/** plugin.json with the postponed names below each setting: those listed before and `ids`. */
export const fillLists = (manifest: string, loaded: Loaded, ids: string[]) => {
  const parsed = JSON.parse(manifest)
  const userConfig = { ...parsed.userConfig }
  for (const section of SECTIONS) {
    const { setting, prefix } = section
    const field = userConfig[setting]
    const before = namesIn(String(field.description ?? '').replace(HEADER, ''))
    const found = ids.filter(id => sectionOf(id) === section).map(id => id.slice(prefix.length))
    const postponed = [...new Set([...before, ...found])]
      .filter(name => name !== NOBODY && !isLoaded(loaded, prefix + name))
      .sort((a, b) => a.localeCompare(b))
    userConfig[setting] = {
      ...field,
      description: HEADER + (postponed.join(', ') || NOBODY),
    }
  }

  return `${JSON.stringify({ ...parsed, userConfig }, null, 2)}\n`
}

/** The skill list with postponed skills cut down to their names. */
export const trimSkills = (list: string, loaded: Loaded) => {
  const skills: string[] = []
  const names: string[] = []
  // A skill starts with "- name: " or "- name (alias): " and may run over several lines.
  const kept = list.split(/\n(?=- [\w:.-]+(?: \([^)]*\))?: )/).filter(entry => {
    const name = entry.match(/^- ([\w:.-]+)(?: \([^)]*\))?: /)?.[1]
    if (!name) return true
    skills.push(name)
    if (isLoaded(loaded, `skill:${name}`)) return true
    names.push(name)

    return false
  })
  if (names.length > 0)
    kept.push(
      `- Postponed skills, names only; call Skill when a task clearly needs one: ${names.join(', ')}`,
    )

  return { text: kept.join('\n'), skills }
}

/** The agent list cut down to names, or null if it holds none. */
export const trimAgents = (list: string) => {
  const names = [...list.matchAll(/^- ([^\s:]+(?::[^\s:]+)*): /gm)].map(([, name]) => name)
  if (names.length === 0) return null

  return `Agent types, names only; load Agent with ToolSearch for what they do: ${names.join(', ')}`
}

// What is nearly always needed right after: a second search would cost another turn.
const BROWSERS = ['mcp__Claude_Browser', 'mcp__claude-in-chrome']
const PAGE = ['computer', 'get_page_text']
const COMPANIONS = new Map([
  ['WebSearch', ['WebFetch']],
  ['EnterPlanMode', ['ExitPlanMode']],
  ...BROWSERS.flatMap(server =>
    ['navigate', 'preview_start'].map(
      name => [`${server}__${name}`, PAGE.map(page => `${server}__${page}`)] as const,
    ),
  ),
])

/** A `select:` query with the companions of its tools added, if `isMissing`. */
export const addCompanions = (query: string, isMissing: (name: string) => boolean) => {
  const [, head = '', body = ''] = query.match(/^(\s*select:)(.*)$/is) ?? []
  const asked = body.split(',').map(name => name.trim()).filter(Boolean)
  const more = asked.flatMap(name => COMPANIONS.get(name) ?? [])
  const add = [...new Set(more)].filter(name => !asked.includes(name) && isMissing(name))

  return add.length > 0 ? head + [...asked, ...add].join(',') : query
}

/** The tool servers' instructions without the postponed servers', and those by server. */
export const trimInstructions = (list: string, loaded: Loaded, servers: string[]) => {
  const cut: Record<string, string> = {}
  let id = ''
  const kept = list.split(/\n(?=## )/).filter(part => {
    // Any other heading belongs to the server above it.
    const named = `mcp__${part.match(/^## (.+)/)?.[1]?.replace(/[^\w-]/g, '_')}`
    if (servers.includes(named)) id = named
    if (!id || isLoaded(loaded, id)) return true
    cut[id] = cut[id] ? `${cut[id]}\n${part}` : part

    return false
  })

  // Only the introduction left: nothing to introduce.
  return { text: kept.some(part => part.startsWith('## ')) ? kept.join('\n') : null, cut }
}

const NAMES = /(before calling them:\n)((?:[^\n]+(?:\n|$))+)/
// A line is a name, or "name: when to use it".
const nameOf = (line: string) => line.split(': ')[0] ?? line

/** The names Claude Code lists. */
export const listedIn = (list: string) =>
  (list.match(NAMES)?.[2] ?? '').split('\n').filter(Boolean).map(nameOf)

const GROUPED = '"mcp__server__: a, b" means mcp__server__a and mcp__server__b; always use full names.'

/** One line for each server with several tools, so its prefix is not repeated. */
const groupNames = (lines: string[]) => {
  const groups = new Map<string, string[]>()
  for (const line of lines) {
    const id = idOf(line)
    // A line that says when to use the tool stays whole.
    const isPlain = id !== line && line.startsWith(`${id}__`) && !line.includes(': ')
    const key = isPlain ? `${id}__` : line
    groups.set(key, [...(groups.get(key) ?? []), line])
  }
  const grouped = [...groups].map(([key, [first = key, ...rest]]) =>
    rest.length > 0
      ? `${key}: ${[first, ...rest].map(name => name.slice(key.length)).join(', ')}`
      : first,
  )
  const text = [GROUPED, ...grouped]

  // A short list can be cheaper as it is.
  return text.join('\n').length < lines.join('\n').length ? text : lines
}

/**
 * The list of postponed tool names without the loaded ones and those in `told`, and
 * with those of `add` it lacks.
 */
export const fixNames = (
  list: string,
  loaded: Loaded,
  add: string[],
  told: ReadonlySet<string> = new Set(),
) => {
  const found = list.match(NAMES)
  if (!found) return list
  const [block = '', head = '', body = ''] = found
  const isWaiting = (name: string) =>
    !told.has(name) && (isLocked(name) || !isLoaded(loaded, idOf(name)))
  const before = body.split('\n').filter(Boolean)
  const names = new Set(before.map(nameOf))
  const lines = [
    ...before.filter(line => isWaiting(nameOf(line))),
    ...add.filter(name => !isLoaded(loaded, idOf(name)) && !names.has(name)),
  ]
  const end = body.endsWith('\n') ? '\n' : ''
  if (lines.length > 0) return list.replace(block, () => head + groupNames(lines).join('\n') + end)

  // Nothing left to name: drop the list, and keep what else the message says.
  const rest = list.slice((found.index ?? 0) + block.length).trim()

  return rest || null
}
