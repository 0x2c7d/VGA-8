# The Modern UNIX Workstation
### Design philosophy, architecture and interaction model

*A modern personal computing environment built around responsiveness, resource efficiency, consistency and user control.*

---

## 1. The vision

This environment is an experiment in an alternative evolution of the UNIX workstation.

Imagine a world where desktop computing continued prioritizing the qualities that made traditional UNIX workstations compelling: composability, predictable behavior, keyboard-driven operation, transparency and user control.

But with the benefit of modern hardware and software, and with an additional obsession:

**Computers should feel instantaneous without wasting resources to achieve it.**

The objective isn't to recreate an old desktop, nor to imitate a terminal-only computing environment. It's to build a modern workstation that combines the flexibility of contemporary Linux with the discipline of earlier computing philosophies.

Three principles guide the entire system:

1. **Responsiveness:** Minimize unnecessary latency between user intention and system response.
2. **Efficiency:** Minimize resource consumption, background processes and unnecessary abstractions.
3. **Consistency:** Establish a common interaction language across applications and the desktop itself.

Everything else follows from these principles.

## 2. The platform

The environment runs on a ThinkPad A485, using CachyOS, an Arch-based Linux distribution.

The distribution provides a modern software foundation, access to the broad Linux and x86-64 ecosystem, and precompiled packages optimized for performance.

### Hardware

- ThinkPad A485
- AMD Ryzen 5 PRO 2500U
- Radeon Vega integrated graphics
- 10 GiB RAM
- 10 GiB swap
- 237 GB NVMe SSD
- Btrfs filesystem

The hardware is deliberately modest by modern standards. The environment is designed to remain responsive without relying on abundant memory or processing power.

### Operating system

CachyOS was chosen for its performance-oriented kernel, optimized package ecosystem, Arch compatibility and modern rolling-release software.

The system uses a relatively small explicitly installed package set, with the desktop assembled from individually selected components rather than a traditional desktop environment.

Idle memory consumption is approximately 700 MB in the observed configuration, demonstrating how little overhead is necessary for a functional modern graphical workstation.

## 3. The desktop architecture

The environment is composed of small, specialized applications, each responsible for a specific part of the computing experience.

| Component | Responsibility |
|---|---|
| CachyOS | Operating system and package ecosystem |
| niri | Window management and desktop navigation |
| fish | Shell and session initialization |
| foot | Terminal and palette reference |
| fuzzel | Application launcher |
| micro | Text editing and programming |
| yazi | Primary filesystem navigation |
| GUI file manager | Conventional graphical file operations |
| zathura | PDF viewing |
| btop | System monitoring |
| PipeWire | Audio infrastructure |
| Brave | Web browsing |

The guiding principle is specialization without fragmentation.

Applications don't need to reproduce the functionality of the entire desktop. They should perform their individual jobs well and integrate into a predictable environment.

### Minimal session

The graphical session starts directly from the login shell using fish and niri.

There is no traditional display manager or desktop environment.

Background services are kept to the minimum required for the session, audio, D-Bus and desktop portals.

Applications are launched on demand rather than accumulated as unnecessary autostart processes.

The absence of a component is preferable to a nonfunctional or redundant implementation.

## 4. Interaction: keyboard as the primary interface

The keyboard is the primary means of interacting with the computer.

The mouse and touchpad remain available, but ordinary navigation should rarely require them.

The goal is to make common actions predictable, immediate and accessible without moving the hands away from the keyboard.

### Application and window navigation

niri provides a scrollable tiling environment based on columns.

Applications occupy predictable positions, and navigation between them is performed through directional keybindings.

For example:

- `Mod + ← / →`: Focus adjacent columns (H/J/K/L work too).
- `Mod + Ctrl + ← / →`: Move a column to another position or workspace.
- `Mod + Ctrl + Enter`: Open the application launcher.
- Number shortcuts (`Mod + 1–9`): Switch workspaces.
- Column width: `Mod + - / =`; window height: `Mod + Shift + - / =`.

The layout is designed to minimize visual searching and pointer interaction.

Applications open at full column width by default. When multiple applications need to be visible simultaneously, their widths can be reduced using `Mod + - / =`.

This provides a simple distinction between two working modes:

- One application occupying the available screen.
- Multiple applications sharing the screen when necessary.

There is no requirement to constantly resize, reposition or organize floating windows.

### No unnecessary transitions

Animations, shadows, borders, focus rings, gaps and rounded corners are disabled.

The intention is not merely aesthetic minimalism.

Every interaction should produce an immediate, understandable result. The user shouldn't have to wait for an animation to finish before continuing with the next action.

The desktop prioritizes responsiveness and stable spatial relationships over visual effects.

## 5. A unified working environment

One of the most important design decisions is maintaining consistent interaction conventions across applications.

Traditional desktop environments frequently require users to learn different keyboard grammars for different programs.

The terminal, editor, file manager and graphical applications each have their own conventions.

This environment attempts to minimize those differences.

### Terminal and file navigation

foot is the primary working environment for command-line operations.

Yazi provides visual filesystem navigation without requiring the user to leave the terminal workflow.

A typical interaction looks like this:

1. Open a terminal.
2. Enter `y` and launch Yazi.
3. Navigate visually to the desired directory.
4. Exit using `q` — Yazi's quit key, which also writes the cwd-file the wrapper reads
   (`Q` quits without it; Ctrl+Q is unbound).
5. Return to the terminal in the directory selected in Yazi.
6. Execute the required command.

This is made possible by the cwd-preserving `y` wrapper.

Yazi isn't intended to replace the command line. It complements it by providing a convenient visual representation of the filesystem.

The user can switch between visual navigation and command execution without losing their working context.

### Text editing and programming

Micro is the default editor.

The choice is deliberate: its conventional keyboard shortcuts are consistent with the terminal-oriented interaction model.

Common operations such as:

- `Ctrl + S`
- `Ctrl + C`
- `Ctrl + V`
- `Ctrl + X`
- `Ctrl + Z`
- `Ctrl + O`

remain familiar.

The objective is to avoid introducing another interaction dialect for routine text editing.

Vim's modal editing model is powerful, but Micro better serves this environment's preference for conventional, consistent keyboard interactions.

### A typical programming workflow

A coding session can be performed entirely through the existing interaction model:

1. Open foot.
2. Launch Yazi using `y`.
3. Navigate to the project directory.
4. Return to the terminal.
5. Open or create a source file in Micro.
6. Edit and save.
7. Execute build commands directly from the terminal.

No separate IDE or complicated project-navigation interface is required for ordinary programming.

## 6. GUI compatibility without GUI dependence

The environment is keyboard-first, not terminal-only.

Modern graphical applications remain first-class citizens.

A conventional graphical file manager is retained alongside Yazi for operations that benefit from standard desktop integration.

Examples include:

- Browser downloads.
- File previews and thumbnails.
- Drag-and-drop operations.
- Graphical file dialogs.
- Operations that are simply more convenient with a graphical interface.

This distinction is important.

Yazi serves as the primary navigation tool within the terminal workflow, while the conventional file manager preserves compatibility with modern desktop applications and workflows.

The graphical interface is available whenever useful, without becoming the foundation of everyday navigation.

## 7. The ThinkPad as a workstation

The interaction model is particularly well suited to the ThinkPad form factor.

The keyboard is the primary input device, while the TrackPoint and touchpad provide optional pointer interaction.

The user can perform almost all ordinary desktop operations without moving their hands away from the keyboard.

The TrackPoint is especially useful because it provides precise pointer control while keeping the hands close to the typing position.

Rather than treating the laptop as a smaller desktop computer, the environment takes advantage of its integrated input hardware.

The result is a self-contained portable workstation that requires very little external equipment.

## 8. The visual language: eight colors

The desktop uses a deliberately constrained palette of eight pure VGA colors.

Black, white, red, green, blue, yellow, cyan and magenta.

There are no grays, tints or additional colors.

foot is the source of truth for the palette, and all other themed applications derive their colors from it.

### Semantic roles

| Color | Meaning |
|---|---|
| White | Structural elements and ordinary text |
| Black | Surfaces and inverted foregrounds |
| Cyan | Navigation and orientation |
| Yellow | Search, matching and warnings |
| Red | Errors and destructive operations |
| Green | Success and copied state |
| Blue | Symbolic names, symlinks and committed state |
| Magenta | Decoration and demotion |

Focus is represented through black-and-white inversion rather than introducing another color.

Dimming is represented through italic or magenta text.

When two visual states coexist, they must not compete for the same visual channel.

This makes the palette more than a cosmetic choice. It becomes a consistent visual language shared across the desktop.

### Why constrain the palette?

The restriction forces deliberate decisions.

Instead of allowing every application to invent its own visual conventions, the entire environment shares a common set of meanings.

The objective is to learn the visual language once and recognize it everywhere.

## 9. Verification over assumption

The environment treats configuration as something that should be empirically verified.

A successful configuration load does not necessarily mean that an application is behaving as intended.

Some applications silently ignore unsupported configuration options or fall back to defaults.

The verification system therefore checks actual behavior where possible.

Examples include:

- Running applications under a pseudo-terminal.
- Inspecting emitted SGR colors.
- Checking that only the eight permitted colors are used.
- Validating niri configuration.
- Checking that required executables exist.
- Detecting unexpected colors and gradients.

The underlying principle is:

**Behavior observed beats documentation believed.**

Configuration should describe actual behavior, not merely intended behavior.

## 10. Maintainability and reproducibility

The environment is designed to be reproducible from a clean CachyOS installation.

Three scripts separate the installation process:

- `bootstrap.sh`: Prepare the machine and install the required environment.
- `install.sh`: Install and symlink the dotfiles, backing up existing configurations.
- `verify.sh`: Check the resulting system.

Installation is idempotent and reversible wherever practical.

Dotfiles are symlinked into their expected locations rather than copied independently.

This establishes a single source of truth and allows the environment to be maintained as a normal software project.

Known quirks, compatibility bridges and missing dependencies are documented explicitly.

Workarounds should explain why they exist and under what conditions they can be removed.

Configuration should never silently pretend that something works.

## 11. Deliberate omissions

Several conventional desktop features are intentionally absent.

- No traditional desktop environment.
- No display manager.
- No unnecessary background services.
- No wallpaper layer.
- No animation system.
- No redundant graphical shell.
- No unnecessary session infrastructure.

Missing functionality is documented rather than represented by dead configuration.

This does not mean that every conventional desktop feature is undesirable. It means that every additional component should justify its existence.

The environment should remain small because it has little unnecessary functionality, not because useful functionality has been arbitrarily excluded.

## 12. The design philosophy in one paragraph

This environment is an attempt to build a modern UNIX workstation from an alternative computing timeline: one where desktop computing continued prioritizing responsiveness, resource efficiency, consistency and user control. It combines a modern Arch-based Linux distribution, an optimized software ecosystem, a minimal Wayland compositor, terminal-centric workflows and conventional graphical compatibility. The keyboard is the primary interface, applications share predictable interaction conventions, and unnecessary animations, services and abstractions are removed. A constrained visual language provides consistency, while empirical verification and reproducible installation ensure that the system behaves according to its design. The objective isn't to recreate the past, but to explore what modern personal computing could look like if making computers instantaneous, understandable and efficient had remained a central design priority.

