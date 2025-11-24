# Contributing to PipeSmith

First off, thank you for considering contributing to PipeSmith! It's people like you that make open source tools great.

## 🚧 Project Status

**PipeSmith is currently in a Proof of Concept (POC) phase.**
Things break, APIs change, and features might be half-baked. We welcome explorers and builders who are okay with a bit of chaos!

## 🤝 How Can I Contribute?

### 1. Reporting Bugs

This is currently the most helpful thing you can do!

- **Search existing issues** to see if it's already known.
- **Open a new issue** with a clear title and description.
- Include reproduction steps, screenshots, and logs if possible.

### 2. Suggesting Enhancements

Have an idea for a new node type? A better way to handle LLM contexts?

- Open a "Feature Request" issue.
- Explain _why_ this feature would be useful.

### 3. Pull Requests

We love PRs! Here's a quick guide:

1. Fork the repo and create your branch from `main`.
2. If you've added code that should be tested, add tests.
3. Ensure the test suite passes.
4. Make sure your code follows the existing style (Prettier/ESLint are configured).
5. Issue that pull request!

## 💻 Development Setup

Please refer to the [README.md](README.md) for instructions on how to spin up the Docker backend and local Angular frontend.

### Common Commands

**Backend** (`/app/packages/be`)

```bash
bun install
bun run dev
```

**Frontend** (`/app/packages/admin-fe`)

```bash
npm install
npm start
```

## 🧩 Architecture

- **Backend**: ElysiaJS + Bun. We use Prisma for ORM and pgvector for embeddings.
- **Frontend**: Angular + Rete.js. The graph editor is the core of the application.
- **Infrastructure**: Docker Compose orchestrates the DB, Backend, and optional Python services.

## 📜 Code of Conduct

Please note that this project is released with a Contributor Code of Conduct. By participating in this project you agree to abide by its terms.
