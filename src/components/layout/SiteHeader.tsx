'use client';

import { SITE_NAME } from '@/data/site';
import React from 'react';
import Link from 'next/link';
import { TOOLS } from '@/data/tools';
import { ToolIcon } from '@/components/icons/ToolIcons';
import { Button, Dropdown } from '@/components/ui';

const HEADER_GROUPS = [
  {
    id: 'compress',
    label: 'Compress',
    slugs: ['compress-image-to-kb', 'jpg-compressor', 'png-compressor', 'image-resizer'],
  },
  {
    id: 'convert',
    label: 'Convert',
    slugs: ['jpg-to-webp', 'webp-to-jpg', 'heic-to-jpg', 'image-to-pdf'],
  },
  {
    id: 'documents',
    label: 'Documents',
    slugs: ['passport-photo-maker', 'signature-resizer'],
  },
  {
    id: 'privacy',
    label: 'Privacy',
    slugs: ['remove-image-metadata', 'favicon-generator'],
  },
];

export function SiteHeader({ currentPath }: { currentPath?: string }) {
  return (
    <header className="nav nav--centre no-print">
      <a className="skip-link" href="#top">
        Skip to content
      </a>
      <div className="wrap nav__bar">
        <Link className="nav__logo" href="/">
          <img className="site-logo" src="/squeezo-logo.png" width={32} height={32} alt="" />
          {SITE_NAME}
        </Link>

        <nav className="nav__links" aria-label="Main">
          {HEADER_GROUPS.map((group, idx) => {
            const groupTools = group.slugs
              .map((s) => TOOLS.find((t) => t.slug === s))
              .filter((t): t is (typeof TOOLS)[number] => Boolean(t));
            const groupActive = groupTools.some((t) => t.route === currentPath);
            return (
              <Dropdown
                key={group.id}
                label={group.label}
                isActive={groupActive}
                align={idx >= 2 ? 'end' : 'start'}
              >
                <div className="brim-dropdown__list">
                  {groupTools.map((tool) => {
                    const active = currentPath === tool.route;
                    return (
                      <Link
                        key={tool.slug}
                        href={tool.route}
                        className={`brim-dropdown__item ${active ? 'is-current' : ''}`}
                        aria-current={active ? 'page' : undefined}
                      >
                        <span className="brim-dropdown__ico">
                          <ToolIcon slug={tool.slug} size={18} />
                        </span>
                        <span className="brim-dropdown__text">
                          <strong>{tool.shortName}</strong>
                          <span>{tool.cardSummary}</span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </Dropdown>
            );
          })}

          <div className="nav__item">
            <Link
              className="nav__link"
              href="/about/"
              aria-current={currentPath === '/about/' ? 'page' : undefined}
            >
              About
            </Link>
          </div>
        </nav>

        <div className="nav__actions">
          <Button variant="primary" href="/tools/compress-image-to-kb/">
            Compress an image
          </Button>
        </div>

        <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              d="M2 5h14M2 13h14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
