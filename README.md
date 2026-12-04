# PakRoute AI Complaint Triage API

An AI-powered complaint processing and routing backend built with **NestJS, PostgreSQL, Prisma ORM, and n8n**.

The application receives customer complaints, stores them, makes them available to an n8n automation workflow for AI analysis, and routes them to the appropriate operational queue based on priority. Critical complaints require human approval before they can proceed.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Core Features](#2-core-features)
3. [Technology Stack](#3-technology-stack)
4. [System Architecture](#4-system-architecture)
5. [Complaint Processing Lifecycle](#5-complaint-processing-lifecycle)
6. [Queue Management](#6-queue-management)
7. [Human Approval Workflow](#7-human-approval-workflow)
8. [Prerequisites](#8-prerequisites)
9. [Getting Started](#9-getting-started)
10. [Environment Configuration](#10-environment-configuration)
11. [Database Setup](#11-database-setup)
12. [Running the Application](#12-running-the-application)
13. [API Reference](#13-api-reference)
14. [n8n Integration and Workflow Setup](#14-n8n-integration-and-workflow-setup)
15. [Processing Reliability](#15-processing-reliability)
16. [Project Structure](#16-project-structure)
17. [Security Considerations](#17-security-considerations)
18. [Current Scope and Future Enhancements](#18-current-scope-and-future-enhancements)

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

The application follows an integration-layer architecture.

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
4. A reviewer submits an approval decision.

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

- Node.js (Node.js 24 was used during development).
- npm.
- PostgreSQL.
- Docker Desktop (optional, recommended for running PostgreSQL and n8n).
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

Generate the Prisma Client:

```bash
npx prisma generate
```

Apply committed database migrations:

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
POST /api/v1/complaints/processing/result
Content-Type: application/json
x-api-key: YOUR_N8N_API_KEY
```

```json
{
  "complaint_id": "COMPLAINT_UUID",
  "claim_token": "CLAIM_TOKEN_UUID",
  "category": "DELIVERY",
  "priority": "HIGH",
  "sentiment": "NEGATIVE",
  "summary": "Shipment delayed for four days without a customer update.",
  "recommended_action": "Investigate the shipment delay and contact the customer with an update.",
  "escalation_required": false
}
```

Supported categories:

- DELIVERY
- DAMAGED_PRODUCT
- WRONG_PRODUCT
- REFUND
- CUSTOMER_SERVICE
- OTHER

Supported priorities:

- CRITICAL
- HIGH
- MEDIUM
- LOW

Supported sentiments:

- POSITIVE
- NEUTRAL
- NEGATIVE

### Example: Submit an Approval Decision

```http
POST /api/v1/complaints/approvals/decision
Content-Type: application/json
```

```json
{
  "complaint_id": "COMPLAINT_UUID",
  "decision": "APPROVED",
  "reviewer": "Operations Manager",
  "comments": "Verified the shipment urgency. Approved for priority handling."
}
```

Supported decisions:

- APPROVED
- REJECTED

Refer to the DTOs and controllers for the complete request and response contracts.

## 14. n8n Integration and Workflow Setup

The AI processing workflow is maintained in this repository alongside the NestJS application.

### Repository Location

```text
n8n/
├── workflows/
│   └── complaint-triage-workflow.json
│
└── README.md
```

The exported workflow JSON is the version-controlled definition of the n8n automation.

### Workflow Responsibilities

The current workflow performs these operations:

1. Manual Trigger.
2. Claim Complaints HTTP Request.
3. Split Out complaints into individual items.
4. AI Agent connected to an OpenRouter Chat Model.
5. Structured Output Parser.
6. Merge original complaint information with AI results.
7. Edit Fields to prepare the API payload.
8. Submit Processing Result HTTP Request.

### Local n8n Setup

The n8n instance runs through Docker Compose.

The web interface is available at:

```text
http://localhost:5678
```

When n8n runs inside Docker and NestJS runs directly on Windows, use:

```text
http://host.docker.internal:3000
```

from n8n HTTP Request nodes.

Do not use `localhost:3000` inside the n8n container to access the Windows-hosted NestJS application.

### Importing the Workflow

To recreate the workflow from the repository:

1. Start your local n8n instance.
2. Open `http://localhost:5678`.
3. Select the option to import a workflow from a file.
4. Select `n8n/workflows/complaint-triage-workflow.json`.
5. Reconnect or configure the required credentials.
6. Verify the HTTP Request node URLs and authentication headers.
7. Save the workflow.
8. Execute it manually to verify the integration.

### Credentials and Configuration

The workflow requires:

- An OpenRouter API credential configured in n8n.
- The NestJS API key configured for HTTP Request authentication.
- Correct NestJS API URLs.

Use the `x-api-key` header for protected processing endpoints.

Credentials should be configured separately in each n8n environment. Do not commit credential secrets or API keys to this repository.

### Updating the Workflow

Whenever the n8n workflow changes:

1. Open the latest workflow in n8n.
2. Test the changes.
3. Export or download the updated workflow JSON.
4. Replace the existing file in `n8n/workflows/`.
5. Review the exported JSON for hardcoded secrets.
6. Commit the updated workflow to Git.

This keeps workflow changes version-controlled alongside backend changes.

### n8n Documentation

Additional setup and operational instructions are maintained in:

`n8n/README.md`

## 15. Processing Reliability

The system includes several mechanisms to protect against duplicate processing and incomplete operations.

### Atomic Claiming

Complaints are claimed using PostgreSQL row locking and `SKIP LOCKED`.

This allows multiple workers to claim eligible complaints without claiming the same record simultaneously.

### Claim Tokens

Every claim receives a unique token.

The processing-result and processing-failure endpoints validate the token before accepting updates.

Stale workers cannot submit results using an outdated claim token.

### Claim Lease

Claims have a configurable expiration time.

If a worker fails to complete processing before the lease expires, the complaint can become eligible for another attempt.

### Retry Policy

The maximum number of processing attempts is three.

- Attempts below three: complaint can return to `RECEIVED`.
- Third failed attempt: complaint becomes `FAILED`.

### Idempotency

Repeated submission of the same completed processing result is handled idempotently when the completed claim token and submitted analysis match.

Conflicting duplicate submissions are rejected.

## 16. Project Structure

The following illustrates the intended repository organization. Keep the actual NestJS module and directory names aligned with the implementation.

```text
complaint-triage-api/
│
├── n8n/
│   ├── workflows/
│   │   └── complaint-triage-workflow.json
│   │
│   └── README.md
│
├── prisma/
│   ├── migrations/
│   └── schema.prisma
│
├── src/
│   ├── common/
│   │   └── guards/
│   │
│   ├── complaints/
│   │
│   ├── processing/
│   │
│   ├── approvals/
│   │
│   ├── queues/
│   │
│   ├── prisma/
│   │
│   ├── app.module.ts
│   └── main.ts
│
├── test/
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── prisma.config.ts
└── README.md
```

### Important Repository Files

| File | Purpose |
|---|---|
| `README.md` | Main project documentation and setup instructions |
| `n8n/README.md` | n8n workflow setup and import instructions |
| `n8n/workflows/complaint-triage-workflow.json` | Exported n8n workflow |
| `prisma/schema.prisma` | Prisma database schema |
| `prisma/migrations/` | Database migration history |
| `.env.example` | Environment configuration template |
| `.gitignore` | Files excluded from version control |

## 17. Security Considerations

- Keep `.env` out of version control.
- Never expose the n8n API key in public repositories.
- Validate all external input using DTOs.
- Protect processing endpoints with API-key authentication.
- Do not expose internal claim tokens and lease details through ordinary complaint-detail responses.
- Keep database credentials private.
- Keep n8n credentials outside exported workflow files.
- Use HTTPS and a proper secret-management solution in production.
- Do not use the local development n8n configuration as a public deployment configuration.

## 18. Current Scope and Future Enhancements

### Implemented

- Complaint intake API.
- PostgreSQL persistence.
- AI complaint analysis through n8n.
- Priority-based queue routing.
- Atomic processing claims.
- Claim leases and retry handling.
- Processing failure management.
- Human approval for critical complaints.
- Approval and rejection handling.
- Complaint detail and queue listing APIs.
- API-key authentication for n8n.
- Exported n8n workflow maintained in the repository.

### Planned Enhancements

- Scheduled and automatic n8n workflow execution.
- More comprehensive n8n error-handling and monitoring.
- Improved processing observability and execution logs.
- Integration with Google Sheets and CSV complaint sources.
- Email and WhatsApp complaint ingestion.
- Integration with an actual logistics/dispatch system.
- Operational dashboard and reporting.
- Production-grade authentication and authorization for human reviewers.
- Automated tests for the complete complaint lifecycle.

---

## License

This project is currently developed as a learning and engineering practice project. Add an appropriate license before distributing it publicly.
