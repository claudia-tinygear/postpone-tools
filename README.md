# Tiny Gear Lazyloader: save tokens in Claude Code
> ### ⚡ 45% fewer tokens in your first request
> **More than twice the saving of the next best of the 3 similar projects we tested: 45% against 20%, 11% and 11%.** That comes on top of what Claude Code already saves by itself. [See the comparison →](#how-does-it-compare-with-similar-projects)

**Reduce Claude Code token usage and free up your context window.** Every tool, MCP server and skill you add puts text into Claude's context, needed or not. Tiny Gear Lazyloader adds lazy loading: at the start, Claude gets only the names of built-in tools, MCP tools and agent types, and a short hint for each skill and MCP server. A tool's description and parameters load when Claude looks it up with ToolSearch, and a skill's content when it runs. The plugin also shortens the longest tool descriptions. It removes no tool or skill, and you choose what always loads.

## How it reduces context usage
| | Without the plugin | With the plugin |
|-|-|-|
| Built-in tools | Many load in full at the start | Claude sees the name and loads the rest with ToolSearch |
| MCP tools | Most wait for ToolSearch, some always load | All wait, unless you choose otherwise |
| MCP server instructions | Load at the start | A short hint; the rest loads with the server's first tool |
| List of postponed names | Every name in full | Grouped by server, without repeats |
| Agent types | Name and description listed | Only the name listed; descriptions load with the Agent tool |
| Skills | Name and description listed | Name and a short hint listed; all still run when typed |
| Tool descriptions | In full | Shorter, for the largest tools of Claude Code and most of its desktop app |
| Tools used together | One search each | Some bring others along: opening a browser page brings the tools to read and use it, WebSearch brings WebFetch, entering plan mode brings leaving it |

The shorter descriptions are written by hand to keep every rule and limit. Each replaces only the exact text it was written for (Claude Code 2.1.358 and its desktop app): after an update, a changed description stays as it is. Descriptions of your own MCP tools and of parameters never change.

New tools, servers and skills start postponed too.

## Install the Claude Code plugin
In Claude Code:
```
/plugin install tinygear-lazyloader --marketplace claudia-tinygear/tinygear-lazyloader
```

## Settings: choose what always loads
In the Claude app: Plugins, Tiny Gear Lazyloader, Settings. In the terminal: `/plugin configure tinygear-lazyloader@tinygear`.

| Setting | Always loads | Default |
|-|-|-|
| Preload Tool | Built-in tools, or one MCP tool by its full name (`mcp__server__tool`) | AskUserQuestion, Bash, Edit, Read, Skill, Write |
| Preload Server | MCP servers | None |
| Preload Skill | Skills | None |

**Hint Length** (default 60): how many characters Claude sees of the description of each postponed skill and server. 0 leaves only skill names, which saves the most; a longer hint helps Claude pick the right one.

- Type names separated by commas, in any case. Below each setting, `POSTPONED:` lists the rest.
- Changes apply to new sessions. Reopen the page to see the new lists.
- The lists show your latest session. They fill in when it starts and are made anew after each turn.
- `NOT FOUND in the last session:` shows names you typed that the session didn't have: misspelt, or from a server or project not in use.
- `SHORTER DESCRIPTIONS in use: 38 of 41` shows for how many tools our shorter text still fits. A drop after an update of Claude Code means those tools use their full description until this plugin is updated.
- Skills that can't be run with `/` keep their full description.
- Keep Bash and Read loaded: Claude needs them in nearly every session.
- Agent is postponed since it is the largest of the common tools. If you use subagents in most sessions, add it to Preload Tool.
- ToolSearch and the tools that end a run always load.

## FAQ
### How many tokens does it save?
That depends on your tools, MCP servers and skills: the more you have, the more there is to postpone. An example for version 1.3.0 in Claude Code 2.1.358, with the default settings:

| Tokens in the first request | Without | With 1.3.0 | Saved |
|-|-|-|-|
| Print mode (`claude -p`) | 23,386 | 13,366 | **10,020 (42%)** |

- Measured as described below, three runs with the same result. Both totals include our own instruction files, which the plugin doesn't change.
- Interactive sessions load more tools than print mode. We haven't measured those with this version.
- Many MCP tools save a little more, because their names are grouped by server.
- The measured totals include tokens written to and read from the cache.
- The saving shrinks as Claude loads what a task needs. The Agent tool and the descriptions of agent types are the largest part to come back.
- Your bill or usage limit drops by a smaller share: later requests mostly reread the context from the cache, which costs less.

To measure your own, run both commands in the same folder, in a terminal where you are logged in to Claude Code.

Without the plugin:
```
claude -p 'Reply with: ok' --output-format json --no-session-persistence --settings '{"enabledPlugins":{"tinygear-lazyloader@tinygear":false}}' | grep -oE '"(cache_(creation|read)_)?input_tokens": ?[0-9]+' | head -n 3
```
With the plugin:
```
claude -p 'Reply with: ok' --output-format json --no-session-persistence --settings '{"enabledPlugins":{"tinygear-lazyloader@tinygear":true}}' | grep -oE '"(cache_(creation|read)_)?input_tokens": ?[0-9]+' | head -n 3
```
Each starts a new session with one short prompt and shows three numbers. Add them up: that is the first request. The difference between the two totals is what the plugin saves. Your settings don't change. Don't compare with `/context`: it counts skills and server instructions as if they were not shortened.

### How does it compare with similar projects?
We measured the first request of a new session with each of them, on 2 January 2027:

| Setup | Tokens in the first request | Saved compared with Claude Code alone |
|-|-|-|
| **Tiny Gear Lazyloader 1.3.1** | **12,892** | **45%** |
| [cc-delay-no-more](https://github.com/ruihe774/cc-delay-no-more) (`135b288`) | 18,696 | 20% |
| [mcp-tool-search](https://github.com/KGT24k/mcp-tool-search) 1.4.0 (`cda34dc`) | 20,726 | 11% |
| [lazy-mcp](https://github.com/voicetreelab/lazy-mcp) (`44abd4d`) | 20,755 | 11% |
| Claude Code alone, with its own tool search | 23,269 | |
| Claude Code with tool search off, everything loaded | 56,830 | |

- Same for all: Claude Code 2.1.358 in print mode, Claude Opus 5.6, one short prompt, and four MCP servers with 69 tools: filesystem, memory, everything and github. Our own instruction files and other plugins were active in every run.
- Two runs each, with the same result both times. Only lazy-mcp varied, by 54 tokens; the table shows its average.
- Tiny Gear Lazyloader ran with its default settings. cc-delay-no-more postpones nothing until you set it up, so we had it postpone everything except the tools that ours loads by default.
- mcp-tool-search and lazy-mcp are MCP proxies: they only change how MCP tools load, which Claude Code already postpones by itself. They also work with other apps, which this plugin doesn't.
- This is our own test, and only of the first request. We didn't compare whole tasks, where the difference gets smaller as tools load, or how well Claude picks the right tool.

### Doesn't Claude Code already defer MCP tools?
Yes, most of them, with tool search. This plugin also postpones built-in tools, MCP server instructions and skill descriptions, and lets you choose the exceptions.

### Can Claude still use a postponed tool or skill?
Yes. Claude finds a tool by name with ToolSearch, which takes one extra step the first time. Claude picks a postponed skill by its name and hint, so preload the skills it should recognise by their full description.

## What it reads and writes
- Reads: the names of your tools, commands and MCP servers, the folder of your project, the skill list, the list of agent types and the MCP server instructions given to Claude, and its own settings.
- Changes: only what Claude sees of them. The `tool.describe` hook sets `isDeferred` and the shorter description from `hooks/short.ts`. Other hooks shorten the lists, hold back server instructions and agent descriptions until ToolSearch loads their tool, and add the tools used together to its query.
- Writes: one settings file, on purpose: `.claude-plugin/plugin.json` in its own installed copy. The Settings page shows its text from there. The plugin only updates the `POSTPONED:` lists in the setting descriptions. It never writes to a source folder or your project. It also keeps a small store on your computer, for resumed sessions: the server instructions and agent types of your 10 latest projects.
- It doesn't read your other settings, environment variables or project files, and sends nothing over the network.

## Development
Try a change with `claude --plugin-dir .`, and run the tests with `claude plugin test`. The `POSTPONED:` lists only fill in an installed copy. Raise `version` in `.claude-plugin/plugin.json` with every release.

## License
See [LICENSE](LICENSE).
