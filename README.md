# Rescue Mesh

AI-Powered Multi-Disaster Assessment, Emergency Rescue and Hospital Coordination Platform.

> **Important Notice**: Demonstration records, map pins, hospital registries, and telemetry adapters labelled `DEMO DATA` are simulated for evaluation only. Rescue Mesh supports assessment and coordination and does not replace official emergency services (such as **112** in India).

## Setup & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables** (copy `.env.example` or use Settings > Secrets):
   - `GEMINI_API_KEY`: Server-side Gemini API key for multimodal image detection and reasoning.
   - `ADMIN_PASSCODE` *(optional)*: Server-side administrator passcode override (if unset, use the in-app First-Run Admin Claim form in **Settings**).
   - `SESSION_SECRET` *(optional)*: HMAC signing secret for Bearer tokens.
3. **Start development server (Express + Vite on port 3000)**:
   ```bash
   npm run dev
   ```
4. **Build and run production server**:
   ```bash
   npm run build
   npm start
   ```

## Seven-Agent Architecture (`server/agents.ts`)

1. **Data Validation Agent**: Checks timestamps, missing fields, spatial duplicates (`<150m` via Turf.js), and coordinate quality.
2. **AI Image and Video Detection Agent**: Analyses JPG/PNG imagery and extracted MP4 frames via `gemini-4-hydrogen`, returning normalized bounding boxes (`[ymin, xmin, ymax, xmax]`). Persons detected are never classified as confirmed victims.
3. **Damage Assessment Agent**: Categorises visible building/road damage (`low`, `moderate`, `severe`, `requires_manual_assessment`) with visual evidence and explicit uncertainty notes. Never certifies structural safety.
4. **Geospatial Intelligence Agent**: Computes GeoJSON impact buffers, blocked road checks, and geodesic distances using `@turf/turf`.
5. **Victim Prioritisation Agent**: Combines SOS reports and imagery cues to assign `Critical | High | Medium | Low | Requires verification` with explicit explanations.
6. **Rescue Planning Agent**: Recommends candidate teams, resources, and unverified candidate routes, gated behind mandatory Human Coordinator Approval.
7. **Emergency Hospital Intelligence Agent**: Ranks nearby hospitals, flags unverified live availability explicitly as `"Availability not verified"`, and tracks the 7-stage medical transfer workflow.

## Connecting Real External Services

- **Satellite & Drone Ingestion**: Point authenticated UAV/satellite webhooks to `POST /api/media/upload` with calibrated GNSS and camera orientation metadata.
- **Hospital HMI / FHIR Feeds**: Replace the `DEMO DATA` hospital rows in `server/db.ts` with scheduled server polling that updates `bed_availability`, `ambulance_availability`, `availability_source`, and `last_updated`.
- **PostgreSQL / PostGIS Upgrade**: Swap `better-sqlite3` queries in `server/db.ts` for parameterized `pg` queries with PostGIS `GEOMETRY` columns for large-scale regional deployments.
