# Algorithm Visualizer

Step through 45 algorithms in seven categories and watch each comparison, probe, rotation, table update, and backtrack as it happens. Every step shows the pseudocode line it runs, a one-line description, and a summary of the state it leaves behind. Learning mode asks you to predict the next step before it is shown.

![Insertion Sort paused on step 31 of 73: the bar chart highlights the value just inserted, and the pseudocode panel highlights "insert the value into the open position"](docs/images/algorithm-visualizer-overview.png)

[Features](#features) · [Showcase](#showcase) · [Algorithms](#supported-algorithms) · [Run it locally](#local-development) · [API](#api)

## Overview

A FastAPI backend runs the algorithm and returns every intermediate state. A Next.js frontend plays those states back as a timeline, next to the matching pseudocode line, a description of the step, the algorithm's complexity, and the run's statistics. You can play the timeline, step through it in either direction, or jump to any step.

## Features

- **Playback you control.** Play, pause, step forward and back, jump to the first or last step, drag to any step, and change the speed. Space plays or pauses, the Left and Right arrows step, and Home and End jump to the ends.
- **A view for each kind of data.** Bars for arrays, a canvas for graphs, a drawn tree, buckets and slots for hash tables, a table for dynamic programming, and a chessboard, a maze, or a Sudoku grid for backtracking. Each view has a legend for its colors.
- **The state in words.** A line under the graph, tree, hash table, and DP table summarizes the current step, for example "Frontier: B, E · Visited: A, C".
- **Learning mode.** Answer a question before selected steps, get the reason for the answer, and track your score, streak, and best score.
- **Compare.** Run two to four sorting algorithms on one array and compare their steps, comparisons, swaps, and overwrites.
- **Custom graphs.** Place nodes, add weighted edges, choose a start and a target, and import or export the graph as JSON.
- **Links that reopen your setup.** The address keeps the category, algorithm, and input; opening it fills in the controls without starting a run. Each category also remembers its last input for the session.
- **Light and dark themes.** The page follows your system's setting until you pick Light or Dark, and it remembers the pick.
- **Keyboard and screen reader support.** The controls, the graph canvas, and the maze and Sudoku grids work from the keyboard. Screen readers hear a step when playback rests, not on every autoplay tick, and animations stop when the system asks for reduced motion. The end-to-end tests run axe on every category, in both themes.

## Showcase

### Predict the next step

With Learning mode on, playback stops before selected steps and asks what happens next. After you answer, the panel explains why, and Continue reveals the step.

![Binary Search in Learning mode: the question "What is the next search action?" answered correctly with "Check a midpoint in the right half", above the paused bar chart](docs/images/learning-mode.png)

### Compare sorting algorithms

Run up to four algorithms on the same array. Each one gets a card of counts, and a chart, also described in text, shows which took the fewest steps.

![Compare with Bubble, Insertion, Merge, and Quick Sort selected: four result cards and a step count chart that marks Quick Sort as the fewest](docs/images/sorting-comparison.png)

### Find shortest paths

Dijkstra's algorithm on the weighted sample graph. The current action is drawn in amber, and each node it has reached shows its distance so far.

![Dijkstra's algorithm updating the distance to E to 5, with the frontier, visited nodes, distances, and the summary "Frontier: B, E · Visited: A, C"](docs/images/graph-visualization.png)

### Build a custom graph

Add nodes on the canvas, connect them with weighted edges, and set the graph type, start, and target. Graphs can be exported, copied, or loaded as JSON.

![The custom graph editor with seven nodes, a list of weighted edges, run settings, and the import and export panel](docs/images/graph-editor.png)

### Balance an AVL tree

AVL Tree Insert shows each node's height and balance factor. The summary names the insertion path, the imbalanced node, and the rotation that restores balance.

![AVL Tree Insert finding node 10 imbalanced with balance factor -2, and the summary "Path: 8 → 10 → 14 → 13 · Imbalanced: 10 · Rotation: right-left on 10, 14, 13"](docs/images/trees-avl-rotation.png)

BST Delete and AVL Tree Delete build the tree from the values, then delete keys in order. A leaf is removed, a node with one child is replaced by that child, and a node with two children by its successor, the smallest value in its right subtree. The node being deleted stays marked while the search walks down to the successor. AVL Tree Delete then walks back to the root, rotating at every node it finds out of balance. The default run deletes a leaf, a node with one child, and a node with two children, then looks for 9, which is not in the tree. In the AVL tree, the second delete leaves the root out of balance, so it also shows a left-right rotation.

### Probe a hash table

Linear probing in a table of 10 slots. Key 19 hashes to slot 9, which is taken, so the probe wraps around to slot 0.

![Insert with linear probing: slot 9 marked as the hash, slot 0 active, and the summary "Key: 19 · Slot 0: empty · Probed: 9 → 0"](docs/images/hash-table-probing.png)

Delete - Linear Probing removes keys in order and leaves a tombstone in each slot it empties. An empty slot would end the probe for any key placed past it, so a later probe passes over the tombstone instead. The default run deletes 22 and 32, then looks for 42 past both tombstones.

### Fill a dynamic programming table

The active cell and the cells it reads are highlighted as Longest Common Subsequence fills its table.

![Longest Common Subsequence table with the active cell [D, C] = 2 and the two cells it reads, [C, C] and [D, A], beside the pseudocode](docs/images/dynamic-programming.png)

### Backtrack through a Sudoku

The solver tries a digit, marks the cells it conflicts with, and removes the digit when the branch fails.

![Sudoku Solver trying 2 at row 2, column 7, with the three conflicting 2s outlined in red](docs/images/backtracking-visualization.png)

## Supported Algorithms

The metadata catalog and the API expose 45 algorithms in seven categories.

| Category | Algorithms |
| --- | --- |
| Sorting | Bubble Sort, Selection Sort, Insertion Sort, Merge Sort, Quick Sort, Heap Sort, Shell Sort, Cocktail Shaker Sort, Gnome Sort, Comb Sort, Counting Sort |
| Searching | Linear Search, Binary Search |
| Hash Tables | Insert - Separate Chaining, Search - Separate Chaining, Insert - Linear Probing, Search - Linear Probing, Delete - Linear Probing |
| Trees | BST Insert, AVL Tree Insert, BST Search, Inorder Traversal, Preorder Traversal, Postorder Traversal, BST Delete, AVL Tree Delete |
| Graph / Pathfinding | Breadth-First Search, Depth-First Search, Dijkstra's Algorithm, A* Search, Bellman-Ford Algorithm, Topological Sort, Kruskal's Minimum Spanning Tree, Prim's Minimum Spanning Tree |
| Dynamic Programming | Fibonacci DP, Coin Change, 0/1 Knapsack, Longest Common Subsequence, Edit Distance, Grid Unique Paths |
| Backtracking | N-Queens, Maze Solver, Permutations, Subsets, Sudoku Solver |

Binary Search runs on a sorted copy of its input. Dijkstra and A* need non-negative weights, while Bellman-Ford accepts negative ones and reports a negative cycle instead of a path. Topological Sort runs on a directed graph, and the minimum spanning tree algorithms run on an undirected graph. The interface applies or explains these rules when you switch algorithms.

### Interactive learning

Learning mode supports all 45 algorithms. Turn it on before you start a run:

```text
Start a run → playback stops before a checkpoint → answer or skip
            → read the explanation → Continue reveals the step
```

- A run has up to eight checkpoints, spread over the run and varied by question type.
- Play, Next, Last, and seeking forward stop before an unanswered checkpoint. After Continue, autoplay resumes only if it was playing before the question.
- Previous and First revisit earlier steps without earning points again.
- Accuracy counts submitted answers only. Skipping earns nothing and resets the streak.
- Restart starts a new learning session; pausing keeps the current one. Turning Learning mode off keeps your score, but checkpoints passed while it was off earn nothing.
- Hash Tables asks which bucket a key hashes to only for non-negative integer keys, because string keys hash by the sum of their character codes.
- A step becomes a question only when its answer follows from what the view shows. Steps that hinge on a tie the view cannot settle, such as equal values in a sort or equal distances in Dijkstra, are skipped, so inputs with many ties get fewer checkpoints.

When a session reaches the last step, its score becomes the algorithm's best score if it has more correct answers than the saved one, or as many from fewer submitted answers. Best scores are kept in the browser's `localStorage`; if storage is unavailable, they last until the page reloads.

## How It Works

```text
Algorithm and input chosen in the browser
                    ↓
             Next.js frontend
                    ↓ HTTP
              FastAPI backend
                    ↓
     Every intermediate state, in order
                    ↓
Visualization + pseudocode + run details
```

The frontend owns the input controls, presets, playback, and the drawings. The backend validates the request, runs the algorithm, and returns each state with a description and, where it applies, a 1-based pseudocode line. The frontend treats the states as a timeline that it can play or inspect in either direction.

Compare sends the same input once for each selected algorithm and summarizes the steps that come back. Graph presets and the custom graph editor live in the frontend; the backend runs and validates the graph.

## Tech Stack

| Area | Technologies |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Backend | Python 3.12+, FastAPI, Pydantic, Uvicorn |
| Quality | pytest, Ruff, mypy, ESLint, Vitest, Playwright with axe-core |
| Tooling | uv, npm, `scripts/dev.py`, GitHub Actions, Dependabot |

## Local Development

### Prerequisites

- Python 3.12 or newer. The commands below run it as `python`. If your system only has `python3`, as macOS and many Linux distributions do, use `python3` instead, for example `python3 scripts/dev.py setup`.
- [uv](https://docs.astral.sh/uv/)
- Node.js 24 with npm, the version in `.nvmrc`

### Start

From the repository root, install the locked dependencies of both projects, then start both servers:

```bash
python scripts/dev.py setup
python scripts/dev.py dev
```

`dev` prefers ports `3000` and `8000`. If either is taken, it picks the next free port, points the frontend at the backend it started, allows that frontend origin in the backend's CORS settings, and prints the frontend, backend, and API docs URLs. `Ctrl+C` stops both servers, and if one exits, the helper stops the other.

<details>
<summary>Run the servers separately</summary>

Use two terminals:

```bash
python scripts/dev.py backend    # FastAPI
python scripts/dev.py frontend   # Next.js
```

Each command picks a free port and prints its URL. The frontend calls `http://127.0.0.1:8000` by default; if the backend started on another port, set `NEXT_PUBLIC_API_URL` to its URL before starting the frontend. The standalone backend accepts HTTP origins on `localhost` and `127.0.0.1` at any port.

Without the helper:

```bash
cd backend && uv run uvicorn app.main:app --reload
cd frontend && npm run dev
```

These commands skip the helper's port selection and URL and CORS setup. Set `NEXT_PUBLIC_API_URL` for another backend URL and `CORS_ORIGINS` (comma-separated exact origins) for another frontend origin. Without overrides, the backend allows the two port-3000 loopback origins.

</details>

## Validation

Run every check with the dependencies already installed:

```bash
python scripts/dev.py check
```

This runs Ruff on the backend and the development helper, mypy on the backend, and pytest, then ESLint, Vitest, and a production build of the frontend. `python scripts/dev.py check-clean` runs the same checks after reinstalling both projects from their lockfiles.

The end-to-end tests are separate. They run each category, Compare included, against the real backend in Chromium, in the light and the dark theme, and fail on serious or critical axe findings. After `setup`, install the browser once and run them from `frontend`:

```bash
npx playwright install chromium
npm run test:e2e
```

Playwright starts its own backend and a production build of the frontend on free ports and stops both at the end. The run replaces `frontend/.next` with a build that points at that stopped backend, so run `npm run build` again before `npm run start`. `next dev` is not affected.

CI runs the same checks on every push and pull request to `master`, with the Node.js version from `.nvmrc`, and runs the end-to-end tests in a separate job. A test fails if CI stops running a step of the local `check` command. Dependabot opens weekly updates for npm, uv, and GitHub Actions.

## Deployment

The backend and the frontend are hosted separately. The backend ships as a container that installs from `backend/uv.lock`, runs as an unprivileged user, and serves the API on `$PORT`:

```bash
docker build -t algorithm-visualizer-api backend
docker run --rm -p 8000:8000 algorithm-visualizer-api
curl http://localhost:8000/health
```

The backend caches step responses in memory, since the same input always produces the same steps, and can rate-limit the step endpoints per client. The frontend is built with `NEXT_PUBLIC_API_URL` set to the backend's URL. [docs/deployment.md](docs/deployment.md) covers the environment variables, clients behind a proxy, the cache, and serving the frontend.

## API

The FastAPI service exposes the algorithm catalog, random-number generation, and one step endpoint per category:

- `GET /algorithms`
- `POST /numbers/random`
- `POST /sorting/steps`
- `POST /searching/steps`
- `POST /hash-tables/steps`
- `POST /trees/steps`
- `POST /graph/steps`
- `POST /dynamic-programming/steps`
- `POST /backtracking/steps`

The interactive OpenAPI docs are at the API docs URL that `dev` prints (`http://127.0.0.1:8000/docs` on the default port). [docs/api.md](docs/api.md) has request examples and the response conventions.

## Project Structure

```text
algorithm-visualizer/
├── backend/
│   ├── app/algorithms/   # One package per category; each step function returns the states
│   ├── app/routers/      # FastAPI endpoints
│   └── tests/
├── frontend/
│   ├── components/       # Category views, drawings, playback, and shared UI primitives
│   ├── learning/         # Learning mode questions and checkpoint selection
│   ├── lib/              # Input parsing, presets, API client, and URL state
│   ├── tests/            # Vitest
│   ├── e2e/              # Playwright
│   └── screenshots/      # Retakes the images in docs/images: npm run screenshots
├── docs/                 # Guides, plans, and README images
└── scripts/dev.py        # Setup, dev servers, and checks for both projects
```

## Documentation

- [API guide and request examples](docs/api.md)
- [Deployment](docs/deployment.md)
- [Contributing](CONTRIBUTING.md)
- [UX/UI audit](docs/ux-ui-audit.md)
- [Improvement review](docs/improvement.md) and [follow-up tasks](docs/follow-up-tasks.md)

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains the setup and the checks to run first.

## License

Released under the [MIT License](LICENSE).
