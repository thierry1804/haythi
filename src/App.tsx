import { useEffect } from 'react';
import Header from './components/Header';
import Contact from './components/Contact';
import Privacy from './components/Privacy';
import Footer from './components/Footer';
import Sections from './content/Sections';
import SeoHead from './components/SeoHead';
import { I18nProvider, useI18n } from './i18n';
import { sendPageView } from './analytics';

function PageViewBeacon() {
  const { lang } = useI18n();
  useEffect(() => {
    sendPageView(lang);
    // une seule fois au montage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function App() {
  return (
    <I18nProvider>
      <PageViewBeacon />
      <SeoHead />
      <div className="min-h-screen bg-surface text-on-surface">
        <Header />
        <main>
          <Sections />
          <Contact />
          <Privacy />
        </main>
        <Footer />
      </div>
    </I18nProvider>
  );
}

export default App;
