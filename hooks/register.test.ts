import { expect, mock, test } from 'claude-code/testing'

import { addCompanions, fillLists, fixNames, hintOf, loadedOf, trimAgents, trimInstructions, trimSkills } from './rules'
import { shorten } from './short'

const LIST = [
  'The following skills are available for use with the Skill tool:',
  '',
  '- kat: Delegate to Kat.',
  '- claude-api: Reference for the API.',
  'TRIGGER: whenever Claude is named',
  '- review (check): Reads the change.',
  '- anthropic-skills:docx: Word files.',
].join('\n')

const tools = ['Bash', 'ToolSearch', 'ReportFindings', 'mcp__fake__one', 'mcp__fake__two']

const SAVED = { preload_tools: 'Bash', preload_servers: 'demo', preload_skills: 'kat' }
const MANIFEST = JSON.stringify({
  name: 'tinygear-lazyloader',
  userConfig: {
    preload_tools: { title: 'Preload Tool', description: 'POSTPONED: WebSearch' },
    preload_servers: { title: 'Preload Server', description: 'POSTPONED: None' },
    preload_skills: { title: 'Preload Skill', description: 'POSTPONED: claude-api' },
  },
})

const beneath = (on: any, kept?: Map<string, unknown>, root = () => '/project') => {
  if (kept) {
    on('store.get', (_: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
    on('store.set', (_: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
    on('store.delete', (_: unknown, e: any) => (kept.delete(e.key), { value: undefined }) as any)
  } else mock.store(on, {})
  on('session.root', () => ({ value: root() }) as any)
  on('tool.describe', (_: unknown, e: any) => ({
    description: e.description,
    ...(e.isDeferred && { isDeferred: true }),
  }))
  on('tool.list', () => ({
    value: tools.map(name => ({ name, description: 'd', mcp: name.startsWith('mcp__') })),
  }))
  on('prompt.attachment', (_: unknown, e: any) => ({ text: e.text }))
  on('tool.call', { tool: 'ToolSearch' }, () => ({
    result: { matches: ['mcp__fake__one', 'mcp__fake__two'], query: 'q', total_deferred_tools: 2 },
  }))
}

const describe = ($: any, tool: string, more = {}) =>
  $.tool.describe({ tool, description: 'd', provider: { plugin: 'engine', tier: 'core' }, ...more })
const attach = ($: any, type: string, text: string, more = {}) =>
  $.prompt.attachment({ type, text, origin: { kind: 'engine' }, ...more })

test('everything is postponed but the loaded list and the locked tools', { options: SAVED }, async ($, on) => {
  beneath(on)
  for (const tool of ['ReportFindings', 'WebSearch', 'mcp__fake__one', 'SomethingNew'])
    expect((await describe($, tool)).isDeferred).toBe(true)
  for (const tool of ['Bash', 'ToolSearch', 'SubagentHandback', 'mcp__demo__one'])
    expect((await describe($, tool, { isDeferred: tool === 'Bash' })).isDeferred).not.toBe(true)
})

test('a postponed server gives its instructions once its tools load', { options: { hint_length: 0 } }, async ($, on) => {
  beneath(on)
  const intro = '# MCP Server Instructions\n\nHow to use the tools:\n'
  const fake = '## fake\nRule one.\n## Part of fake\nRule two.'
  const search = async (more = {}) =>
    (await ($ as any).tool.call({ tool: 'ToolSearch', query: 'q', ...more })).context
  const type = 'mcp_instructions_delta'

  expect((await attach($, type, `${intro}\n${fake}`)).text).toBe(null)
  expect(await search()).toEqual([fake])
  expect(await search()).toBe(undefined)
  expect(await search({ agentId: 'a' })).toEqual([fake])
  await attach($, type, `${intro}\n${fake}`)
  expect(await search()).toEqual([fake])
})

test('a server that always loads keeps its instructions', { options: SAVED }, async ($, on) => {
  beneath(on)
  const text = 'Intro\n\n## demo\nRule one.'
  expect((await attach($, 'mcp_instructions_delta', text)).text).toBe(text)
})

test('without hints, postponed skills keep only their names', { options: { ...SAVED, hint_length: 0 } }, async ($, on) => {
  beneath(on)
  const { text } = await attach($, 'skill_listing', LIST)
  expect(text).toContain('- kat: Delegate to Kat.')
  expect(text).toContain('\n- claude-api, review, anthropic-skills:docx')
  expect(text).not.toContain('TRIGGER')
  expect(text).not.toContain('Reads the change')
})

test('names typed in any case, with commas or spaces, are loaded', { options: { ...SAVED, preload_tools: 'bash,WebSearch  Read' } }, async ($, on) => {
  beneath(on)
  for (const tool of ['Bash', 'WebSearch', 'Read'])
    expect((await describe($, tool)).isDeferred).toBe(undefined)
  expect((await describe($, 'Edit')).isDeferred).toBe(true)
})

test('each setting lists what is postponed', () => {
  const loaded = loadedOf({ preload_tools: 'WebSearch', preload_servers: 'fake', preload_skills: 'kat' })
  const ids = ['Bash', 'ToolSearch', 'ReportFindings', 'mcp__fake', 'skill:anthropic-skills:docx', 'skill:kat']
  const text = fillLists(MANIFEST, loaded, ids)
  const fields: Record<string, any>[] = Object.values(JSON.parse(text).userConfig)
  expect(fields.map(({ title, description }) => `${title} | ${description}`)).toEqual([
    'Preload Tool | POSTPONED: Bash, ReportFindings',
    'Preload Server | POSTPONED: None',
    'Preload Skill | POSTPONED: anthropic-skills:docx, claude-api',
  ])
  expect(fillLists(text, loaded, ids)).toBe(text)
})

const NAMES = 'Now available, load them before calling them:\nBash\nWebSearch: Search the web.\nEndConversation'

test('the first list names every postponed tool and no loaded one', { options: SAVED }, async ($, on) => {
  beneath(on)
  const type = 'deferred_tools_delta'
  const kept = 'Now available, load them before calling them:\nWebSearch: Search the web.\nEndConversation'

  expect((await attach($, type, NAMES, { agentId: 'a' })).text).toBe(kept)
  expect((await attach($, type, NAMES)).text).toBe(
    `${kept}\nReportFindings\nmcp__fake__one\nmcp__fake__two`,
  )
  expect((await attach($, type, NAMES)).text).toBe(kept)
})

test('a list with only loaded names goes, the rest of the message stays', () => {
  const loaded = loadedOf(SAVED)
  const list = 'Load them before calling them:\nBash\nmcp__demo__one\n'
  expect(fixNames(list, loaded, [])).toBe(null)
  expect(fixNames(`${list}\nStill connecting: fake`, loaded, [])).toBe('Still connecting: fake')
  expect(fixNames('Something else', loaded, ['WebSearch'])).toBe('Something else')
})

test('names this plugin added are not repeated, but come back after compaction', { options: SAVED }, async ($, on) => {
  beneath(on)
  const type = 'deferred_tools_delta'
  const head = 'Load them before calling them:\n'
  await attach($, type, NAMES)
  const repeat = `${head}ReportFindings\nmcp__fake__one\nmcp__new__one`

  expect((await attach($, type, repeat)).text).toBe(`${head}mcp__new__one`)
  expect((await attach($, type, repeat)).text).toBe(repeat)
  await attach($, 'skill_listing', LIST)
  expect((await attach($, type, `${NAMES}\nReportFindings`)).text).toContain('ReportFindings')
})

test('a full list straight after the first one stays whole', { options: SAVED }, async ($, on) => {
  beneath(on)
  const type = 'deferred_tools_delta'
  await attach($, type, NAMES)
  expect((await attach($, type, `${NAMES}\nReportFindings`)).text).toContain('ReportFindings')
})

test('tools of one server share a line when that is shorter', () => {
  const head = 'Load them before calling them:\n'
  const names = ['get', 'list', 'create', 'update', 'remove', 'search'].map(name => `mcp__long_server_name__${name}`)
  const text = fixNames([head + 'WebSearch', ...names, 'mcp__other__one', 'mcp__other__two: Use it late.'].join('\n'), loadedOf({}), [])
  expect(text).toContain('\nWebSearch\nmcp__long_server_name__: get, list, create, update, remove, search\nmcp__other__one\nmcp__other__two: Use it late.')
  expect(text).toContain('always use full names')
})

test('agent types keep only their names until Agent loads', { options: SAVED }, async ($, on) => {
  on('tool.call', { tool: 'ToolSearch' }, async () => ({ result: { matches: ['Agent'] } }) as any)
  beneath(on)
  const type = 'agent_listing_delta'
  const list = 'Available agent types for the Agent tool:\n- Explore: Searches files. (Tools: Read)\n- kit:helper: Helps.'
  const more = 'New agent types:\n- late: Came later.'
  const search = async () => (await ($ as any).tool.call({ tool: 'ToolSearch', query: 'q' })).context
  const { text } = await attach($, type, list)

  expect(text).toContain('Explore, kit:helper')
  expect(text).not.toContain('Searches files')
  expect((await attach($, type, more)).text).toContain('late')
  expect(await search()).toEqual([`${list}\n\n${more}`])
  expect(await search()).toBe(undefined)
  expect((await attach($, type, list)).text).toBe(list)
})

test('a preloaded Agent keeps its list', { options: { preload_tools: 'Agent' } }, async ($, on) => {
  beneath(on)
  const list = 'Available agent types for the Agent tool:\n- Explore: Searches files.'
  expect((await attach($, 'agent_listing_delta', list)).text).toBe(list)
})

const SEARCH = [
  'Fetches full schema definitions for deferred tools so they can be called.',
  '',
  'Deferred tools appear by name in a message from the system. Until fetched, only the name is known — there is no parameter schema, so the tool cannot be invoked. This tool takes a query, matches it against the deferred tool list, and returns the matched tools\' complete JSONSchema definitions inside a <functions> block. Once a tool\'s schema appears in that result, it is callable exactly like any tool defined at the top of the prompt.',
  '',
  'Result format: each matched tool appears as one <function>{"description": "...", "name": "...", "parameters": {...}}</function> line inside the <functions> block — the same encoding as the tool list at the top of this prompt.',
  '',
  'Query forms:',
  '- "select:Read,Edit,Grep" — fetch these exact tools by name',
  '- "notebook jupyter" — keyword search, up to max_results best matches',
  '- "+slack send" — require "slack" in the name, rank by remaining terms',
].join('\n')

test('ToolSearch gets a shorter description that keeps its query syntax', { options: SAVED }, async ($, on) => {
  beneath(on)
  const told = await describe($, 'ToolSearch', { description: SEARCH })

  expect(told.description.length).toBeLessThan(SEARCH.length)
  for (const part of ['select:Read,Edit,Grep', 'notebook jupyter', '+slack send', 'max_results', 'cannot be called'])
    expect(told.description).toContain(part)
  expect(told.isDeferred).not.toBe(true)
})

test('a shorter description leaves a tool postponed', { options: SAVED }, async ($, on) => {
  beneath(on)
  const description = '- Results are returned using cat -n format, with line numbers starting at 1'
  const told = await describe($, 'Read', { description })

  expect(told).toEqual({ description: '- Results are in cat -n format, lines from 1', isDeferred: true })
})

test('a description that differs from the one we know stays as it is', () => {
  for (const other of [`${SEARCH}\n- Never do this.`, `New: ${SEARCH}`, SEARCH.slice(0, -1), ''])
    expect(shorten('ToolSearch', other)).toBe(other)
  expect(shorten('mcp__fake__one', SEARCH)).toBe(SEARCH)
  expect(shorten('constructor', SEARCH)).toBe(SEARCH)
  // Only the sentence we know changes.
  expect(shorten('Bash', 'New rule.\n- Interactive flags (`-i`, e.g. `git rebase -i`, `git add -i`) are not supported in this environment.\nLast.'))
    .toBe('New rule.\n- No interactive flags (`git rebase -i`, `git add -i`).\nLast.')
})

test('companions are added to a select query only, once and if missing', () => {
  const any = () => true
  const page = 'mcp__Claude_Browser__computer,mcp__Claude_Browser__get_page_text'
  expect(addCompanions('select:WebSearch', any)).toBe('select:WebSearch,WebFetch')
  expect(addCompanions('select:WebFetch, WebSearch', any)).toBe('select:WebFetch, WebSearch')
  expect(addCompanions('select:mcp__Claude_Browser__navigate,mcp__Claude_Browser__preview_start', any))
    .toBe(`select:mcp__Claude_Browser__navigate,mcp__Claude_Browser__preview_start,${page}`)
  expect(addCompanions('select:WebSearch', () => false)).toBe('select:WebSearch')
  for (const query of ['WebSearch', '+web search', 'select:Read', 'select:']) expect(addCompanions(query, any)).toBe(query)
})

test('ToolSearch loads companions that exist, and not again', async ($, on) => {
  const queries: string[] = []
  const names = ['WebSearch', 'WebFetch', 'EnterPlanMode']
  on('tool.list', () => ({ value: names.map(name => ({ name, description: 'd', mcp: false })) }) as any)
  on('tool.call', { tool: 'ToolSearch' }, async (_: unknown, e: any) => {
    queries.push(e.query)
    return { result: { matches: e.query.replace('select:', '').split(',') } } as any
  })
  mock.store(on, {})
  for (const query of ['select:EnterPlanMode', 'select:WebSearch', 'select:WebSearch'])
    await ($ as any).tool.call({ tool: 'ToolSearch', query })

  expect(queries).toEqual(['select:EnterPlanMode', 'select:WebSearch,WebFetch', 'select:WebSearch'])
})

const NONE = loadedOf({})

test('no skill or text of the skill list is lost', () => {
  const list = 'Intro\n\n- a: Does a.\n- bare\n- c: Does c.\n\nAbout the whole list.'
  expect(trimSkills(list, NONE)).toEqual({
    text: 'Intro\n\n- a, bare, c\n\nAbout the whole list.',
    skills: ['a', 'bare', 'c'],
  })
})

test('a line in a skill description is not a skill', () => {
  const list = '- a: Does a. Modes:\n- fast: quick\n- c: Does c.\n- hidden: Not a command.'
  const known = new Map([['a', 'Does a. Modes: - fast: quick'], ['c', 'Does c.']])
  expect(trimSkills('- C (c): Does c.', NONE, known)).toEqual({ text: '- C', skills: ['C'] })
  expect(trimSkills(list, NONE, known)).toEqual({ text: '- hidden: Not a command.\n- a, c', skills: ['a', 'c'] })
  expect(trimSkills(list, loadedOf({ preload_skills: 'a' }), known).text)
    .toBe('- a: Does a. Modes:\n- fast: quick\n- hidden: Not a command.\n- c')
})

test('a hint is the first sentence, or whole words', () => {
  expect(hintOf('Makes charts. Use it for data.', 20)).toBe('Makes charts.')
  expect(hintOf('Makes charts from any data', 18)).toBe('Makes charts from…')
  expect(hintOf('Short', 20)).toBe('Short')
  expect(hintOf('Short', 0)).toBe('')
  expect(trimSkills('- a: Makes charts. Use it for data.\n- b', NONE, new Map(), 20).text)
    .toBe('- a: Makes charts.\n- b')
})

test('a server without tools keeps its instructions, wherever it is listed', () => {
  const list = 'Intro\n\n## one\nUse one. Then two.\n## Part\nMore.\n## bare server\nRule.'
  const cut = { mcp__one: '## one\nUse one. Then two.\n## Part\nMore.' }
  const connected = new Set(['mcp__one', 'mcp__bare_server'])
  expect(trimInstructions(list, NONE, ['mcp__one'], connected))
    .toEqual({ text: 'Intro\n\n## bare server\nRule.', cut })
  expect(trimInstructions(list, NONE, ['mcp__one'], connected, 10))
    .toEqual({ text: 'Intro\n\n## one\nUse one.\n## bare server\nRule.', cut })
})

test('notices that something is gone stay', () => {
  const gone = '\n\nThese agent types are no longer available:\n- late'
  expect(trimAgents(`New agent types:\n- x: Does x.${gone}`)).toBe(`Agent types: x${gone}`)
  const left = 'These MCP servers have disconnected:\nold'
  expect(trimInstructions(`Intro\n\n## one\nRule.\n\n${left}`, NONE, ['mcp__one']).text).toBe(left)
})

test('one MCP tool can be preloaded, and brings its instructions', { options: { preload_tools: 'mcp__fake__one' } }, async ($, on) => {
  beneath(on)
  const text = 'Intro\n\n## fake\nRule one.'
  expect((await describe($, 'mcp__fake__one')).isDeferred).not.toBe(true)
  expect((await describe($, 'mcp__fake__two')).isDeferred).toBe(true)
  expect((await attach($, 'mcp_instructions_delta', text)).text).toBe(text)
})

test('after a turn the lists are made anew, with the names not found', () => {
  const options = { preload_tools: 'Bash, Raed', preload_skills: 'kat' }
  const names = ['Bash', 'Edit', 'skill:kat']
  const text = fillLists(MANIFEST, loadedOf(options), names, { options, names, note: 'NOTE' })
  const { preload_tools, preload_servers, preload_skills } = JSON.parse(text).userConfig
  expect(preload_tools.description).toBe('POSTPONED: Edit | NOT FOUND in the last session: Raed | NOTE')
  expect(preload_servers.description).toBe('POSTPONED: None')
  expect(preload_skills.description).toBe('POSTPONED: None')
  // At the next start the notes go and the names stay.
  expect(JSON.parse(fillLists(text, loadedOf(options), [])).userConfig.preload_tools.description).toBe('POSTPONED: Edit')
})

test('after /clear the agent list is short again', { options: SAVED }, async ($, on) => {
  on('tool.call', { tool: 'ToolSearch' }, async () => ({ result: { matches: ['Agent'] } }) as any)
  on('session.end', () => ({ sessionId: 's' }) as any)
  beneath(on)
  const list = 'Available agent types for the Agent tool:\n- Explore: Searches files.'
  const type = 'agent_listing_delta'
  await attach($, type, list)
  await ($ as any).tool.call({ tool: 'ToolSearch', query: 'q' })
  expect((await attach($, type, list)).text).toBe(list)
  await ($ as any).session.end({ reason: 'clear', sessionId: 's' })
  expect((await attach($, type, list)).text).toBe('Agent types: Explore')
})

test('a session without a skill list leaves the skills in Settings', () => {
  const options = { preload_skills: 'kat' }
  const text = fillLists(MANIFEST, loadedOf(options), ['Edit'], { options, names: ['Edit'], note: '' })
  const { preload_tools, preload_skills } = JSON.parse(text).userConfig
  expect(preload_tools.description).toBe('POSTPONED: Edit')
  expect(preload_skills.description).toBe('POSTPONED: claude-api')
})

test('only the 10 latest projects are kept, and no skill names', { options: SAVED }, async ($, on) => {
  const kept = new Map<string, unknown>([['skills', ['old']]])
  let root = ''
  beneath(on, kept, () => root)
  on('session.start', () => ({ cwd: '/p' }) as any)
  await ($ as any).session.start({ source: 'startup', sessionId: 's', cwd: '/p' })
  await attach($, 'skill_listing', LIST)
  for (let i = 1; i <= 12; i++) {
    root = `/p${i}`
    await attach($, 'agent_listing_delta', 'Available agent types for the Agent tool:\n- Explore: Searches files.')
  }
  const projects = Array.from({ length: 10 }, (_, i) => `/p${i + 3}`)
  expect([...kept.keys()].sort()).toEqual(['projects', ...projects.map(one => `project:${one}`)].sort())
  expect(kept.get('projects')).toEqual(projects)
})
