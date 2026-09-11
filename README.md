# PipeSmith

![PipeSmith Editor](docs/images/banner.png)

> **Note:** This project is currently in an early Proof of Concept (POC) stage. Contributions and feedback are welcome!

**PipeSmith** is an open-source platform for designing, executing, and benchmarking LLM-based data extraction pipelines. It provides a visual interface for constructing complex workflows, managing experiments, and comparing the performance of different Large Language Models (LLMs) on extraction tasks.

## 🚀 Key Features

- **Visual Pipeline Editor**: Build complex extraction workflows using a node-based editor (powered by [Rete.js](https://retejs.org/)).
- **LLM Integration**: Support for OpenAI and local models via [vLLM](https://github.com/vllm-project/vllm).
- **Experiment Tracking**: Specialized modules for running extraction scenarios and tracking performance metrics.
- **Scenario Evaluations**: Binary correctness or weighted rubrics with rule, LLM, and human graders. Preview criteria, review saved outputs, and publish revisioned scores to comparisons through the UI or MCP.
- **Vector Database**: Integrated PostgreSQL with `pgvector` for semantic search and embedding storage (well, in future).
- **Modern Stack**: Built with performance in mind using Bun, ElysiaJS, and Angular.

## 🛠️ Tech Stack

### Backend (`/app/packages/be`)

- **Runtime**: [Bun](https://bun.sh/)
- **Framework**: [ElysiaJS](https://elysiajs.com/)
- **Database**: PostgreSQL + pgvector (managed via [Prisma](https://www.prisma.io/))
- **Observability**: OpenTelemetry (to be added)

### Frontend (`/app/packages/admin-fe`)

- **Framework**: [Angular](https://angular.io/) (v20+)
- **UI Components**: [NG-ZORRO](https://ng.ant.design/)
- **DAG Editor**: [Rete.js](https://retejs.org/)
- **Charts**: Chart.js

### Infrastructure

- **Docker**: Full containerization for backend, database, and inference services.
- **vLLM**: High-throughput and memory-efficient inference for local LLMs (currently only one local LLM BE available, but others can be added)

## 🏁 Getting Started

The project currently runs in a hybrid mode: the backend and database run in Docker, while the frontend is recommended to be run locally for development.

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- [Node.js](https://nodejs.org/) (v20+ recommended) & NPM
- [Bun](https://bun.sh/) (optional, but useful for local backend scripts)

### 1. Environment Setup

Create a `.env` file in the root directory:

```bash
BUILD_ENV=dev
PROJECT_NAME=pipesmith
# Add your OpenAI Key if planning to use external models
OPENAI_API_KEY=your_key_here
```

### 2. Initialize Host Config

Run the initialization script to set up local domains (requires admin/sudo privileges to modify hosts file):

```bash
# On Windows (Git Bash/WSL) or Linux/macOS
./scripts/init.sh
```

This maps `pipesmith.localhost` to `127.0.0.1`.

### 3. Generate TLS certificates

The backend serves HTTPS, so it needs a certificate before it will boot.
On Windows, install [mkcert](https://github.com/FiloSottile/mkcert) once
(`choco install mkcert`), then run:

```powershell
.\scripts\ensure-local-certs.ps1
```

This installs mkcert's local CA into Windows trust and generates certificates
for Docker and native Bun. Native startup runs this step automatically.
Git Bash's `gen-certs.sh` also delegates to this Windows setup.

On Linux/macOS, use the OpenSSL generator:

```bash
./scripts/gen-certs.sh
```

This issues a local CA (`certs/ca.pem`, 10 years) and a leaf certificate for
`${PROJECT_NAME}.localhost` with correct `subjectAltName` entries, valid for 825
days. Re-run it when the leaf expires or if you change `PROJECT_NAME`.

### 4. Start Backend & Database

Launch the backend services using Docker Compose:

```bash
docker-compose up -d
```

_Note: The `vllm` service is configured for GPU usage. If you don't have a compatible NVIDIA GPU, you may need to comment it out in `docker-compose.yml`._

### 5. Start Frontend

Open a new terminal and run the Angular application:

```bash
cd app/packages/admin-fe
npm install
npm run start:dev
```

The application should now be accessible at `http://localhost:7331`.

## 🪟 Running without Docker (native Windows)

Docker Desktop's WSL2 backend is heavy. If it's making your machine unusable,
the whole stack runs natively on Windows instead — the backend is Bun + Elysia,
and **PipeSmith does not currently need the `pgvector` extension**, so stock
PostgreSQL is enough. (The `extensions` line in `schema.prisma` is commented
out, the `Vector` model stores embeddings as `Bytes`, and no migration issues
`CREATE EXTENSION`.)

### One-time setup

```powershell
# 1. Install Bun natively (no WSL)
winget install Oven-sh.Bun

# 2. Install dependencies
bun install

# 3. Portable PostgreSQL - downloads the EDB binary archive into .local\,
#    creates a cluster, and creates the database. Nothing is installed
#    system-wide and no Windows service is registered.
.\scripts\pg-local.ps1 init
```

Install `mkcert` once (`choco install mkcert`). `dev-local.ps1` then handles
certificates automatically: it checks Windows trust, verifies the certificate's
CA, key, hostnames and expiry, renews within 30 days of expiry, and synchronizes
`certs/` with `app/packages/be/certs/`. No Git Bash step is needed.

The CA and its private key stay in mkcert's user data directory (`mkcert -CAROOT`),
outside the checkout, so deleting project certificates does not replace the
trusted CA. The CA itself still has a finite lifetime; startup reports when it
needs renewal. Never share or commit its private key.

### Day to day

```powershell
.\scripts\dev-local.ps1     # starts Postgres, migrates, runs the backend
.\scripts\pg-local.ps1 stop # when you're done - frees the memory
```

Useful flags: `-SkipMigrate` for faster restarts, `-SkipDb` if you're pointing at
another database, `-Trace` to export OpenTelemetry to `localhost:4318`.

Other `pg-local.ps1` commands: `start`, `stop`, `restart`, `status`, `psql`,
`logs`, `reset`. To undo everything, delete the `.local\` folder.

### What you lose

Only the containerised extras: `vllm` (needs an NVIDIA GPU anyway) and `signoz`
(tracing is off unless `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set). External
providers such as OpenAI and OpenRouter work exactly the same.

### 6. Known issues

- On Windows, local TLS is managed by `dev-local.ps1`. To repair certificates
  independently of database/backend startup:

  ```powershell
  .\scripts\ensure-local-certs.ps1
  ```

  Fully close and reopen the browser after the first CA installation. Restart
  the backend after changing certificates: `bun --watch` watches `src/` only.
  Browser warning exceptions are temporary and do not repair CA trust. For a
  browser with its own trust store, import `certs/ca.pem` into that browser.
  Linux/macOS users of the OpenSSL generator must trust `certs/ca.pem` manually.
- Make to use common lib folder for all workspaces in monorepo. If node_modules get created in individual packages folder, Elysia/Eden might complain - you'll need to remove those node_modules from packages dir.
- Install packages using bun install, to install them on container - use scripts\bun-reinstall.sh

## AI agent access (MCP)

PipeSmith includes a stdio MCP server for creating scenarios, setting output
schemas, adding examples, building simple extraction pipelines, and creating,
running and inspecting experiments through the existing backend API.

See [MCP setup and agent workflow](app/packages/mcp/README.md) for client
configuration, available tools, and an end-to-end example.

## 🤝 Contributing

This project is just getting started! We're looking for help with:

- Improving the pipeline execution engine.
- Adding more LLM providers.
- Enhancing the visual editor UX.
- Writing documentation and tests.

Feel free to open an issue or submit a PR.

## 📄 License

[MIT](LICENSE)
