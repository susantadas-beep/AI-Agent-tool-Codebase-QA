export type ViewportPreset = "desktop" | "tablet" | "mobile";

export type CheckpointStatus = "PASS" | "FAIL" | "WARNING";

export interface ScreenshotReference {
  name: string;
  path: string;
  viewport?: ViewportPreset;
  browser?: string;
}

export interface LogEntry {
  level: "info" | "warn" | "error" | "debug";
  message: string;
  source?: string;
  timestamp: string;
}

export interface NetworkEntry {
  url: string;
  status?: number;
  method: string;
  type?: string;
  failureText?: string;
}

export interface CheckpointResult {
  id: string;
  title: string;
  status: CheckpointStatus;
  details: string;
  viewport?: ViewportPreset;
  browser?: string;
  screenshots: ScreenshotReference[];
}

export interface RunOptions {
  url: string;
  headless?: boolean;
  viewports?: ViewportPreset[];
  browserTypes?: Array<"chromium" | "firefox" | "webkit">;
  includePdf?: boolean;
}

export interface TestReport {
  url: string;
  startedAt: string;
  completedAt?: string;
  options: RunOptions;
  summary: {
    passed: number;
    failed: number;
    warnings: number;
    total: number;
  };
  checkpoints: CheckpointResult[];
  logs: LogEntry[];
  network: NetworkEntry[];
  artifacts: {
    html?: string;
    pdf?: string;
    json?: string;
  };
}
