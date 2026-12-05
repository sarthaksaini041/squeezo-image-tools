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

export function CheckList({ checks, label = 'Photo checks' }: { checks: CheckResult[]; label?: string }) {
  return (
    <ul className="pc-checks" aria-label={label}>
      {checks.map((check) => (
        <li key={check.id} className={`pc-check pc-check--${check.status}`} data-check={check.id} data-status={check.status}>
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
      ))}
    </ul>
  );
}
