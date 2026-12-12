'use client';

import Link, { useLinkStatus } from 'next/link';
import { IMAGE_CATEGORIES, IMAGES_PATH } from '@/data/image-navigation';
import { usePathname } from 'next/navigation';
import { FoldVertical, House, LayoutGrid, PackageCheck, ImageIcon, type LucideIcon } from 'lucide-react';
import { KB_COMPRESSOR_PATH, TOOLS_PATH } from '@/data/site';
import type { ToolCategory } from '@/data/tools';

interface Tab { href: string; label: string; icon: LucideIcon; categories?: ToolCategory[] }

const TABS: Tab[] = [
  { href: '/', label: 'Home', icon: House },
  { href: KB_COMPRESSOR_PATH, label: 'Compress', icon: FoldVertical, categories: ['compress'] },
  { href: '/tools/application-kit/', label: 'Forms', icon: PackageCheck, categories: ['documents'] },
  { href: IMAGES_PATH, label: 'Images', icon: ImageIcon, categories: IMAGE_CATEGORIES },
  { href: TOOLS_PATH, label: 'All tools', icon: LayoutGrid, categories: ['pdf'] },
];

function TabContent({ tab, active }: { tab: Tab; active: boolean }) {
  const { pending } = useLinkStatus();
  const Icon = tab.icon;
  return (
    <>
      <span className="mobile-tabbar__icon" data-pending={pending || undefined}>
        <Icon size={22} strokeWidth={active || pending ? 2.2 : 1.8} aria-hidden="true" />
      </span>
      <span className="mobile-tabbar__label">{tab.label}</span>
    </>
  );
}

/** App-style bottom navigation, shown on phones only (see .mobile-tabbar in globals.css). */
export function MobileTabBar({ routes }: { routes: { route: string; category: ToolCategory }[] }) {
  const pathname = usePathname() ?? '/';
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const category = routes.find((t) => path.startsWith(t.route))?.category;

  const isActive = (tab: Tab) => {
    return path === tab.href || Boolean(category && tab.categories?.includes(category));
  };

  return (
    <nav className="mobile-tabbar no-print" aria-label="App navigation">
      {TABS.map((tab) => {
        const active = isActive(tab);
        return (
          <Link key={tab.label} href={tab.href} aria-current={active ? 'page' : undefined} className={active ? 'is-active' : undefined}>
            <TabContent tab={tab} active={active} />
          </Link>
        );
      })}
    </nav>
  );
}
