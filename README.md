# PipeSmith

![PipeSmith Editor](docs/images/banner.png)

> **Note:** This project is currently in an early Proof of Concept (POC) stage. Contributions and feedback are welcome!

**PipeSmith** is an open-source platform for designing, executing, and benchmarking LLM-based data extraction pipelines. It provides a visual interface for constructing complex workflows, managing experiments, and comparing the performance of different Large Language Models (LLMs) on extraction tasks.

## 🚀 Key Features

- **Visual Pipeline Editor**: Build complex extraction workflows using a node-based editor (powered by [Rete.js](https://retejs.org/)).
- **LLM Integration**: Support for OpenAI and local models via [vLLM](https://github.com/vllm-project/vllm).
- **Experiment Tracking**: Specialized modules for running extraction scenarios and tracking performance metrics.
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

### 3. Start Backend & Database

Launch the backend services using Docker Compose:

```bash
docker-compose up -d
```

_Note: The `vllm` service is configured for GPU usage. If you don't have a compatible NVIDIA GPU, you may need to comment it out in `docker-compose.yml`._

### 4. Start Frontend

Open a new terminal and run the Angular application:

```bash
cd app/packages/admin-fe
npm install
npm run start:dev
```

The application should now be accessible at `http://localhost:4200`.

### 5. Known issues

- For this moment, as certs are self-signed, you might need to go to https://pipesmith.localhost:3000/ and manually accept unsafe cert for the first time.
- Make to use common lib folder for all workspaces in monorepo. If node_modules get created in individual packages folder, Elysia/Eden might complain - you'll need to remove those node_modules from packages dir.
- Install packages using bun install, to install them on container - use scripts\bun-reinstall.sh

## 🤝 Contributing

This project is just getting started! We're looking for help with:

- Improving the pipeline execution engine.
- Adding more LLM providers.
- Enhancing the visual editor UX.
- Writing documentation and tests.

Feel free to open an issue or submit a PR.

## 📄 License

[MIT](LICENSE)
