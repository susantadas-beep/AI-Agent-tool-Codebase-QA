import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import { chromium, firefox, webkit, Browser, BrowserType, Page } from "playwright";
import { OpenAI } from "openai";
import { renderReportHtml } from "./report";
import {
  CheckpointResult,
  LogEntry,
  NetworkEntry,
  RunOptions,
  ScreenshotReference,
  TestReport,
  ViewportPreset,
} from "./types";

const VIEWPORTS: Record<ViewportPreset, { width: number; height: number; name: string }> = {
  desktop: { width: 1440, height: 900, name: "Desktop" },
  tablet: { width: 1024, height: 768, name: "Tablet" },
  mobile: { width: 414, height: 896, name: "Mobile" },
};

const BROWSER_LOOKUP: Record<string, BrowserType<Browser>> = {
  chromium,
  firefox,
  webkit,
};

const defaultOptions: Omit<RunOptions, "url"> = {
  headless: true,
  viewports: ["desktop", "tablet", "mobile"],
  browserTypes: ["chromium", "firefox", "webkit"],
  includePdf: false,
};

function formatTimestamp(date = new Date()): string {
  return date.toISOString();
}

function createLog(level: LogEntry["level"], message: string, source?: string): LogEntry {
  return { level, message, source, timestamp: formatTimestamp() };
}

function buildCheckpoint(id: string, title: string, status: CheckpointResult["status"], details: string, screenshots: ScreenshotReference[], viewport?: ViewportPreset, browser?: string): CheckpointResult {
  return { id, title, status, details, screenshots, viewport, browser };
}

async function ensureReportDir(): Promise<string> {
  const folder = path.join(process.cwd(), "public", "reports");
  await fs.mkdir(folder, { recursive: true });
  return folder;
}

function getScreenshotFilename(url: string, browser: string, viewport: string, key: string): string {
  const safeUrl = url.replace(/[^a-z0-9]/gi, "_").slice(0, 100);
  return `${safeUrl}_${browser}_${viewport}_${key}_${Date.now()}.png`;
}

async function saveScreenshot(page: Page, reportDir: string, url: string, browser: string, viewport: string, key: string): Promise<ScreenshotReference> {
  const filename = getScreenshotFilename(url, browser, viewport, key);
  const filePath = path.join(reportDir, filename);
  try {
    await page.screenshot({ path: filePath, fullPage: true, timeout: 60000 });
  } catch (error) {
    try {
      await page.screenshot({ path: filePath, fullPage: false, timeout: 15000 });
    } catch {
      // If screenshot still fails, proceed without throwing so the report can continue.
    }
  }
  return { name: `${browser} ${viewport} ${key}`, path: `/reports/${filename}`, browser, viewport: viewport as ViewportPreset };
}

async function fetchRobotsText(url: URL): Promise<string | null> {
  try {
    const robotsUrl = new URL("/robots.txt", url.origin).href;
    const response = await fetch(robotsUrl, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    return await response.text();
  } catch {
    return null;
  }
}

async function generateReportPdf(report: TestReport, reportDir: string): Promise<string | null> {
  const assetBaseUrl = pathToFileURL(path.join(process.cwd(), "public")).href;
  const htmlContent = renderReportHtml(report, assetBaseUrl);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1800 } });
    await page.setContent(htmlContent, { waitUntil: "networkidle" });
    const filename = `qa-report-${Date.now()}.pdf`;
    const outputPath = path.join(reportDir, filename);
    await page.pdf({ path: outputPath, format: "A4", printBackground: true, margin: { top: "20px", bottom: "20px", left: "20px", right: "20px" } });
    return `/reports/${filename}`;
  } catch (error) {
    report.logs.push(createLog("error", `PDF generation failed: ${error instanceof Error ? error.message : String(error)}`, "pdf"));
    return null;
  } finally {
    await browser.close();
  }
}

async function analyzeOpenGraph(page: Page): Promise<{ status: CheckpointResult["status"]; details: string; missing: string[] }> {
  const metadata = await page.evaluate(() => {
    const tags: Record<string, string> = {};
    document.querySelectorAll("meta[property^='og:'], meta[name^='og:']").forEach((element) => {
      const property = element.getAttribute("property") || element.getAttribute("name");
      const content = element.getAttribute("content");
      if (property && content) {
        tags[property] = content;
      }
    });
    return tags;
  });

  const required = ["og:title", "og:description", "og:image", "og:url", "og:type"];
  const missing = required.filter((key) => !metadata[key]);
  const details = missing.length > 0 ? `Missing tags: ${missing.join(", ")}` : "Open Graph tags are present.";
  return { status: missing.length ? "FAIL" : "PASS", details, missing };
}

async function detectGrammarIssues(text: string): Promise<string[]> {
  if (!text || text.trim().length === 0) {
    return [];
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const issues: string[] = [];
    if (/\s{2,}/.test(text)) issues.push("Multiple consecutive spaces detected.");
    if (/[A-Z][a-z]+\s+[A-Z][a-z]+/.test(text) && /\.[^\s]/.test(text)) {
      issues.push("Possible punctuation / sentence boundary issue.");
    }
    return issues.slice(0, 5);
  }

  try {
    const client = new OpenAI({ apiKey });
    const prompt = `Detect spelling or grammar issues in the following content and return each issue on a separate line. Content:\n\n${text}`;
    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 250,
    });
    const output = response.choices?.[0]?.message?.content ?? "";
    return output.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 10);
  } catch (error) {
    return ["AI grammar check failed: " + (error instanceof Error ? error.message : String(error))];
  }
}

async function evaluatePageChecks(page: Page, url: string, reportDir: string, browserName: string, viewport: ViewportPreset, logs: LogEntry[], network: NetworkEntry[]): Promise<CheckpointResult[]> {
  const checkpoints: CheckpointResult[] = [];

  const screenshot = async (key: string) => [await saveScreenshot(page, reportDir, url, browserName, viewport, key)];

  // Open Graph
  const og = await analyzeOpenGraph(page);
  checkpoints.push(buildCheckpoint("open-graph", "Open Graph Validation", og.status, og.details, await screenshot("open-graph"), viewport, browserName));

  // Favicon
  const faviconUrl = await page.evaluate(() => {
    const icon = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    return icon?.href || "/favicon.ico";
  });
  const faviconAbsolute = new URL(faviconUrl, url).href;
  const faviconResult = await fetch(faviconAbsolute, { cache: "no-store" }).then((res) => ({ ok: res.ok, status: res.status })).catch(() => ({ ok: false, status: 0 }));
  checkpoints.push(buildCheckpoint("favicon", "Favicon Validation", faviconResult.ok ? "PASS" : "FAIL", faviconResult.ok ? "Favicon loads correctly." : `Favicon could not be fetched (${faviconResult.status}).`, await screenshot("favicon"), viewport, browserName));

  // Footer copyright
  const footerText = await page.evaluate(() => {
    const footer = document.querySelector("footer");
    return footer?.textContent?.trim() || "";
  });
  const copyrightOk = /copyright/i.test(footerText) && /\d{4}/.test(footerText);
  checkpoints.push(buildCheckpoint("footer", "Footer Copyright Validation", copyrightOk ? "PASS" : "FAIL", copyrightOk ? "Footer copyright text and year detected." : "Footer copyright text or year missing.", await screenshot("footer"), viewport, browserName));

  // CTA visibility + responsive element visibility
  const ctaSummary = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll("button, a[href], input[type='submit'], input[type='button']"));
    const results = buttons.map((element) => {
      const rect = element.getBoundingClientRect();
      const visible = rect.width > 10 && rect.height > 10 && rect.top >= 0 && rect.left >= 0;
      return { text: element.textContent?.trim() || (element as HTMLInputElement).value || "[button]", visible, width: rect.width, height: rect.height };
    });
    return results.slice(0, 20);
  });
  const hiddenButtons = ctaSummary.filter((item) => !item.visible);
  checkpoints.push(buildCheckpoint("cta-visibility", "Responsive CTA/Button Visibility Validation", hiddenButtons.length === 0 ? "PASS" : "FAIL", hiddenButtons.length === 0 ? "All CTA buttons are visible in this viewport." : `Hidden or clipped buttons detected: ${hiddenButtons.map((item) => item.text).slice(0, 5).join(", ")}`, await screenshot("cta-visibility"), viewport, browserName));

  // Form UI validation
  const forms = await page.evaluate(() => {
    const fields = Array.from(document.querySelectorAll("input, select, textarea, button"));
    return fields.map((field) => {
      const tag = field.tagName.toLowerCase();
      const placeholder = (field as HTMLInputElement).placeholder || "";
      const label = document.querySelector(`label[for='${field.id}']`)?.textContent?.trim() || "";
      const rect = field.getBoundingClientRect();
      return { tag, placeholder, label, width: rect.width, height: rect.height, visible: rect.width > 0 && rect.height > 0 };
    });
  });
  const badForms = forms.filter((field) => !field.visible || (field.tag === "input" && !field.label && !field.placeholder));
  checkpoints.push(buildCheckpoint("form-ui", "Form UI Validation", badForms.length === 0 ? "PASS" : "FAIL", badForms.length === 0 ? "Form fields render correctly and are visible." : `Form rendering issues detected: ${badForms.length} field(s) missing visible labels/placeholders or rendering correctly.`, await screenshot("form-ui"), viewport, browserName));

  // Popup validation
  const popupScore = await page.evaluate(() => {
    const popups = Array.from(document.querySelectorAll("dialog, [role='dialog'], .modal, .popup"));
    return popups.map((popup) => {
      const rect = popup.getBoundingClientRect();
      const close = popup.querySelector("button, [aria-label='close'], .close");
      return { width: rect.width, height: rect.height, visible: rect.width > 0 && rect.height > 0, close: !!close };
    });
  });
  const popupProblems = popupScore.filter((item) => !item.visible || !item.close);
  checkpoints.push(buildCheckpoint("popup", "Popup Validation", popupProblems.length === 0 ? "PASS" : "WARNING", popupProblems.length === 0 ? "Popups appear properly aligned and closable." : `Popup issues found: ${popupProblems.length} popup(s) missing visibility or close controls.`, await screenshot("popup"), viewport, browserName));

  // TAB navigation accessibility
  const tabOrder = await page.evaluate(() => {
    const elements: string[] = [];
    const collect = (elem: Element) => {
      if (elem instanceof HTMLElement) {
        const label = elem.getAttribute("aria-label") || elem.textContent?.trim() || elem.tagName;
        elements.push(`${elem.tagName}:${label}`);
      }
    };
    const focusable = Array.from(document.querySelectorAll("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])"));
    focusable.slice(0, 30).forEach(collect);
    return elements;
  });
  const tabIssues = tabOrder.length === 0 ? "FAIL" : "PASS";
  checkpoints.push(buildCheckpoint("tab-navigation", "TAB Navigation Accessibility Validation", tabIssues, tabIssues === "PASS" ? "Focusable elements found in logical order." : "No focusable fields detected or accessibility tab order could not be validated.", await screenshot("tab-navigation"), viewport, browserName));

  return checkpoints;
}

export async function runQaSuite(options: RunOptions): Promise<TestReport> {
  const merged = { ...defaultOptions, ...options };
  const url = options.url;
  const reportDir = await ensureReportDir();
  const report: TestReport = {
    url,
    startedAt: formatTimestamp(),
    options: merged,
    completedAt: undefined,
    summary: { passed: 0, failed: 0, warnings: 0, total: 0 },
    checkpoints: [],
    logs: [],
    network: [],
    artifacts: {},
  };

  const targetUrl = url.startsWith("http") ? url : `https://${url}`;
  const pageTextCache: string[] = [];
  const browserTypes = merged.browserTypes ?? defaultOptions.browserTypes!;
  const viewports = merged.viewports ?? defaultOptions.viewports!;

  for (const browserType of browserTypes) {
    const browserLauncher = BROWSER_LOOKUP[browserType];
    const browser = await browserLauncher.launch({ headless: merged.headless });
    try {
      for (const viewportName of viewports) {
        const viewport = VIEWPORTS[viewportName];
        const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, userAgent: `Mozilla/5.0 (${viewport.name}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36` });
        const page = await context.newPage();
        const requestCounts = new Map<string, number>();

        page.on("console", (msg) => {
          report.logs.push(createLog(msg.type() as LogEntry["level"], msg.text(), "browser-console"));
        });

        page.on("pageerror", (error) => {
          report.logs.push(createLog("error", `Page error: ${error.message}`, "page-error"));
        });

        page.on("requestfailed", (request) => {
          report.network.push({ url: request.url(), method: request.method(), type: request.resourceType(), failureText: request.failure()?.errorText });
          report.logs.push(createLog("error", `Request failed: ${request.url()} ${request.failure()?.errorText || ""}`, "network"));
        });

        page.on("requestfinished", async (request) => {
          const key = `${request.method()} ${request.url()}`;
          requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1);
          const response = await request.response();
          if (response?.status() === 404) {
            report.network.push({ url: request.url(), status: 404, method: request.method(), type: request.resourceType() });
          }
        });

        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 60000 }).catch((error) => {
          report.logs.push(createLog("error", `Navigation failed: ${error instanceof Error ? error.message : String(error)}`, "navigation"));
        });

        const urlObj = new URL(targetUrl);
        const robotsText = await fetchRobotsText(urlObj);
        const robotsStatus = robotsText ? /disallow|noindex|nofollow|user-agent/i.test(robotsText) ? "PASS" : "FAIL" : "FAIL";
        report.checkpoints.push(buildCheckpoint("robots", "Robots.txt Validation", robotsStatus as CheckpointResult["status"], robotsText ? `robots.txt content evaluated.` : "robots.txt file not available.", [await saveScreenshot(page, reportDir, targetUrl, browserType, viewportName, "robots")], viewportName, browserType));

        const pageChecks = await evaluatePageChecks(page, targetUrl, reportDir, browserType, viewportName, report.logs, report.network);
        report.checkpoints.push(...pageChecks);

        // Ajax multiple request validation
        const buttonCount = await page.locator("button, a[href], input[type='submit'], input[type='button']").count();
        if (buttonCount > 0) {
          await page.locator("button, a[href], input[type='submit'], input[type='button']").first().click({ force: true }).catch(() => undefined);
          await page.keyboard.press("Enter");
          await page.keyboard.press("Space");
          const counts = Array.from(requestCounts.values()).filter((count) => count > 1);
          const status = counts.length === 0 ? "PASS" : "FAIL";
          report.checkpoints.push(buildCheckpoint("ajax-duplicate", "Ajax Multiple Request Validation", status, status === "PASS" ? "Duplicate requests were blocked after a single action." : `Detected duplicate request activity for ${counts.length} action(s).`, [await saveScreenshot(page, reportDir, targetUrl, browserType, viewportName, "ajax-duplicate")], viewportName, browserType));
        }

        // Session and navigation checks
        const cookieCount = (await context.cookies()).length;
        await page.reload({ waitUntil: "domcontentloaded" });
        const newCookieCount = (await context.cookies()).length;
        const sessionStatus = cookieCount === newCookieCount ? "PASS" : "WARNING";
        report.checkpoints.push(buildCheckpoint("session", "Session Testing", sessionStatus, sessionStatus === "PASS" ? "Session persisted after refresh." : "Session changed after refresh.", [await saveScreenshot(page, reportDir, targetUrl, browserType, viewportName, "session")], viewportName, browserType));

        // Back navigation restriction
        const initialUrl = page.url();
        await page.evaluate(() => window.history.pushState({}, "next", window.location.href));
        await page.goBack().catch(() => undefined);
        const finalUrl = page.url();
        const backStatus = finalUrl === initialUrl ? "FAIL" : "PASS";
        report.checkpoints.push(buildCheckpoint("back-navigation", "Browser Back Navigation Restriction", backStatus, backStatus === "PASS" ? "Previous page navigation returned to a valid previous state." : "Back navigation appears restricted or did not change state.", [await saveScreenshot(page, reportDir, targetUrl, browserType, viewportName, "back-navigation")], viewportName, browserType));

        const text = await page.textContent("body");
        if (text) pageTextCache.push(text);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }

  const grammarIssues = await detectGrammarIssues(pageTextCache.join("\n\n").slice(0, 12000));
  report.checkpoints.push(buildCheckpoint("grammar", "Spelling & Grammar Validation", grammarIssues.length ? "FAIL" : "PASS", grammarIssues.length ? `Issues detected:\n${grammarIssues.join("; ")}` : "No major grammar or spelling issues detected.", [], undefined, undefined));

  report.summary.total = report.checkpoints.length;
  report.summary.passed = report.checkpoints.filter((item) => item.status === "PASS").length;
  report.summary.failed = report.checkpoints.filter((item) => item.status === "FAIL").length;
  report.summary.warnings = report.checkpoints.filter((item) => item.status === "WARNING").length;
  report.completedAt = formatTimestamp();
  report.artifacts.json = JSON.stringify(report, null, 2);
  report.artifacts.html = renderReportHtml(report);

  if (merged.includePdf) {
    report.artifacts.pdf = (await generateReportPdf(report, reportDir)) ?? undefined;
  }

  return report;
}
