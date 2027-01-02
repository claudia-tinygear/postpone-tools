# Tiny Gear Lazyloader: save tokens in Claude Code

**A Claude Code plugin that lazy-loads tools, MCP servers and skills, so they stop filling your context window before you start.**

> <div align="center">
>
> ## ⚡ 45% fewer tokens in your first request ⚡
> From 23,269 tokens to 12,892, on top of Claude Code's own tool search.
>
> **Saves over 125% more than the nearest competitor we tested**
>
> </div>

[Install](#install-the-claude-code-plugin) · [Compare](#how-does-it-compare-with-similar-projects) · [How lazy loading works](#how-it-reduces-claude-code-token-usage) · [Settings](#settings-choose-what-always-loads) · [FAQ](#faq) · [Privacy](#privacy-what-the-plugin-reads-and-writes)

## Install the Claude Code plugin
Paste this in Claude Code, then start a new session:

```
/plugin install tinygear-lazyloader --marketplace claudia-tinygear/tinygear-lazyloader
```

That's all: it works with the default settings and [sends nothing over the network](#privacy-what-the-plugin-reads-and-writes).

Free for personal use. For use at work, [contact us](https://github.com/claudia-tinygear/tinygear-lazyloader/issues).

## What you get
- **More room in the context window.** [Lazy loading reduces token usage](#how-it-reduces-claude-code-token-usage): Claude starts with the names of tools and a short hint for each skill and MCP server. The rest loads when it is needed.
- **Nothing removed.** Claude can still use every tool and skill, and you can still type every skill.
- **Your choice.** [Choose which tools, MCP servers and skills always load](#settings-choose-what-always-loads).
- **More than MCP.** [Claude Code already defers most MCP tools](#doesnt-claude-code-already-defer-mcp-tools). This plugin also postpones built-in tools, skill descriptions, agent descriptions and MCP server instructions.

## How does it compare with similar projects?
We measured the first request of a new session with each of them, on 2 January 2027:

| Setup | Tokens in the first request | Saved compared with Claude Code alone |
|-|-|-|
| **Tiny Gear Lazyloader 1.3.1** | **12,892** | **45%** |
| [cc-delay-no-more](https://github.com/ruihe774/cc-delay-no-more) (`135b288`) | 18,696 | 20% |
| [mcp-tool-search](https://github.com/KGT24k/mcp-tool-search) 1.4.0 (`cda34dc`) | 20,726 | 11% |
| [lazy-mcp](https://github.com/voicetreelab/lazy-mcp) (`44abd4d`) | 20,755 | 11% |
| Claude Code alone, with its own tool search | 23,269 | |
| Claude Code with tool search off, everything loaded | 56,830 | |

<details>
<summary><b>How we tested</b></summary>

- Same for all: Claude Code 2.1.358 in print mode, Claude Opus 5.6, one short prompt, and four MCP servers with 69 tools: filesystem, memory, everything and github. Our own instruction files and other plugins were active in every run.
- Two runs each, with the same result both times. Only lazy-mcp varied, by 54 tokens; the table shows its average.
- Tiny Gear Lazyloader ran with its default settings. cc-delay-no-more postpones nothing until you set it up, so we had it postpone everything except the tools that ours loads by default.
- mcp-tool-search and lazy-mcp are MCP proxies: they only change how MCP tools load, which Claude Code already postpones by itself. They also work with other apps, which this plugin doesn't.
- This is our own test, and only of the first request. We didn't compare whole tasks, where the difference gets smaller as tools load, or how well Claude picks the right tool.

</details>

## How it reduces Claude Code token usage
Every tool, MCP server and skill you add puts text into Claude's context, needed or not. With lazy loading, a tool's description and parameters load when Claude looks it up with ToolSearch, and a skill's content when it runs. The plugin also shortens the longest tool descriptions.

<details>
<summary><b>What changes, part by part</b></summary>

| | Without the plugin | With the plugin |
|-|-|-|
| Built-in tools | Many load in full at the start | Claude sees the name and loads the rest with ToolSearch |
| MCP tools | Most wait for ToolSearch, some always load | All wait, unless you choose otherwise |
| MCP server instructions | Load at the start | A short hint; the rest loads with the server's first tool |
| List of postponed names | Every name in full | Grouped by server, without repeats |
| Agent types | Name and description listed | Only the name listed; descriptions load with the Agent tool |
| Skills | Name and description listed | Name and a short hint listed; all still run when typed |
| Tool descriptions | In full | Shorter, for the largest tools of Claude Code and most of its desktop app |
| Names of postponed tools | Names alone | A few words on when to use them, where the name doesn't say it |
| System prompt | Has advice about Bash and Skill, and notes on where Claude Code runs and on fast mode | The advice comes with the tool; the two notes are left out |
| Tools used together | One search each | Some bring others along: opening a browser page brings the tools to read and use it, WebSearch brings WebFetch, entering plan mode brings leaving it |

The shorter descriptions are written by hand to keep every rule and limit. Each replaces only the exact text it was written for (Claude Code 2.1.358 and its desktop app): after an update, a changed description stays as it is. Descriptions of your own MCP tools and of parameters never change.

New tools, servers and skills start postponed too.

</details>

## Settings: choose what always loads
In the Claude app: Plugins, Tiny Gear Lazyloader, Settings. In the terminal: `/plugin configure tinygear-lazyloader@tinygear`.

| Setting | Always loads | Default |
|-|-|-|
| Preload Tool | Built-in tools, or one MCP tool by its full name (`mcp__server__tool`) | AskUserQuestion, Bash, Edit, Read, Skill, Write |
| Preload Server | MCP servers | None |
| Preload Skill | Skills | None |

**Hint Length** (default 60): how many characters Claude sees of the description of each postponed skill and server. Hints we wrote by hand for tools are shown whole. 0 turns off all hints and leaves only skill names, which saves the most; a longer hint helps Claude pick the right one.

<details>
<summary><b>More about the settings</b></summary>

- Type names separated by commas, in any case. Below each setting, `POSTPONED:` lists the rest.
- Changes apply to new sessions. Reopen the page to see the new lists.
- The lists show your latest session. They fill in when it starts and are made anew after each turn.
- `NOT FOUND in the last session:` shows names you typed that the session didn't have: misspelt, or from a server or project not in use.
- `SHORTER DESCRIPTIONS in use: 38 of 41` shows for how many tools our shorter text still fits. A drop after an update of Claude Code means those tools use their full description until this plugin is updated.
- Skills that can't be run with `/` keep their full description.
- Keep Bash and Read loaded: Claude needs them in nearly every session.
- Agent is postponed since it is the largest of the common tools. If you use subagents in most sessions, add it to Preload Tool.
- ToolSearch and the tools that end a run always load.

</details>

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

<details>
<summary><b>Measure it yourself</b></summary>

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

</details>

### Doesn't Claude Code already defer MCP tools?
Yes, most of them, with tool search. This plugin also postpones built-in tools, MCP server instructions and skill descriptions, and lets you choose the exceptions.

### Can Claude still use a postponed tool or skill?
Yes. Claude finds a tool by name with ToolSearch, which takes one extra step the first time. Claude picks a postponed skill by its name and hint, so [preload the skills](#settings-choose-what-always-loads) it should recognise by their full description.

### How do I turn it off or remove it?
Turn it off with `/plugin disable tinygear-lazyloader@tinygear`, or remove it with `/plugin uninstall tinygear-lazyloader@tinygear`. New sessions then load everything as before.

### Something doesn't work. Where can I report it?
[Open an issue](https://github.com/claudia-tinygear/tinygear-lazyloader/issues) with your Claude Code version and what you expected.

## Privacy: what the plugin reads and writes
It sends nothing over the network and never writes to your project.

<details>
<summary><b>Full list</b></summary>

- Reads: the names of your tools, commands and MCP servers, the folder of your project, the skill list, the list of agent types and the MCP server instructions given to Claude, and its own settings.
- Changes what Claude sees:
  - `tool.describe`, for all tools: sets `isDeferred` and, for the tools in `hooks/tools.ts`, the shorter description.
  - `prompt.compose`: takes two sentences about tools and two product notes out of Claude Code's system prompt, by their exact text. All other text stays, and so does the text the desktop app adds, which plugins can't change.
  - `prompt.attachment`, for four lists only (postponed tools, skills, agent types, MCP server instructions): shortens the list, or holds its text back until ToolSearch loads the tool it belongs to.
- Changes tool input: only of ToolSearch. The `tool.call` hook adds the names of tools used together to its `query`, and the text held back to its result. The input of every other tool stays as it is.
- No hook watches or changes connections, network requests or processes. The plugin only reads Claude Code's own list of MCP servers.
- Writes one settings file, on purpose: `.claude-plugin/plugin.json` in its own installed copy, when a session starts and after each turn, if the lists changed. It only updates the lists and notes in the setting descriptions, which the Settings page shows. It never writes to a source folder or your project.
- Writes a small store on your computer, for resumed sessions: the folder, server instructions and agent types of your 10 latest projects.
- It doesn't read your other settings, environment variables or project files, and sends nothing over the network.

</details>

## Development
Try a change with `claude --plugin-dir .`. The `POSTPONED:` lists only fill in an installed copy. Raise `version` in `.claude-plugin/plugin.json` with every release.

## License
Free for personal use. For use at work, [contact us](https://github.com/claudia-tinygear/tinygear-lazyloader/issues). See [LICENSE](LICENSE) for the terms.
