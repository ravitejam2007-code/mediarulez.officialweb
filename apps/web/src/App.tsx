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

function getPageFromLocation(): 'home' | 'downloader' {
  return window.location.pathname.startsWith('/downloader') ? 'downloader' : 'home';
}

export function App() {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState<'home' | 'downloader'>(() =>
    getPageFromLocation()
  );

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
      <div className="min-h-screen bg-[#F4F8FF] text-[#0B0F19]">
        <LiquidNavbar
          currentPage={currentPage}
          onNavigate={navigate}
          onOpenDownload={() => setDownloadOpen(true)}
        />

        {currentPage === 'downloader' ? (
          <main>
            <DownloaderPage onNavigateHome={(e) => navigate('/', e)} />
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

        <Footer />

        <EcosystemModals isOpen={downloadOpen} onClose={() => setDownloadOpen(false)} />
      </div>
    </MotionConfig>
  );
}

export default App;
