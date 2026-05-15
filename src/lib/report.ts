import { TestReport } from "./types";

export function renderReportHtml(report: TestReport, assetBaseUrl = ""): string {
  const rows = report.checkpoints
    .map((checkpoint) => {
      const statusColor = checkpoint.status === "PASS" ? "#16a34a" : checkpoint.status === "FAIL" ? "#dc2626" : "#d97706";
      const screenshotLinks = checkpoint.screenshots
        .map((screenshot) => {
          const href = assetBaseUrl ? `${assetBaseUrl}${screenshot.path}` : screenshot.path;
          return `<li><a href="${href}" target="_blank">${screenshot.name}</a></li>`;
        })
        .join("");
      return `
        <tr>
          <td>${checkpoint.title}</td>
          <td style="color:${statusColor};font-weight:bold">${checkpoint.status}</td>
          <td>${checkpoint.details}</td>
          <td>${checkpoint.browser || "all"}</td>
          <td>${checkpoint.viewport || "all"}</td>
          <td><ul>${screenshotLinks}</ul></td>
        </tr>`;
    })
    .join("\n");

  return `
    <!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8" />
      <title>Agentic QA Report</title>
      <style>
        body { font-family: Inter, system-ui, sans-serif; margin: 0; padding: 24px; background: #f7f7fb; color: #111827; }
        h1, h2 { margin: 0 0 12px; }
        .summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 24px; }
        .card { background: white; border-radius: 16px; box-shadow: 0 1px 6px rgba(15,23,42,.08); padding: 18px; }
        table { width: 100%; border-collapse: collapse; margin-top: 18px; }
        th, td { text-align: left; padding: 12px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
        th { background: #111827; color: white; }
        a { color: #2563eb; }
        pre { background: #111827; color: #f8fafc; padding: 12px; border-radius: 12px; overflow-x: auto; }
      </style>
    </head>
    <body>
      <h1>Agentic QA Validation Report</h1>
      <p>URL: <strong>${report.url}</strong></p>
      <p>Started: ${report.startedAt}</p>
      <p>Completed: ${report.completedAt || "pending"}</p>
      <div class="summary">
        <div class="card"><strong>Total checkpoints</strong><div>${report.summary.total}</div></div>
        <div class="card"><strong>Passed</strong><div style="color:#16a34a">${report.summary.passed}</div></div>
        <div class="card"><strong>Failed</strong><div style="color:#dc2626">${report.summary.failed}</div></div>
        <div class="card"><strong>Warnings</strong><div style="color:#d97706">${report.summary.warnings}</div></div>
      </div>
      <h2>Checkpoint details</h2>
      <table>
        <thead>
          <tr><th>Checkpoint</th><th>Status</th><th>Details</th><th>Browser</th><th>Viewport</th><th>Screenshots</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <h2>Logs</h2>
      <pre>${report.logs.map((log) => `${log.timestamp} [${log.level.toUpperCase()}] ${log.message}`).join("\n")}</pre>
      <h2>Network events</h2>
      <pre>${report.network.map((entry) => `${entry.method} ${entry.url} ${entry.status || "-"} ${entry.failureText || ""}`).join("\n")}</pre>
    </body>
    </html>
  `;
}

export function buildReportJson(report: TestReport): string {
  return JSON.stringify(report, null, 2);
}
