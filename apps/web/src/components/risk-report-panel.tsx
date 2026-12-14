import type { TokenResearchResponse } from "@terps/schemas/tokens";

type RiskReport = Extract<TokenResearchResponse, { readonly kind: "token" }>["risk"];

function formatMetricValue(value: number | boolean | null, unit: string): string {
  if (value === null) return "Unavailable";
  if (typeof value === "boolean") return value ? "Active" : "Inactive";
  if (unit === "USD") {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 2,
    }).format(value);
  }
  if (unit === "%") return `${value.toFixed(2)}%`;
  if (unit === "hours") return `${value.toFixed(1)} h`;
  if (unit === "days") return `${value.toFixed(1)} d`;
  if (unit === "ratio") return `${value.toFixed(2)}×`;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function riskBandLabel(band: RiskReport["band"]): string {
  return band.toUpperCase();
}

export function RiskReportPanel({ report }: { readonly report: RiskReport }): React.JSX.Element {
  const scoredCount = report.metrics.filter((metric) => metric.status === "scored").length;

  return (
    <section className="risk-report" aria-labelledby="risk-report-title">
      <div className="risk-report-heading">
        <div>
          <p className="eyebrow">DETERMINISTIC RISK · v{report.algorithmVersion}</p>
          <h4 id="risk-report-title">Risk assessment</h4>
          <p className="risk-report-summary">
            Fixed rules score the cited evidence. Missing or stale signals reduce coverage and add
            an uncertainty penalty.
          </p>
          <p className="risk-report-evaluated-at">Evaluated {report.evaluatedAt}</p>
        </div>
        <div className={`risk-score risk-score-${report.band}`}>
          <svg viewBox="0 0 110 96" aria-hidden="true">
            <path
              id="risk-arc"
              d="M17 84 A47 47 0 1 1 93 84"
              pathLength="100"
              stroke="currentColor"
              strokeOpacity=".14"
              fill="none"
              strokeWidth="9"
            />
            <path
              d="M17 84 A47 47 0 1 1 93 84"
              pathLength="100"
              stroke="currentColor"
              strokeDasharray={report.score + " 100"}
              fill="none"
              strokeWidth="9"
            />
          </svg>
          <strong>{report.score}</strong>
          <span>/ 100 · {riskBandLabel(report.band)}</span>
        </div>
      </div>
      {report.illustrativeEvidence && (
        <p className="risk-demo-notice" role="note">
          Sample score based on synthetic market data.
        </p>
      )}
      <div className="risk-coverage">
        <div className="risk-coverage-copy">
          <span>
            {scoredCount} / {report.metrics.length} metrics scored
          </span>
          <span>
            {report.coveragePercent}% coverage · +{report.uncertaintyPenaltyPoints} uncertainty
            points
          </span>
        </div>
        <div className="risk-coverage-track" aria-hidden="true">
          <span style={{ width: `${report.coveragePercent}%` }} />
        </div>
      </div>
      <details className="factor-toggle">
        <summary>View risk factors</summary>
        <div className="risk-factor-grid">
          {report.factors.map((factor) => (
            <div className="risk-factor-row" key={factor.key}>
              <div>
                <strong>{factor.label}</strong>
                <span>
                  {factor.status === "unavailable"
                    ? "No usable evidence"
                    : `${factor.coveredWeight} / ${factor.weight} weight covered`}
                </span>
                <span>{factor.explanation}</span>
              </div>
              <span className="risk-factor-score">
                {factor.score === null ? "—" : `${factor.score}/100`}
                <small>{factor.status}</small>
              </span>
            </div>
          ))}
        </div>
      </details>{" "}
      <details className="risk-evidence-details">
        <summary>Evidence, thresholds, and provenance</summary>
        <div className="risk-evidence-list">
          {report.metrics.map((metric) => (
            <div className="risk-evidence-row" key={metric.key}>
              <div className="risk-evidence-main">
                <strong>{metric.label}</strong>
                <span>
                  {formatMetricValue(metric.value, metric.unit)} · {metric.status}
                </span>
              </div>
              <div className="risk-evidence-detail">
                {metric.score === null ? "No score" : `Metric risk ${metric.score}/100`}
                {metric.provenance && (
                  <span>
                    {metric.provenance.source} · {metric.provenance.field} ·{" "}
                    {metric.provenance.quality} · observed {metric.provenance.observedAt}
                  </span>
                )}
                <span>{metric.reason}</span>
              </div>
            </div>
          ))}
        </div>
      </details>
      <p className="risk-report-disclaimer">{report.disclaimer}</p>
    </section>
  );
}
