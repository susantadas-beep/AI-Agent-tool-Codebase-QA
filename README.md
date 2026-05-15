# Agentic QA Automation Tool

A browser automation QA tool built with Next.js, Playwright, and OpenAI. It validates websites across multiple checkpoints, captures screenshots, collects logs and network details, and generates structured HTML/JSON/PDF reports.

## Features

- Accepts any website URL as input
- Runs automated page analysis across desktop, tablet, and mobile viewports
- Executes defined QA checkpoints including:
  - `robots.txt` validation
  - Open Graph metadata validation
  - JavaScript console error and uncaught exception checks
  - AJAX duplicate request validation
  - Session persistence and refresh behavior
  - Browser back navigation validation
  - Responsive CTA/button visibility
  - TAB navigation accessibility
  - Form UI validation
  - Spelling and grammar validation
  - Popup validation
  - Favicon and footer validation
  - Responsiveness and layout checks
- Captures screenshots for PASS/FAIL checkpoints
- Stores console and network logs
- Generates downloadable JSON, HTML, and PDF reports
- Supports headless and headed execution modes

## Tech Stack

- Frontend: Next.js + React
- Backend automation: Playwright
- AI layer: OpenAI (optional, used for grammar detection)
- Reporting: Custom HTML dashboard and PDF export

## Project Structure

- `package.json` - project scripts and dependencies
- `tsconfig.json` - TypeScript configuration
- `src/pages/index.tsx` - frontend QA input and dashboard UI
- `src/pages/api/run.ts` - API endpoint to trigger QA runs
- `src/lib/qaRunner.ts` - Playwright orchestration and checkpoint execution
- `src/lib/report.ts` - report rendering helpers
- `src/lib/types.ts` - shared types for report data
- `src/styles/globals.css` - global styling for the app
- `scripts/runQA.ts` - CLI helper to run QA from the terminal
- `public/reports/` - output directory for generated screenshots and report artifacts

## Setup

1. Clone or copy the project into a workspace.
2. Install dependencies:

```bash
npm install
```

3. Install Playwright browser binaries:

```bash
npx playwright install
```

4. (Optional) Set your OpenAI API key if you want AI grammar validation:

```bash
setx OPENAI_API_KEY "your_api_key_here"
```

## Run the App

Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser, enter a URL, and click `Run QA Scan`.

## Run from CLI

```bash
npm run qa -- https://example.com
```

## Notes

- If `page.screenshot()` times out, the tool will retry with a non-full-page screenshot.
- PDF generation is optional and can be enabled from the UI or API payload.
- The tool is designed as a starting point and can be extended with extra AI-based checks, accessibility audits, or additional browser interactions.

## Troubleshooting

- If Playwright cannot launch browsers, ensure browser binaries are installed with:

```bash
npx playwright install
```

- If you encounter slow screenshot capture or image load issues, retry the scan with `Headed` mode or increase browser timeout settings in `src/lib/qaRunner.ts`.

## License

This project is provided as-is for internal QA automation and experimentation.
