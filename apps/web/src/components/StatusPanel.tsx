import type { DiagnosticCheck, DiagnosticsReport } from "@myusic/shared";

export function DiagnosticsList({ diagnostics, compact = false }: { diagnostics: DiagnosticsReport; compact?: boolean }) {
  const visibleChecks = compact ? diagnostics.checks.filter((check) => check.level !== "ok") : diagnostics.checks;

  if (compact && !visibleChecks.length) {
    return <div className="diagnostics-summary ok">环境检查正常</div>;
  }

  return (
    <div className="diagnostics">
      {!compact && (
        <div className={`diagnostics-summary ${diagnostics.ok ? "ok" : "error"}`}>
          {diagnostics.ok ? "环境检查正常" : "环境存在问题"}
        </div>
      )}
      {visibleChecks.map((check) => <DiagnosticItem check={check} key={check.id} />)}
    </div>
  );
}

function DiagnosticItem({ check }: { check: DiagnosticCheck }) {
  return (
    <article className={`diagnostic ${check.level}`}>
      <div className="row">
        <strong>{check.label}</strong>
        <span>{check.level}</span>
      </div>
      <div className="value">{check.message}</div>
      {check.suggestion && <div className="suggestion">{check.suggestion}</div>}
    </article>
  );
}
