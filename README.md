# BIZORA: GITHUB README

Act as a senior technical writer, open-source maintainer and visual designer.

## TASK
Create a professional, visually attractive README.md for the GitHub repository of **Bizora**, an AI-powered business management platform.
Tagline: "Your Business. Your Intelligence. Your Growth."
Sub-line: "One platform. Every operation. Smarter decisions."

## RULES
- Inspect the repository first: package.json, folder structure, routes and pages, Supabase migrations, environment example file, existing docs. Base everything on what actually exists.
- Do not invent features, metrics, users, awards or screenshots. Do not claim a feature is available unless it exists in the code.
- Every feature must have an honest status: Available, In progress, or Planned. Derive the status from the codebase and migrations, not from assumptions.
- Never include secrets, real keys, real URLs of private projects, or real business data. Use placeholder values and point to .env.example.
- Do not modify any source code, config or existing files other than README.md. If you add images or assets, put them only in a new docs/assets/ folder.
- If a README already exists, show me a short summary of what you will keep or replace before overwriting it.
- Use the name "Bizora" everywhere (not "BizMate").

## GITHUB RENDERING CONSTRAINTS
GitHub strips CSS, JavaScript and iframes. Use only GitHub-supported Markdown and basic HTML (div/p/img/picture/details/summary/table, align attributes). Do not rely on custom fonts or colours in text. Test that it renders correctly: no raw HTML tags visible as text. Provide dark and light mode variants of any logo or banner using <picture> with prefers-color-scheme sources. Add alt text to every image. All internal anchor links must match real headings.

## STRUCTURE (in this order)
1. **Hero section** (centred): logo or banner image (create a simple SVG banner at docs/assets/ if none exists, using the Bizora name and tagline), tagline, one-line description, badges (shields.io: status, license, React, TypeScript, Supabase, Tailwind or CSS used, Gemini, PRs welcome; only for technologies actually used), and a quick-links row (Features, Tech Stack, Roadmap, Getting Started).
2. **Overview**: what Bizora is, who it is for (small and medium business owners such as retail, wholesale, restaurant, manufacturing, e-commerce, service and freelancing businesses), and the problem it solves. Mention India-first defaults (INR, configurable GST) only if implemented.
3. **Screenshots / Demo**: a table or gallery with placeholders for dashboard, products and inventory, sales and invoices, and reports, both light and dark themes. Use clearly marked placeholder image paths (docs/assets/screenshots/...) and a short note telling me which screenshots to capture. Do not use fake or mock images.
4. **Features**: grouped table or collapsible sections with status badges:
   - Authentication and multi-business accounts
   - Dashboard and business switching
   - Products, services, categories and inventory
   - Sales, purchases, customers, suppliers, payments and invoices
   - Expenses, employees, finance and reports
   - Intelligence features: Business Health Score, Daily Briefing, Smart Expense Detective, Business Memory, Inventory Intelligence, Business Goals
   - Bizora AI assistant, What-If Simulator, voice assistant, alerts
   Each row: feature, one-line description, status.
5. **How the AI works** (short, honest): AI answers come from the owner's real records through validated server-side functions, no arbitrary SQL, keys stay on the server, read-only by default, changes require confirmation. Describe only what is implemented or clearly mark it as planned.
6. **Tech Stack**: table of frontend, backend, database, auth, storage, AI, charts, testing, with the actual versions found in package.json.
7. **Architecture**: a simple Mermaid diagram (GitHub renders Mermaid) showing client, server/API, Supabase (Postgres, Auth, Storage, RLS) and the Gemini integration. Add a short note on the security model: Row Level Security, per-business data isolation, server-side secrets, append-only financial records where applicable.
8. **Getting Started**: prerequisites, clone, install, environment variables (a table of names and purposes, no values), Supabase setup and migrations, run dev server, build, run tests. Verify every command against package.json scripts and the real migration process.
9. **Project Structure**: a trimmed folder tree with one-line explanations, generated from the real repo.
10. **Roadmap**: a checklist by phase (Phase 1 to 7 as in the project plan), ticked only for completed and tested phases, with unticked items labelled in progress or planned.
11. **Testing and Quality**: how to run tests, what is covered (financial calculations, RLS), only if they exist.
12. **Security**: how to report vulnerabilities (SECURITY.md or contact placeholder), and a reminder never to commit .env files.
13. **Contributing**: short guidelines, branch and commit style, and how to open issues and PRs.
14. **License**: use the license file in the repo; if none exists, ask me which license to use instead of choosing one.
15. **Footer**: a centred closing line with the tagline and an optional "Built with ❤️ in India" only if I confirm it.

## STYLE
- Clean, confident, scannable: short paragraphs, tables, emoji used sparingly as section markers (consistent set), no walls of text.
- Plain, professional English. No marketing exaggeration such as "revolutionary" or "best-in-class", and no unverifiable claims.
- Consistent heading levels and a table of contents only if the README is long enough to need one.
- Badge colours consistent with the app's accent colours if they can be found in the project's theme.

## CHECKS BEFORE FINISHING
- Every feature status matches the code.
- Every command and script name exists.
- All links and anchors resolve; no placeholder text like "TODO" or "lorem ipsum" left except the clearly marked screenshot placeholders.
- No secrets or private URLs present.
- Preview rendering reviewed in GitHub-flavoured Markdown, light and dark.

## REPORT AT THE END
- Files created or changed (should be README.md plus any files under docs/assets/)
- Items I must supply: screenshots, license choice, contact email, live demo link (if any)
- Features marked In progress or Planned, and why
- Anything in the repo you could not verify
