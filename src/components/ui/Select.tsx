import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <span className="select-field">
      <select {...props} className={className ? 'tool-select ' + className : 'tool-select'} />
      <ChevronDown className="select-field__icon" size={16} aria-hidden="true" />
    </span>
  );
}
