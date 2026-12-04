# PakRoute AI Complaint Triage API

An AI-powered complaint processing and routing backend built with **NestJS, PostgreSQL, Prisma ORM, and n8n**.

The application receives customer complaints, stores them, makes them available to an n8n automation workflow for AI analysis, and routes them to the appropriate operational queue based on their priority. Critical complaints require human approval before they can proceed.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Core Features](#core-features)
3. [Technology Stack](#technology-stack)
4. [System Architecture](#system-architecture)
5. [Complaint Processing Lifecycle](#complaint-processing-lifecycle)
6. [Queue Management](#queue-management)
7. [Human Approval Workflow](#human-approval-workflow)
8. [Prerequisites](#prerequisites)
9. [Getting Started](#getting-started)
10. [Environment Configuration](#environment-configuration)
11. [Database Setup](#database-setup)
12. [Running the Application](#running-the-application)
13. [API Reference](#api-reference)
14. [n8n Integration](#n8n-integration)
15. [Processing Reliability](#processing-reliability)
16. [Project Structure](#project-structure)
17. [Security Considerations](#security-considerations)
18. [Current Scope and Future Enhancements](#current-scope-and-future-enhancements)

---

## 1. Project Overview

PakRoute Logistics is a fictional logistics company that receives customer complaints through different communication channels.

The objective of this project is to build an integration layer that automates complaint intake, analysis, classification, and routing.

The application uses AI to understand complaint messages and extract structured information, including:

- Complaint category
- Priority
- Customer sentiment
- Complaint summary
- Recommended action
- Escalation requirement

Based on the AI analysis, the backend automatically routes complaints to operational queues.

Critical complaints are sent for human approval instead of being automatically processed.

**Architectural principle:** NestJS owns business logic, data persistence, validation, and state transitions. n8n orchestrates AI processing but does not access the PostgreSQL database directly.

## 2. Core Features

### Complaint Management
- Receive complaints through REST APIs.
- Support WhatsApp, email, and phone as complaint source channels.
- Generate unique complaint reference numbers.
- Persist complaints in PostgreSQL.
- Retrieve complaint details and processing history.

### AI-Powered Complaint Analysis
- Integrate with n8n workflows.
- Use an LLM to classify complaints.
- Determine complaint priority and sentiment.
- Generate concise summaries and recommended actions.
- Identify complaints requiring escalation.

### Automated Queue Management
- Route complaints based on priority.
- Maintain queue assignment history.
- Track current and previous queue assignments.
- Support paginated queue listings.

### Human Approval
- Automatically create approval requests for critical complaints.
- Retrieve pending approval requests.
- Approve or reject critical complaints.
- Record reviewer information, comments, and decision timestamps.

### Processing Reliability
- Atomic complaint claiming.
- Claim tokens to prevent stale workers from submitting results.
- Configurable claim leases.
- Automatic retry handling.
- Maximum of three processing attempts.
- Processing failure tracking.
- Idempotent processing-result submission.

### Integration Security
- API-key authentication for n8n processing endpoints.
- Request validation through NestJS DTOs.
- Database constraints to protect important business rules.

## 3. Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | Runtime environment |
| NestJS 11 | Backend framework |
| TypeScript | Application development |
| PostgreSQL | Relational database |
| Prisma ORM 6.19.3 | Database access and migrations |
| Docker | Local infrastructure |
| n8n Community Edition | Workflow automation |
| OpenRouter | LLM provider |
| OpenRouter Free Model | AI complaint analysis during development |

## 4. System Architecture

The application follows a service-oriented integration architecture.

```text
                Complaint Sources
             WhatsApp / Email / Phone
                        |
                        v
                +---------------+
                |    NestJS     |
                |   REST API    |
                +---------------+
                        |
                        v
                +---------------+
                |  PostgreSQL   |
                |  Complaints   |
                +---------------+
                        |
                        | Claim complaints
                        v
                +---------------+
                |      n8n      |
                |   Workflow    |
                +---------------+
                        |
                        v
                +---------------+
                |   AI Agent    |
                |   OpenRouter  |
                +---------------+
                        |
                        v
                +---------------+
                | Structured AI |
                |     Result    |
                +---------------+
                        |
                        v
                +---------------+
                |    NestJS     |
                | Validate and  |
                | Persist Result|
                +---------------+
                        |
             +----------+----------+
             |                     |
             v                     v
       HIGH / MEDIUM / LOW      CRITICAL
       Automatic Routing        Approval
                                    |
                              +-----+-----+
                              |           |
                              v           v
                           APPROVED    REJECTED
                              |           |
                              v           v
                            ROUTED     REJECTED
```

### Architectural Responsibilities

**NestJS**
- Owns the database and all persistence operations.
- Validates incoming complaints and AI-generated results.
- Controls complaint processing states.
- Assigns complaints to queues.
- Manages retries and claim leases.
- Enforces approval rules.
- Exposes APIs to n8n.

**n8n**
- Claims eligible complaints through NestJS APIs.
- Sends complaint content to the AI Agent.
- Parses structured AI output.
- Submits processing results to NestJS.
- Reports processing failures.

**PostgreSQL**
- Stores complaints, queues, assignments, and approvals.
- Enforces database-level constraints.
- Maintains processing and approval history.

n8n must not connect directly to PostgreSQL.

## 5. Complaint Processing Lifecycle

The primary complaint lifecycle is:

```text
RECEIVED
    |
    v
PROCESSING
    |
    +---- Processing Failure
    |          |
    |          +---- Attempts < 3 ---> RECEIVED
    |          |
    |          +---- Attempts >= 3 --> FAILED
    |
    v
AI Analysis Completed
    |
    +---- CRITICAL ------> AWAITING_APPROVAL
    |                           |
    |                     +-----+-----+
    |                     |           |
    |                  APPROVED     REJECTED
    |                     |           |
    |                     v           v
    |                   ROUTED     REJECTED
    |
    +---- HIGH / MEDIUM / LOW ----> ROUTED
```

### Processing States

| State | Description |
|---|---|
| RECEIVED | Complaint has been received and is awaiting processing. |
| PROCESSING | Complaint has been claimed by a worker. |
| AWAITING_APPROVAL | Critical complaint is awaiting human review. |
| ROUTED | Complaint has been assigned to an operational queue. |
| REJECTED | Critical complaint has been rejected during human review. |
| FAILED | Complaint has exhausted its processing attempts. |

## 6. Queue Management

The system currently supports four operational queues.

| Queue Code | Queue Name |
|---|---|
| CRITICAL | Critical Queue |
| HIGH | High Priority Queue |
| MEDIUM | Medium Priority Queue |
| LOW | Low Priority Queue |

Queue assignment is determined by the priority returned from AI analysis and validated by NestJS.

Each assignment is stored in `complaint_queue_entries`.

The database maintains queue assignment history and ensures that a complaint cannot have more than one current queue assignment.

Rejected complaints have their current queue assignment closed.

## 7. Human Approval Workflow

Critical complaints require human approval.

When NestJS receives a valid AI result with priority `CRITICAL`:

1. The complaint is assigned to the CRITICAL queue.
2. Its processing status becomes `AWAITING_APPROVAL`.
3. A pending approval record is created.
4. An authorized reviewer submits an approval decision.

### Approval outcomes

**Approved**
- Approval status becomes `APPROVED`.
- Complaint status becomes `ROUTED`.
- CRITICAL queue assignment remains active.

**Rejected**
- Approval status becomes `REJECTED`.
- Complaint status becomes `REJECTED`.
- Current queue assignment is closed.
- Reviewer comments and decision timestamp are preserved.

## 8. Prerequisites

Install the following before setting up the project:

- Node.js (compatible with the project's dependencies; Node.js 24 was used during development).
- npm.
- PostgreSQL.
- Docker Desktop (optional, recommended for running PostgreSQL).
- Git.
- Postman or another API client.
- n8n Community Edition for AI workflow integration.

## 9. Getting Started

Clone the repository:

```bash
git clone <YOUR_REPOSITORY_URL>
```

Navigate to the project:

```bash
cd complaint-triage-api
```

Install dependencies:

```bash
npm install
```

Create your environment configuration:

```bash
cp .env.example .env
```

On Windows PowerShell, you can also use:

```powershell
Copy-Item .env.example .env
```

Update `.env` with your local database connection and application configuration.

## 10. Environment Configuration

Create a `.env` file in the project root.

Example:

```env
# Application
PORT=3000
NODE_ENV=development

# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/complaint_triage"

# n8n Integration
N8N_API_KEY="replace-with-a-secure-random-value"
```

### Environment Variables

| Variable | Description |
|---|---|
| PORT | NestJS application port |
| NODE_ENV | Application environment |
| DATABASE_URL | PostgreSQL connection string |
| N8N_API_KEY | Secret key used to authenticate n8n processing requests |

Generate a secure API key using Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the same key in the n8n HTTP Request nodes through the `x-api-key` header.

Never commit the actual `.env` file or API key.

## 11. Database Setup

Create the PostgreSQL database:

```sql
CREATE DATABASE complaint_triage;
```

Configure the `DATABASE_URL` environment variable.

The project uses Prisma 6.19.3.

Install the Prisma CLI and client using the versions specified in `package.json` and `package-lock.json`.

Generate the Prisma Client:

```bash
npx prisma generate
```

Apply database migrations:

```bash
npx prisma migrate deploy
```

For local development when creating new migrations:

```bash
npx prisma migrate dev --name migration_name
```

Inspect the database using Prisma Studio:

```bash
npx prisma studio
```

### Important Database Notes

The database includes custom PostgreSQL objects and constraints, including:

- Complaint reference number generation.
- PostgreSQL sequence for complaint references.
- Database CHECK constraints.
- Partial unique index for current queue assignments.
- Processing-state and claim-state consistency rules.

Use the committed SQL migration files as the source of truth for these objects.

Do not rely exclusively on Prisma schema introspection to reproduce all database constraints. Some PostgreSQL constraints may not be represented in Prisma Client.

## 12. Running the Application

Start the development server:

```bash
npm run start:dev
```

The API will be available at:

```text
http://localhost:3000
```

Build the application:

```bash
npm run build
```

Run the production build:

```bash
npm run start:prod
```

Run tests:

```bash
npm run test
```

The exact scripts are defined in `package.json`.

## 13. API Reference

All application endpoints use the **POST HTTP method**.

This project follows a consistent API convention:

- No GET routes.
- No PATCH routes.
- No DELETE routes.
- All required input parameters are passed through the JSON request body.

Base URL:

```text
http://localhost:3000/api/v1
```

### Health

| Method | Endpoint | Description |
|---|---|---|
| POST | `/health/database` | Checks database connectivity and seeded queues. |

### Complaint Management

| Method | Endpoint | Description |
|---|---|---|
| POST | `/complaints` | Submit a new complaint. |
| POST | `/complaints/details` | Retrieve complaint details and history. |
| POST | `/complaints/queues/list` | Retrieve complaints from a specific queue. |

### Complaint Processing

These endpoints require the `x-api-key` header.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/complaints/processing/claim` | Claim eligible complaints for processing. |
| POST | `/complaints/processing/result` | Submit AI analysis results. |
| POST | `/complaints/processing/fail` | Report a processing failure. |

### Human Approvals

| Method | Endpoint | Description |
|---|---|---|
| POST | `/complaints/approvals/pending` | Retrieve pending approval requests. |
| POST | `/complaints/approvals/decision` | Approve or reject a complaint. |

### Example: Submit a Complaint

```http
POST /api/v1/complaints
Content-Type: application/json
```

```json
{
  "customer_name": "Ahmed Khan",
  "customer_contact": "+923001234567",
  "message": "My shipment has been delayed for four days and nobody has provided an update.",
  "source_channel": "WHATSAPP"
}
```

Supported source channels:

- WHATSAPP
- EMAIL
- PHONE

### Example: Claim Complaints

```http
POST /api/v1/complaints/processing/claim
Content-Type: application/json
x-api-key: YOUR_N8N_API_KEY
```

```json
{
  "worker_id": "n8n-local-worker",
  "limit": 5,
  "lease_seconds": 300
}
```

The claim endpoint returns eligible complaints and their claim tokens.

### Example: Submit AI Processing Result

```http
POST /api/v1/complaints/processing