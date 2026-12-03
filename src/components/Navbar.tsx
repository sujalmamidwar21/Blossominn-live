import React, { useEffect, useRef, useState } from 'react';
import {
  Info,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  MoreVertical,
  Phone,
  ShieldCheck,
  Sun,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { BLOSSOM_LOGO_PATH } from '../data/blossomAssets';
import { useApp, type AppRoute } from '../contexts/AppContext';
import { PWAInstallMenuItem } from './PWAInstallButton';

export const Navbar: React.FC = () => {
  const { route, navigate, user, logout, darkMode, toggleDarkMode } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const navItems: Array<{ label: string; route: AppRoute }> = [
    { label: 'Home', route: 'home' },
    { label: 'Dhankawadi', route: 'dhankawadi' },
    { label: 'Nahre & PG', route: 'nahre' },
    { label: 'Gallery', route: 'gallery' },
    { label: 'Contact', route: 'contact' },
  ];

  const handleMenuNav = (target: AppRoute) => {
    setMenuOpen(false);
    setMobileNavOpen(false);
    navigate(target);
  };

  return (
    <header className="no-print sticky top-0 z-40 border-b border-stone-200/80 bg-[#FAF8F5]/95 backdrop-blur-md dark:border-stone-800 dark:bg-[#0E0D0C]/95">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3 lg:gap-8 lg:px-8">
        {/* Zone 1: Clean single-line brand lockup with existing Blossom Inn logo */}
        <button
          type="button"
          onClick={() => handleMenuNav('home')}
          className="flex min-w-0 items-center gap-2 text-left whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C59B43] rounded-lg sm:gap-3"
        >
          <img
            src={BLOSSOM_LOGO_PATH}
            alt="Blossom Inn Logo"
            className="h-7 w-auto shrink-0 rounded bg-white p-0.5 object-contain sm:h-9"
          />
          <span className="truncate font-display text-[17px] font-bold tracking-tight text-stone-900 sm:text-xl dark:text-stone-50">
            Blossom Inn Lodge
          </span>
        </button>

        {/* Zone 2: 5 clean single-line text links */}
        <nav className="hidden lg:flex items-center gap-6">
          {navItems.map((item) => (
            <button
              key={item.route}
              type="button"
              onClick={() => handleMenuNav(item.route)}
              className={`whitespace-nowrap shrink-0 text-sm font-medium transition-colors pb-0.5 ${
                route === item.route
                  ? 'text-stone-950 border-b-2 border-[#C59B43] dark:text-stone-50'
                  : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Primary Book CTA + Three-Dot Menu */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            aria-label="Book Your Room"
            onClick={() => handleMenuNav('booking')}
            className="whitespace-nowrap shrink-0 rounded-lg bg-[#171412] px-2.5 py-2 text-xs font-medium text-[#FAF8F5] transition hover:bg-stone-800 sm:px-4 sm:py-2 sm:text-sm dark:bg-[#C59B43] dark:text-stone-950 dark:hover:bg-[#d4aa52]"
          >
            <span className="sm:hidden">Book Room</span>
            <span className="hidden sm:inline">Book Your Room</span>
          </button>

          {/* Three-Dot Menu (Section 8) */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Open portal and account menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              <MoreVertical className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16 }}
                  className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-stone-200 bg-white py-1.5 shadow-xl dark:border-stone-800 dark:bg-stone-900"
                >
                  {user && (
                    <div className="border-b border-stone-100 px-4 py-2.5 dark:border-stone-800">
                      <p className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {user.full_name}
                      </p>
                      <p className="truncate text-xs text-stone-500 dark:text-stone-400">
                        {user.role.toUpperCase()} · {user.email}
                      </p>
                    </div>
                  )}

                  {user?.role === 'customer' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleMenuNav('my-bookings')}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                      >
                        <UserCheck className="h-4 w-4 text-[#C59B43]" />
                        <span>My Bookings</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMenuNav('profile')}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                      >
                        <User className="h-4 w-4 text-[#C59B43]" />
                        <span>Customer Profile</span>
                      </button>
                    </>
                  )}

                  {(user?.role === 'staff' || user?.role === 'manager') && (
                    <button
                      type="button"
                      onClick={() => handleMenuNav('staff-dashboard')}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-stone-900 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-stone-800"
                    >
                      <KeyRound className="h-4 w-4 text-[#C59B43]" />
                      <span>
                        {user.role === 'manager' ? 'Manager Dashboard' : 'Staff Dashboard'}
                      </span>
                    </button>
                  )}

                  {user?.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => handleMenuNav('admin-dashboard')}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-stone-900 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-stone-800"
                    >
                      <ShieldCheck className="h-4 w-4 text-[#C59B43]" />
                      <span>Admin Dashboard</span>
                    </button>
                  )}

                  {!user && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleMenuNav('login')}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                      >
                        <User className="h-4 w-4 text-[#C59B43]" />
                        <span>Customer Login</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMenuNav('register')}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                      >
                        <UserPlus className="h-4 w-4 text-[#C59B43]" />
                        <span>Customer Register</span>
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-stone-100 dark:border-stone-800" />

                  <button
                    type="button"
                    onClick={() => handleMenuNav('staff-login')}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    <KeyRound className="h-4 w-4 text-stone-500" />
                    <span>Manager / Staff Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMenuNav('admin-login')}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    <ShieldCheck className="h-4 w-4 text-stone-500" />
                    <span>Admin Login</span>
                  </button>

                  <div className="my-1 border-t border-stone-100 dark:border-stone-800" />

                  <button
                    type="button"
                    onClick={() => handleMenuNav('contact')}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    <Phone className="h-4 w-4 text-stone-500" />
                    <span>Contact</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMenuNav('about')}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    <Info className="h-4 w-4 text-stone-500" />
                    <span>About Blossom Inn Lodge</span>
                  </button>

                  <div className="my-1 border-t border-stone-100 dark:border-stone-800" />

                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    {darkMode ? (
                      <Sun className="h-4 w-4 text-[#C59B43]" />
                    ) : (
                      <Moon className="h-4 w-4 text-stone-500" />
                    )}
                    <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
                  </button>

                  <PWAInstallMenuItem onDone={() => setMenuOpen(false)} />

                  {user && (
                    <>
                      <div className="my-1 border-t border-stone-100 dark:border-stone-800" />
                      <button
                        type="button"
                        onClick={async () => {
                          setMenuOpen(false);
                          await logout();
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sign Out</span>
                      </button>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            aria-label="Toggle mobile navigation"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 lg:hidden dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <motion.nav
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="border-t border-stone-200 bg-[#FAF8F5] px-4 py-3 lg:hidden dark:border-stone-800 dark:bg-[#0E0D0C]"
          >
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleMenuNav(item.route)}
                  className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                    route === item.route
                      ? 'bg-stone-200/70 text-stone-950 dark:bg-stone-800 dark:text-stone-50'
                      : 'text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleMenuNav('about')}
                className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-stone-700 dark:text-stone-300"
              >
                About Blossom Inn Lodge
              </button>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
};
