import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { LiquidNavbar } from './components/LiquidNavbar';
import { HeroSection } from './components/HeroSection';
import { MediaGuideShowcase } from './components/MediaGuideShowcase';
import { MediaFormatsSection } from './components/MediaFormatsSection';
import { CliShowcase } from './components/CliShowcase';
import { Footer } from './components/Footer';
import { EcosystemModals } from './components/EcosystemModals';
import { DownloaderPage } from './pages/DownloaderPage';
import { DmcaPage, TermsPage } from './pages/LegalPages';

type PageRoute = 'home' | 'downloader' | 'terms' | 'dmca';

function getPageFromLocation(): PageRoute {
  const path = window.location.pathname;
  if (path.startsWith('/downloader')) return 'downloader';
  if (path.startsWith('/terms')) return 'terms';
  if (path.startsWith('/dmca')) return 'dmca';
  return 'home';
}

export function App() {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState<PageRoute>(() => getPageFromLocation());

  useEffect(() => {
    const syncRoute = () => {
      setCurrentPage(getPageFromLocation());
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const navigate = (path: string, e?: React.MouseEvent<HTMLAnchorElement>) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) {
      return;
    }
    e?.preventDefault();

    const [pathnamePart, hashPart] = path.split('#');
    const targetPath = pathnamePart || '/';

    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', path);
      setCurrentPage(getPageFromLocation());
    }

    if (hashPart) {
      setTimeout(() => {
        const el = document.getElementById(hashPart);
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="mr-full-bg-canvas relative min-h-screen overflow-x-clip text-[#0B0F19]">
        {/* Continuous Seamless Animated Blueish Sky Background Across Full Website */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <div className="mr-aurora-orb-a absolute -right-[10%] -top-[6%] h-[540px] w-[540px] rounded-full blur-[110px]" />
          <div className="mr-aurora-orb-b absolute -left-[12%] top-[18%] h-[500px] w-[500px] rounded-full blur-[110px]" />
          <div className="mr-aurora-orb-a absolute -left-[10%] top-[46%] h-[520px] w-[520px] rounded-full blur-[115px]" />
          <div className="mr-aurora-orb-b absolute -right-[10%] top-[62%] h-[560px] w-[560px] rounded-full blur-[120px]" />
          <div className="mr-aurora-orb-c absolute left-[24%] bottom-[2%] h-[480px] w-[480px] rounded-full blur-[115px]" />
        </div>

        <div className="relative z-10">
          <LiquidNavbar
            currentPage={currentPage}
            onNavigate={navigate}
            onOpenDownload={() => setDownloadOpen(true)}
          />

          {currentPage === 'downloader' ? (
            <main>
              <DownloaderPage
                onNavigateHome={(e) => navigate('/', e)}
                onNavigate={navigate}
              />
            </main>
          ) : currentPage === 'terms' ? (
            <main>
              <TermsPage onNavigateHome={(e) => navigate('/', e)} />
            </main>
          ) : currentPage === 'dmca' ? (
            <main>
              <DmcaPage onNavigateHome={(e) => navigate('/', e)} />
            </main>
          ) : (
            <main>
              <HeroSection
                onOpenDownload={() => setDownloadOpen(true)}
                onOpenDownloaderPage={(e) => navigate('/downloader/', e)}
              />

              <MediaGuideShowcase
                onOpenDownloaderPage={(e) => navigate('/downloader/', e)}
              />

              <MediaFormatsSection />

              <CliShowcase />
            </main>
          )}

          <Footer onNavigate={navigate} />
        </div>

        <EcosystemModals isOpen={downloadOpen} onClose={() => setDownloadOpen(false)} />
      </div>
    </MotionConfig>
  );
}

export default App;
