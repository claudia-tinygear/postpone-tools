# Postpone Tools: lazy loading for Claude Code tools, MCP servers and skills
Every tool, MCP server and skill you add puts text into Claude's context, needed or not. This plugin postpones them until a task needs them. You choose what always loads.

## What changes
| | Without the plugin | With the plugin |
|-|-|-|
| Tools and MCP tools | Many load in full at the start | Claude sees the name and loads the rest with ToolSearch |
| MCP server instructions | Load at the start | Load with the server's first tool |
| Skills | Name and description listed | Only the name listed; all still run when typed |

New tools, servers and skills start postponed too.

## Install
In Claude Code:
```
/plugin install postpone-tools --marketplace claudia-tinygear/postpone-tools
```

## Settings
In the Claude app: Plugins, Postpone Tools & Skills, Settings. In the terminal: `/plugin configure postpone-tools@tinygearco`.

| Setting | Always loads | Default |
|-|-|-|
| Preload Tool | Built-in tools | Agent, AskUserQuestion, Bash, Edit, Read, Skill, Write |
| Preload Server | MCP servers | None |
| Preload Skill | Skills | None |

- Type names separated by commas, in any case. Below each setting, `POSTPONED:` lists the rest.
- Changes apply to new sessions. Reopen the page to see the new lists.
- The lists fill in when a session starts, and start again after an update.
- A misspelt name does nothing: the right one stays under `POSTPONED:`.
- Keep Bash and Read loaded: Claude needs them in nearly every session.
- ToolSearch and the tools that end a run always load.

## What it reads and writes
- Reads: the names of your tools, the skill list and the MCP server instructions given to Claude, and its own settings.
- Changes: what Claude sees of them, as described above.
- Writes: the `POSTPONED:` lists, in the `plugin.json` of its own installed copy, and a small store of skill names and server instructions.
- It doesn't read your other settings, environment variables or project files, and sends nothing over the network.

## Development
Try a change with `claude --plugin-dir .`, and run the tests with `claude plugin test`. The `POSTPONED:` lists only fill in an installed copy. Raise `version` in `.claude-plugin/plugin.json` with every release.

## License
See [LICENSE](LICENSE).
