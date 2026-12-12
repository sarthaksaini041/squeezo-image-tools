import Link from 'next/link';
import { HeroToolDirectory } from '@/components/home/HeroToolDirectory';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { TOOLS_PATH } from '@/data/site';

export const metadata = {
  title: 'Image tools | Squeezo',
  robots: { index: false, follow: true },
};

export default function ImagesPage() {
  return (
    <>
      <SiteHeader />
      <main id="top" tabIndex={-1}>
        <div className="wrap">
          <section className="hub-intro">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/" prefetch={false}>Home</Link><span aria-hidden="true">/</span>
              <Link href={TOOLS_PATH} prefetch={false}>All tools</Link><span aria-hidden="true">/</span>
              <span aria-current="page">Images</span>
            </nav>
            <h1>Image tools</h1>
            <p>Resize, crop, edit or convert an image.</p>
          </section>
          <div className="page-shell" style={{ paddingTop: 16 }}>
            <HeroToolDirectory imagesOnly />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
