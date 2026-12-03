import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppProvider, useApp } from './contexts/AppContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  AboutPage,
  BranchPage,
  ContactPage,
  GalleryPage,
  HomePage,
  RoomDetailsPage,
} from './pages/PublicPages';
import {
  BookingPage,
  ConfirmationPage,
  PaymentPage,
} from './pages/BookingFlowPages';
import {
  CustomerLoginPage,
  CustomerProfilePage,
  CustomerRegisterPage,
  MyBookingsPage,
} from './pages/CustomerPortalPages';
import { StaffDashboardPage, StaffLoginPage } from './pages/StaffPortalPages';
import { AdminDashboardPage, AdminLoginPage } from './pages/AdminPortalPages';

const RouteView: React.FC = () => {
  const { route } = useApp();

  switch (route) {
    case 'home':
      return <HomePage />;
    case 'about':
      return <AboutPage />;
    case 'dhankawadi':
      return <BranchPage slug="dhankawadi" />;
    case 'nahre':
      return <BranchPage slug="nahre" />;
    case 'room-details':
      return <RoomDetailsPage />;
    case 'gallery':
      return <GalleryPage />;
    case 'booking':
      return <BookingPage />;
    case 'contact':
      return <ContactPage />;
    case 'register':
      return <CustomerRegisterPage />;
    case 'login':
      return <CustomerLoginPage />;
    case 'profile':
      return <CustomerProfilePage />;
    case 'my-bookings':
      return <MyBookingsPage />;
    case 'payment':
      return <PaymentPage />;
    case 'confirmation':
      return <ConfirmationPage />;
    case 'staff-login':
      return <StaffLoginPage />;
    case 'staff-dashboard':
      return <StaffDashboardPage />;
    case 'admin-login':
      return <AdminLoginPage />;
    case 'admin-dashboard':
      return <AdminDashboardPage />;
    default:
      return <HomePage />;
  }
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <div className="flex min-h-screen flex-col bg-[#FAF8F5] text-[#171412] dark:bg-[#0E0D0C] dark:text-[#F5F2EC]">
          <Navbar />
          <main className="flex-1">
            <RouteView />
          </main>
          <Footer />
          <OfflineIndicator />
        </div>
      </AppProvider>
    </ErrorBoundary>
  );
}
