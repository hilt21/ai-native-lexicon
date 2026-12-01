export const manualChecks = ['screen-reader', 'browser-400-percent', 'real-device-selects', 'linkedin-preview', 'x-preview', 'social-cache-refresh'];

export function unverifiedManualChecks() {
  return manualChecks.map((id) => ({ id, status: 'unverified' }));
}

export function markdownReport(report) {
  const pageRisks = new Map();
  for (const page of report.pages) for (const risk of page.risks ?? []) {
    if (!pageRisks.has(risk)) pageRisks.set(risk, new Set());
    pageRisks.get(risk).add(page.url);
  }
  const riskSummary = [...pageRisks].map(([risk, urls]) =>
    `### ${risk}\n\nAffected pages: ${urls.size}\n\n${[...urls].sort().map((url) => `- ${url}`).join('\n')}`
  ).join('\n\n') || 'None observed in the checked pages.';
  return `# Online verification\n\nTarget: ${report.target}\n\nSource: ${report.source?.commit ?? 'unknown'}; dirty: ${report.source?.dirty ?? 'unknown'}. Deployed revision is not proven by source checkout.\n\nHTTP/HTML: **${report.automatedStatus}**; browser smoke: **${report.browser.status}**; overall acceptance: **${report.overallAcceptance}**.\n\nPages: ${report.pages.length}; discovered assets: ${report.assets.length}; failures: ${report.failures.length}.\n\n## Translation inventory\n\n| Collection | Records | Core translated | Reviewed/current units | Missing | Draft | Stale |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |\n${Object.entries(report.coverage?.collections ?? {}).map(([kind, c]) => `| ${kind} | ${c.records} | ${c.coreTranslated} | ${c.translated}/${c.total} | ${c.missing} | ${c.draft} | ${c.stale} |`).join('\n')}\n\nSkill Maps use shared English canonical and retained Chinese prose projections; per-map coverage and annotations are in report.json.\n\n## Failures\n\n${report.failures.map((f) => `- ${f.url}: ${f.message}`).join('\n') || 'None in the stated automated scope.'}\n\n## Page risks\n\n${riskSummary}\n\n## Manual acceptance\n\n${report.manual.map((m) => `- ${m.id}: ${m.status}`).join('\n')}\n\nSee the manual checklist. No automated result proves a screen-reader session, actual 400% browser zoom or social platform cache refresh.\n\n## Limits\n\n${report.risks.map((r) => `- ${r}`).join('\n')}\n- Page risks above are observations, not failed checks or completed platform acceptance; raw metadata remains in report.json.\n- CSS URL references and observed HTML assets are checked; this is not an exhaustive JavaScript dependency crawler.\n- JSON includes timestamps, headers, redirects and per-record coverage.\n`;
}
