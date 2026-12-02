# TheCompany

TheCompany is a Linux-first, local-first fork of [Open Space](https://github.com/Fantomiald/open-space) for coordinating coding agents in a pixel-art company. Create offices, equip crew members with different skills, and follow work as it moves from one office to the next.

**Project status** · Kickoff. The current checkout runs the inherited Open Space app with Claude Code. The Tauri and Rust migration, multi-office Kanban, and additional agent integrations are planned.

[Project proposal](docs/TheCompany-Project-Proposal.md) · [Run the current fork](#run-the-current-fork)

![Inherited Open Space office showing coding agents at their desks](docs/images/office.gif)

## What we're building

- **Set up the company and hire a crew.** Create the boss profile, connect the agent runtimes and model servers you plan to use, then add offices and hire from role CVs or create your own agents.
- **Project kickoff.** Select the crew for a greenfield discussion or a brownfield codebase review, then approve the brief and initial plan.
- **Parallel projects.** Each project has its own cards and handoffs. Follow a project on its own or view all projects on the company board. Projects share worker and inference capacity.
- **A company-wide Kanban board.** Every office has a column. A request moves through the offices it needs and can skip intervening columns.
- **Skill-based job pickup.** Free workers can claim queued jobs in their own office when they have the required skills. The boss can assign jobs across the company, and office leaders can assign jobs within their own office.
- **Capacity based on headcount.** Each office can have as many active jobs as it has workers. Additional jobs wait in its column.
- **Multiple coding agents and model servers.** The proposal covers Claude Code, Codex with ChatGPT sign-in, interactive Antigravity with Google sign-in, and OpenCode with llama.cpp, FreeToken, or remote inference endpoints.
- **Configurable inference capacity.** Multiple sessions can share one loaded model. Each host can limit how many models are loaded and how many requests run concurrently.
- **Planning and memory.** Use [GSD Core](https://github.com/open-gsd/gsd-core) for planning and verification, and [Sage](https://github.com/l33tdawg/sage) for scoped agent memory. The Archive lets you inspect memories and restart checkpoints by project and agent.
- **Working hours.** Set an office schedule or end the shift early. Agents save a checkpoint before leaving and can pick up from it on their next shift.
- **A Tauri desktop app with a Rust backend.** Reuse the React and TypeScript frontend, including the office graphics, break room, and automation room.

An early milestone is to run two projects in parallel, demonstrate a cross-office handoff that skips an unrelated office, and serve several sessions on one loaded local model.

## Run the current fork

Install Git, Node.js 22.18 or newer, and Claude Code. Sign in to Claude Code before starting an agent session.

```bash
git clone https://github.com/ilpanich/TheCompany.git
cd TheCompany
npm ci --ignore-scripts
npm start
```

Use the **Allow a browser** link printed in the terminal on the first launch. After pairing, the app is available at [127.0.0.1:4848](http://127.0.0.1:4848).

See the inherited [Open Space user guide](docs/guide/README.md), [architecture notes](docs/ARCHITECTURE.md), and [changelog](CHANGELOG.md) for the current app.

## License and credits

The fork retains the upstream [MIT license](LICENSE) and its copyright notices. The pixel-art office and current app come from [Open Space](https://github.com/Fantomiald/open-space), which began as a fork of [bureau-des-agents](https://github.com/devlikemasta/bureau-des-agents). See the [upstream credits](https://github.com/Fantomiald/open-space#credits) for fonts, icons, and artwork. [Paperclip](https://github.com/paperclipai/paperclip) is a design reference for agent roles, team templates, and run history. The [proposal](docs/TheCompany-Project-Proposal.md#licensing-and-release-decisions) records the reuse and licensing decisions.
