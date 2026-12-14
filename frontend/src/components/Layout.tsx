import React, { Suspense, useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Header } from './Header';

const PageSpinner = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
  </div>
);

export const Layout: React.FC = () => {
  const { pathname } = useLocation();
  // A new page starts at the top (the browser otherwise keeps the previous page's scroll position)
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-pink-50 to-teal-50 dark:from-gray-900 dark:via-purple-900 dark:to-gray-800 transition-colors duration-300">
      <Header />
      <main>
        {/* Pages are lazy-loaded: keep the header on screen while a page's code downloads */}
        <Suspense fallback={<PageSpinner />}>
          <Outlet />
        </Suspense>
      </main>
      {pathname !== '/chatbot' && (
        <footer className="border-t border-gray-200/70 dark:border-gray-700/70 py-6 px-4 text-sm text-gray-500 dark:text-gray-400">
          <nav className="max-w-5xl mx-auto flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <span>© {new Date().getFullYear()} RelationSync</span>
            <Link to="/terms" className="hover:text-purple-600">Terms</Link>
            <Link to="/privacy" className="hover:text-purple-600">Privacy</Link>
            <Link to="/refunds" className="hover:text-purple-600">Refunds</Link>
            <Link to="/contact" className="hover:text-purple-600">Contact</Link>
          </nav>
        </footer>
      )}
    </div>
  );
};
