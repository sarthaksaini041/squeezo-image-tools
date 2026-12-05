import React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { CheckResult, CheckStatus } from '@/lib/photo-check/checks';

const STATUS_TEXT: Record<CheckStatus, string> = { pass: 'Passed', warn: 'Needs attention', fail: 'Problem', info: 'Note' };

function StatusIcon({ status }: { status: CheckStatus }) {
  const common = { size: 20, 'aria-hidden': true } as const;
  if (status === 'pass') return <CheckCircle2 {...common} />;
  if (status === 'warn') return <AlertTriangle {...common} />;
  if (status === 'fail') return <XCircle {...common} />;
  return <Info {...common} />;
}

function CheckItem({ check }: { check: CheckResult }) {
  return (
    <li className={`pc-check pc-check--${check.status}`} data-check={check.id} data-status={check.status}>
      <span className="pc-check__icon"><StatusIcon status={check.status} /></span>
      <div className="pc-check__body">
        <div className="pc-check__head">
          <strong>{check.label}</strong>
          <span className="pc-check__value">
            <span className="sr-only">{STATUS_TEXT[check.status]}: </span>
            {check.value}
          </span>
        </div>
        <p>{check.detail}</p>
      </div>
    </li>
  );
}

/** Problems and warnings come first and stay open; the checks that passed fold into one row. */
export function CheckList({ checks, label = 'Photo checks' }: { checks: CheckResult[]; label?: string }) {
  const passed = checks.filter((check) => check.status === 'pass');
  const rest = checks.filter((check) => check.status !== 'pass');
  const order: Record<CheckStatus, number> = { fail: 0, warn: 1, info: 2, pass: 3 };
  rest.sort((a, b) => order[a.status] - order[b.status]);
  return (
    <div className="pc-checklist">
      {rest.length > 0 && (
        <ul className="pc-checks" aria-label={label}>
          {rest.map((check) => <CheckItem key={check.id} check={check} />)}
        </ul>
      )}
      {passed.length > 0 && (
        <details className="pc-passed" data-testid="pc-passed">
          <summary>
            <CheckCircle2 size={18} aria-hidden="true" />
            {passed.length} {passed.length === 1 ? 'check' : 'checks'} passed
          </summary>
          <ul className="pc-checks" aria-label={`${label} that passed`}>
            {passed.map((check) => <CheckItem key={check.id} check={check} />)}
          </ul>
        </details>
      )}
    </div>
  );
}
