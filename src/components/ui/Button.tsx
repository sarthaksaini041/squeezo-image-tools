import React from 'react';
import Link from 'next/link';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'xl';

interface BaseProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
  children: React.ReactNode;
}

type AnchorButtonProps = BaseProps &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof BaseProps> & {
    href: string;
  };

type NativeButtonProps = BaseProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, keyof BaseProps> & {
    href?: undefined;
  };

export type ButtonProps = AnchorButtonProps | NativeButtonProps;

export function getButtonClassName(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  fullWidth = false,
  extra = ''
): string {
  const variantClass =
    variant === 'primary'
      ? 'btn--primary'
      : variant === 'secondary'
        ? 'btn--secondary'
        : 'brim-btn--ghost';
  const sizeClass = size === 'sm' ? 'btn--sm' : size === 'xl' ? 'btn--xl btn--wide' : '';
  const widthClass = fullWidth ? 'w-full' : '';
  return ['btn', variantClass, sizeClass, widthClass, extra].filter(Boolean).join(' ');
}

export function Button(props: ButtonProps) {
  const {
    variant = 'primary',
    size = 'md',
    fullWidth = false,
    className = '',
    children,
    ...rest
  } = props;

  const classes = getButtonClassName(variant, size, fullWidth, className);

  if ('href' in props && typeof props.href === 'string') {
    const { href, ...anchorRest } = rest as Omit<AnchorButtonProps, keyof BaseProps>;
    return (
      <Link href={href} className={classes} {...anchorRest}>
        {children}
      </Link>
    );
  }

  const buttonRest = rest as Omit<NativeButtonProps, keyof BaseProps>;
  return (
    <button type={buttonRest.type ?? 'button'} className={classes} {...buttonRest}>
      {children}
    </button>
  );
}
