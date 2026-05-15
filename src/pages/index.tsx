import { useState } from "react";
import Head from "next/head";
import { TestReport } from "../lib/types";

const defaultUrl = "https://example.com";

export default function Home() {
  const [url, setUrl] = useState(defaultUrl);
  const [headless, setHeadless] = useState(true);
  const [includePdf, setIncludePdf] = useState(true);
  const [report, setReport] = useState<TestReport | null>(null);
  const [status, setStatus] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runTest = async () => {
    setLoading(true);
    setError(null);
    setStatus("Launching QA validation...");
    try {
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, headless, includePdf, viewports: ["desktop", "tablet", "mobile"], browserTypes: ["chromium", "firefox", "webkit"] }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Request failed");
      }
      const data = await response.json();
      setReport(data.report);
      setStatus("QA validation completed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setStatus("Failed to complete QA validation.");
    } finally {
      setLoading(false);
    }
  };

  const downloadArtifact = (content: string, name: string, type: string) => {
    const blob = new Blob([content], { type });
    const urlObject = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = urlObject;
    link.download = name;
    link.click();
    URL.revokeObjectURL(urlObject);
  };

  return (
    <>
      <Head>
        <title>Agentic QA Automation</title>
      </Head>
      <div className="container">
        <div style={{ marginBottom: 24 }}>
          <h1>Agentic QA Automation Tool</h1>
          <p>Enter any website URL to validate offer site quality, responsiveness, accessibility, and browser behavior automatically.</p>
        </div>

        <div className="card grid grid-2" style={{ marginBottom: 24 }}>
          <div className="input-group">
            <label htmlFor="url">Website URL</label>
            <input id="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" />
          </div>
          <div className="input-group">
            <label htmlFor="headless">Execution Mode</label>
            <select id="headless" value={headless ? "headless" : "headed"} onChange={(event) => setHeadless(event.target.value === "headless")}> 
              <option value="headless">Headless</option>
              <option value="headed">Headed</option>
            </select>
          </div>
          <div className="input-group">
            <label htmlFor="includePdf">Generate PDF Report</label>
            <select id="includePdf" value={includePdf ? "yes" : "no"} onChange={(event) => setIncludePdf(event.target.value === "yes")}> 
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
            <button className="primary" onClick={runTest} disabled={loading}>Run QA Scan</button>
            <button className="secondary" type="button" onClick={() => setReport(null)} disabled={loading}>Reset</button>
          </div>
        </div>

        {status && <div style={{ marginBottom: 16 }}>{loading ? <strong>{status}</strong> : <span>{status}</span>}</div>}
        {error && <div className="card" style={{ marginBottom: 24, borderLeft: "4px solid #dc2626" }}><strong>Error:</strong> {error}</div>}

        {report && (
          <div className="card">
            <h2>Summary Dashboard</h2>
            <div className="grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginBottom: 24 }}>
              <div className="card"><strong>Total checkpoints</strong><div>{report.summary.total}</div></div>
              <div className="card"><strong>Passed</strong><div style={{ color: "#16a34a" }}>{report.summary.passed}</div></div>
              <div className="card"><strong>Failed</strong><div style={{ color: "#dc2626" }}>{report.summary.failed}</div></div>
              <div className="card"><strong>Warnings</strong><div style={{ color: "#92400e" }}>{report.summary.warnings}</div></div>
            </div>
            <div style={{ marginBottom: 24 }}>
              <button className="primary" type="button" onClick={() => downloadArtifact(JSON.stringify(report, null, 2), "qa-report.json", "application/json")}>Download JSON</button>
              <button className="secondary" type="button" style={{ marginLeft: 12 }} onClick={() => downloadArtifact(report.artifacts.html || "", "qa-report.html", "text/html")}>Download HTML</button>
              {report.artifacts.pdf && (
                <a href={report.artifacts.pdf} target="_blank" rel="noreferrer">
                  <button className="secondary" type="button" style={{ marginLeft: 12 }}>Download PDF</button>
                </a>
              )}
            </div>
            <h3>Checkpoint Results</h3>
            <div className="grid" style={{ gap: 12 }}>
              {report.checkpoints.map((item) => (
                <div key={`${item.id}-${item.browser}-${item.viewport}-${item.title}`} className="card" style={{ padding: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <h4 style={{ margin: 0 }}>{item.title}</h4>
                    <span className={`status-pill status-${item.status.toLowerCase()}`}>{item.status}</span>
                  </div>
                  <div style={{ margin: "12px 0" }}><strong>{item.browser || "browser-independent"}</strong> • <em>{item.viewport || "viewport-independent"}</em></div>
                  <p>{item.details}</p>
                  {item.screenshots.length > 0 && (
                    <div className="screenshot-grid">
                      {item.screenshots.map((screenshot) => (
                        <div key={screenshot.path}>
                          <a href={screenshot.path} target="_blank" rel="noreferrer">
                            <img src={screenshot.path} alt={screenshot.name} />
                          </a>
                          <div style={{ marginTop: 8, fontSize: "0.85rem" }}>{screenshot.name}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 24 }}>
              <h3>Console Logs</h3>
              <pre>{report.logs.map((log) => `${log.timestamp} [${log.level.toUpperCase()}] ${log.message}`).join("\n")}</pre>
            </div>
            <div style={{ marginTop: 24 }}>
              <h3>Network Requests</h3>
              <pre>{report.network.map((entry) => `${entry.method} ${entry.url} ${entry.status || ""} ${entry.failureText || ""}`).join("\n")}</pre>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
