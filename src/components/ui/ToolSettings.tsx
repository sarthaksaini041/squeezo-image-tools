import type { ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';

interface ToolSettingsProps {
  title: string;
  value: string;
  children: ReactNode;
}

// Keep the current choices visible even while the controls are collapsed.
export function ToolSettings({ title, value, children }: ToolSettingsProps) {
  return (
    <details className="tool-settings">
      <summary>
        <SlidersHorizontal size={18} aria-hidden="true" />
        <span>{title}</span>
        <span className="tool-settings__value">{value}</span>
      </summary>
      {children}
    </details>
  );
}
