import { useEffect } from 'react';
import Header from './components/Header';
import Contact from './components/Contact';
import Privacy from './components/Privacy';
import Footer from './components/Footer';
import Sections from './content/Sections';
import { PublishedContent, type PublishedPages } from './content/published';
import { chromeOf } from './content/page';
import { usePageContent } from './content/usePageContent';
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

function Page() {
  const { lang } = useI18n();
  const page = usePageContent(lang);
  const { header, contact, footer } = chromeOf(page.root?.props, lang);
  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <Header {...header} />
      <main>
        <Sections blocks={page.content} />
        <Contact {...contact} />
        <Privacy />
      </main>
      <Footer {...footer} />
    </div>
  );
}

function App({ published = {} }: { published?: PublishedPages }) {
  return (
    <PublishedContent.Provider value={published}>
      <I18nProvider>
        <PageViewBeacon />
        <SeoHead />
        <Page />
      </I18nProvider>
    </PublishedContent.Provider>
  );
}

export default App;
