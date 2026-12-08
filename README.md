# ImpactLens

### Before You Change, See What Breaks.

**ImpactLens** is a static code analysis and change impact visualization platform designed to help developers understand code dependencies, assess potential risks, and make safer software changes.

<p align="center">
  <img src="https://img.shields.io/badge/Status-Active%20Development-orange?style=for-the-badge" alt="Project Status">
  <img src="https://img.shields.io/badge/TypeScript-Powered-blue?style=for-the-badge&logo=typescript" alt="TypeScript">
  <img src="https://img.shields.io/badge/Architecture-Monorepo-purple?style=for-the-badge" alt="Monorepo">
</p>

---

## Overview

Understanding the consequences of a code change is one of the most challenging aspects of software development.

A modification to a single function, class, or file can affect multiple components across an application. Without a clear understanding of these dependencies, developers may introduce unexpected side effects, regressions, or hidden risks.

**ImpactLens aims to solve this problem.**

By analyzing source code, extracting structural relationships, and evaluating dependencies, ImpactLens provides developers with a clearer picture of their codebase and the potential consequences of changes.

## Core Features

| Feature | Description |
|---|---|
| Static Code Analysis | Extracts symbols and structural information from source files. |
| Dependency Extraction | Identifies relationships between code components. |
| Dependency Graph | Visualizes connections across a codebase. |
| Impact Analysis | Identifies potentially affected components. |
| Risk Assessment | Calculates impact scores and classifies risk levels. |
| Code Comparison | Detects structural changes between analysis runs. |
| 3D Visualization | Provides an interactive three-dimensional view of dependencies. |

## Technology Stack

| Category | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, NestJS |
| Database | PostgreSQL |
| ORM | Prisma |
| 3D Visualization | Three.js, React Force Graph 3D |
| Infrastructure | Docker, Docker Compose |
| Language | TypeScript |

## Architecture

ImpactLens follows a modular monorepo architecture.

```text
ImpactLens/
│
├── apps/
│   ├── api/                 # Backend API
│   └── web/                 # Frontend application
│
├── packages/                # Shared packages
│
├── storage/
│   └── source-files/        # Uploaded source code
│
├── docker-compose.yml       # Infrastructure
└── README.md
```

The architecture separates frontend presentation, backend services, source code analysis, dependency processing, and data persistence.

## Project Progress

ImpactLens is actively evolving, with its core analysis infrastructure already implemented.

### Implemented

- [x] Monorepo architecture
- [x] Backend API foundation
- [x] PostgreSQL integration
- [x] Source code upload and validation
- [x] Static symbol extraction
- [x] Dependency extraction
- [x] Symbol fingerprinting and structural snapshots
- [x] Dependency-based impact analysis
- [x] Impact scoring and risk classification
- [x] Analysis run comparison
- [x] Initial 3D dependency graph integration

### Roadmap

- [ ] Advanced 2D dependency visualization
- [ ] Enhanced 3D graph exploration
- [ ] Related test identification
- [ ] Expanded programming language support
- [ ] Historical change tracking
- [ ] Advanced impact analysis
- [ ] Improved analysis performance and scalability

## Development Vision

The long-term vision of ImpactLens is to become a comprehensive code intelligence platform.

Rather than simply showing how software components are connected, ImpactLens aims to help developers understand **why a change matters, what it might affect, and where potential risks exist.**

## Getting Started

Setup instructions, installation requirements, and development documentation will be added as the project evolves.

## License

No license has been selected yet.

All rights reserved by the copyright holder until a license is officially published.

---

<p align="center">

**ImpactLens**

*Understand your codebase. Anticipate the impact. Build with confidence.*

</p>
