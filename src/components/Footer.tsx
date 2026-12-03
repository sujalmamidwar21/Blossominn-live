import React from 'react';
import { BLOSSOM_LOGO_PATH } from '../data/blossomAssets';
import { useApp } from '../contexts/AppContext';

export const Footer: React.FC = () => {
  const { navigate, branches, settings } = useApp();

  return (
    <footer className="no-print border-t border-stone-200 bg-[#F3EFE8] py-12 dark:border-stone-800 dark:bg-[#12100E]">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:px-6 md:grid-cols-4 lg:px-8">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <img
              src={BLOSSOM_LOGO_PATH}
              alt="Blossom Inn"
              className="h-9 w-auto rounded bg-white p-0.5"
            />
            <span className="font-display text-xl font-bold">{settings.brandName}</span>
          </div>
          <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            {settings.tagline}. Serving corporate guests, families, and PG residents in South Pune.
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Explore
          </p>
          <ul className="mt-3 space-y-2 text-xs text-stone-700 dark:text-stone-300">
            <li>
              <button type="button" onClick={() => navigate('home')} className="hover:underline">
                Home
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('dhankawadi')} className="hover:underline">
                Dhankawadi Branch
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('nahre')} className="hover:underline">
                Nahre Branch &amp; PG
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('gallery')} className="hover:underline">
                Gallery
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('about')} className="hover:underline">
                About Us
              </button>
            </li>
          </ul>
        </div>

        {branches.map((b) => (
          <div key={b.id}>
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              {b.slug === 'nahre' ? 'Nahre Branch & PG' : 'Dhankawadi Branch'}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              {b.address}
            </p>
            <p className="mt-2 font-mono-tabular text-xs font-semibold text-stone-800 dark:text-stone-200">
              {b.phone}
            </p>
          </div>
        ))}
      </div>

      <div className="mx-auto mt-10 flex max-w-7xl flex-col items-center justify-between gap-3 border-t border-stone-200 px-4 pt-6 text-xs text-stone-500 sm:flex-row sm:px-6 lg:px-8 dark:border-stone-800">
        <span>© {new Date().getFullYear()} Blossom Inn Lodge, Pune. All rights reserved.</span>
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => navigate('booking')} className="hover:underline">
            Book Online
          </button>
          <button type="button" onClick={() => navigate('contact')} className="hover:underline">
            Contact Desk
          </button>
        </div>
      </div>
    </footer>
  );
};
