/** Review status and freshness have the same precedence in both overlay contracts. */
export function translationStatus(locale, candidate, sourceFingerprint) {
  if (locale === 'en') return 'canonical';
  if (!candidate) return 'missing';
  if (candidate.review_status === 'draft') return 'draft';
  return candidate.source_fingerprint === sourceFingerprint ? 'reviewed' : 'stale';
}

/** Each resolver selects its countable units and its own core publication fields. */
export function translationCoverage(units) {
  const coverage = { translated: 0, total: 0, missing: 0, draft: 0, stale: 0 };
  for (const { status } of units) {
    coverage.total++;
    if (status === 'reviewed') coverage.translated++;
    else if (status !== 'canonical') coverage[status]++;
  }
  return coverage;
}
