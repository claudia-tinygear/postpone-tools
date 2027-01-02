# Postpone Tools: save tokens in Claude Code
**Reduce Claude Code token usage and free up your context window.** This plugin loads tools, MCP servers and skills only when a task needs them. You choose what always loads.

Every tool, MCP server and skill you add puts text into Claude's context, needed or not. That context bloat costs tokens and leaves less room for your code and conversation. Postpone Tools adds lazy loading: Claude sees the names and gets the rest on demand.

## How it reduces context usage
| | Without the plugin | With the plugin |
|-|-|-|
| Built-in tools | Many load in full at the start | Claude sees the name and loads the rest with ToolSearch |
| MCP tools | Most wait for ToolSearch, some always load | All wait, unless you choose otherwise |
| MCP server instructions | Load at the start | Load with the server's first tool |
| List of postponed names | Every name in full | Grouped by server, without repeats |
| Agent types | Name and description listed | Only the name listed; descriptions load with the Agent tool |
| Skills | Name and description listed | Only the name listed; all still run when typed |
| Tool descriptions | In full | Shorter, for the largest tools of Claude Code and most of its desktop app |
| Tools used together | One search each | Some load together: the browser's page tools, WebSearch with WebFetch, plan mode's enter and exit |

The shorter descriptions are written by hand to keep every rule and limit. Each replaces only the exact text it was written for (Claude Code 2.1.358 and its desktop app): after an update, a changed description stays as it is. Descriptions of your own MCP tools and of parameters never change.

New tools, servers and skills start postponed too.

## Install the Claude Code plugin
In Claude Code:
```
/plugin install postpone-tools --marketplace claudia-tinygear/postpone-tools
```

## Settings: choose what always loads
In the Claude app: Plugins, Postpone Tools & Skills, Settings. In the terminal: `/plugin configure postpone-tools@tinygear`.

| Setting | Always loads | Default |
|-|-|-|
| Preload Tool | Built-in tools | AskUserQuestion, Bash, Edit, Read, Skill, Write |
| Preload Server | MCP servers | None |
| Preload Skill | Skills | None |

- Type names separated by commas, in any case. Below each setting, `POSTPONED:` lists the rest.
- Changes apply to new sessions. Reopen the page to see the new lists.
- The lists fill in when a session starts, and start again after an update.
- A misspelt name does nothing: the right one stays under `POSTPONED:`.
- Keep Bash and Read loaded: Claude needs them in nearly every session.
- Agent is postponed since it is the largest of the common tools. If you use subagents in most sessions, add it to Preload Tool.
- ToolSearch and the tools that end a run always load.

## FAQ
### How many tokens does it save?
That depends on your tools, MCP servers and skills: the more you have, the more there is to postpone. An example for version 1.2.0 in Claude Code 2.1.358 with Claude Opus 5.6, the default settings and only a few small MCP servers and skills added:

| Tokens in the first request | Without (measured) | With 1.2.0 (estimated) | Saved |
|-|-|-|-|
| Interactive session, with MCP servers | 32,966 | about 11,500 | **about 21,500 (65%)** |
| Print mode (`claude -p`), with MCP servers | 22,152 | about 8,400 | **about 13,800 (62%)** |
| Print mode, no MCP servers | 20,035 | about 7,300 | **about 12,700 (64%)** |

- Without: each figure comes from two or three new sessions with the same prompt, tools, MCP servers and skills, and they gave the same total. We left out one more session (20,381), because one of its MCP servers hadn't connected.
- With: estimated from earlier measurements and the text length of captured requests. 1.2.0 sends about 1,500 fewer characters in the first request than 1.1.0, roughly 400 tokens.
- Many MCP tools save a little more, because their names are grouped by server.
- The measured totals include tokens written to and read from the cache.
- The saving shrinks as Claude loads what a task needs. The Agent tool and the descriptions of agent types are the largest part to come back.
- Your bill or usage limit drops by a smaller share: later requests mostly reread the context from the cache, which costs less.

To measure your own, run `/context` in a new session with and without the plugin.

### Doesn't Claude Code already defer MCP tools?
Yes, most of them, with tool search. This plugin also postpones built-in tools, MCP server instructions and skill descriptions, and lets you choose the exceptions.

### Can Claude still use a postponed tool or skill?
Yes. Claude finds a tool by name with ToolSearch, which takes one extra step the first time. Claude picks a postponed skill by its name alone, so preload the skills it should recognise by their description.

## What it reads and writes
- Reads: the names of your tools, the skill list, the list of agent types and the MCP server instructions given to Claude, and its own settings.
- Changes: what Claude sees of them, as described above. For each tool, its `tool.describe` hook switches whether the tool is postponed (`isDeferred`) and puts in the shorter description from `hooks/short.ts`, if there is one. When Claude loads a tool by name, a hook adds the tools used with it to that ToolSearch query. Other hooks shorten the lists of postponed tools and skills and the MCP server instructions, and add those instructions back once ToolSearch loads the server's first tool.
- Writes: one settings file, on purpose: `.claude-plugin/plugin.json` in its own installed copy. The Settings page shows its text from there. The plugin only updates the `POSTPONED:` lists in the setting descriptions. It never writes to a source folder or your project. It also keeps a small store of skill names, server instructions and the latest list of agent types, on your computer.
- It doesn't read your other settings, environment variables or project files, and sends nothing over the network.

## Development
Try a change with `claude --plugin-dir .`, and run the tests with `claude plugin test`. The `POSTPONED:` lists only fill in an installed copy. Raise `version` in `.claude-plugin/plugin.json` with every release.

## License
See [LICENSE](LICENSE).
