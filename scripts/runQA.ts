import { runQaSuite } from "../src/lib/qaRunner";

async function main() {
  const url = process.argv[2];
  if (!url) {
    console.error("Usage: npm run qa -- <url>");
    process.exit(1);
  }

  const report = await runQaSuite({ url, headless: true, includePdf: false });
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
