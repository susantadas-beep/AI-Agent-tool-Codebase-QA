import type { NextApiRequest, NextApiResponse } from "next";
import { runQaSuite } from "../../lib/qaRunner";
import { renderReportHtml } from "../../lib/report";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { url, headless = true, viewports, browserTypes, includePdf = false } = req.body;
  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "A valid url is required" });
  }

  try {
    const report = await runQaSuite({ url, headless, viewports, browserTypes, includePdf });
    report.artifacts.html = renderReportHtml(report);
    return res.status(200).json({ report });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return res.status(500).json({ error: message });
  }
}
