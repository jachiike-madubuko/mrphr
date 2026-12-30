# Resume Morpher

Private workbench for tailoring Jachiike Madubuko's master resume to a job description.

- Master resume lives on `main`.
- Role branches use kind `general` and are named `resume/role_{role}`. Older `resume/general_{role}` names still load.
- Job branches are named `resume/{company}_{role}_{YYYYMMDD}` and may parent to master or to a role.
- A job under a role can propose edits up, and can pull later role commits until the packet is applied.
- Deterministic lint and critic run with no API key.
- Gemini writer/critic loop runs when `GEMINI_API_KEY` is set.
- Persistent storage is Neon Postgres. Paste the pooled connection string from the Neon console Connect button into `RESUME_MORPHER_DATABASE_URL`. The app also reads a Neon `DATABASE_URL` when one is present. If neither is set, the app uses an in-memory store seeded with the master and the Kimpton example.
- Each job branch has an application stage: `saved`, `packet_ready`, `applied`, `interview`, `offer`, or `closed`.
- Schema notes for the Job Hunter bot are in `SCHEMA.md`.

```bash
npm install
npm run dev
```
