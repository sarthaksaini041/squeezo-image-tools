'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRightLeft, FoldVertical, House, LayoutGrid, Wand2, type LucideIcon } from 'lucide-react';
import { KB_COMPRESSOR_PATH, TOOLS_PATH } from '@/data/site';
import { TOOLS, type ToolCategory } from '@/data/tools';

interface Tab { href: string; label: string; icon: LucideIcon; categories?: ToolCategory[] }

const TABS: Tab[] = [
  { href: '/', label: 'Home', icon: House },
  { href: KB_COMPRESSOR_PATH, label: 'Compress', icon: FoldVertical, categories: ['compress'] },
  { href: `${TOOLS_PATH}#cat-edit`, label: 'Edit', icon: Wand2, categories: ['edit', 'effects'] },
  { href: `${TOOLS_PATH}#cat-convert`, label: 'Convert', icon: ArrowRightLeft, categories: ['convert'] },
  { href: TOOLS_PATH, label: 'All tools', icon: LayoutGrid, categories: ['documents'] },
];

/** App-style bottom navigation, shown on phones only (see .mobile-tabbar in globals.css). */
export function MobileTabBar() {
  const pathname = usePathname() ?? '/';
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const category = TOOLS.find((t) => path.startsWith(t.route))?.category;

  const isActive = (tab: Tab) => {
    if (tab.href === '/') return path === '/';
    if (category) return tab.categories?.includes(category) ?? false;
    return tab.href === TOOLS_PATH && path === TOOLS_PATH;
  };

  return (
    <nav className="mobile-tabbar no-print" aria-label="App navigation">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = isActive(tab);
        return (
          <Link key={tab.label} href={tab.href} prefetch={false} aria-current={active ? 'page' : undefined} className={active ? 'is-active' : undefined}>
            <span className="mobile-tabbar__icon"><Icon size={22} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" /></span>
            <span className="mobile-tabbar__label">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
