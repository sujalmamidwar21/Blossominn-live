import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  Shield,
  Sparkles,
  Star,
  Tv,
  Users,
  Wifi,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { RoomPhoto } from '../components/RoomPhoto';
import { BLOSSOM_LOGO_PATH } from '../data/blossomAssets';
import { formatINR, DEFAULT_BRANCH_IDS } from '../utils/bookingRules';
import { submitReviewInFirestore } from '../services/firestoreLodge';
import { formatReadableError } from '../lib/firestoreErrors';
import type { Room } from '../types/lodge';

export const HomePage: React.FC = () => {
  const {
    branches,
    rooms,
    pgRooms,
    pricing,
    images,
    reviews,
    settings,
    loading,
    user,
    signInWithGoogle,
    navigate,
  } = useApp();

  const [reviewForm, setReviewForm] = useState({
    branch_id: DEFAULT_BRANCH_IDS.dhankawadi as string,
    customer_name: '',
    rating: 5,
    comment: '',
    stay_type: 'Full-Day Stay',
  });
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [reviewErr, setReviewErr] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const heroImage =
    images.find((i) => i.category === 'hero')?.public_url || images[1]?.public_url;
  const bannerImage =
    images.find((i) => i.category === 'banner')?.public_url || images[0]?.public_url;

  const getBranchRate = (branchId: string, cat: string) => {
    const rule = pricing.find((p) => p.branch_id === branchId && p.category === cat);
    return rule ? rule.amount : 0;
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReview(true);
    setReviewMsg(null);
    setReviewErr(null);
    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await signInWithGoogle();
      }
      await submitReviewInFirestore({
        branchId: reviewForm.branch_id || branches[0]?.id || DEFAULT_BRANCH_IDS.dhankawadi,
        customerName: reviewForm.customer_name.trim() || activeUser.full_name,
        rating: reviewForm.rating,
        comment: reviewForm.comment,
        stayType: reviewForm.stay_type,
        actorUid: activeUser.id,
      });
      setReviewForm({ ...reviewForm, customer_name: '', comment: '' });
      setReviewMsg('Thank you for sharing your stay feedback.');
    } catch (err) {
      setReviewErr(formatReadableError(err));
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-[460px] animate-pulse rounded-2xl bg-stone-200 dark:bg-stone-800" />
      </div>
    );
  }

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-stone-200/80 dark:border-stone-800">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16 lg:px-8">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-semibold tracking-widest uppercase text-[#9A7426] dark:text-[#C59B43]">
              Pune Hospitality · Dhankawadi &amp; Nahre
            </p>
            <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.1] tracking-tight text-stone-950 [text-wrap:balance] sm:text-5xl lg:text-[3.5rem] dark:text-stone-50">
              Welcome to {settings.brandName}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600 sm:text-lg dark:text-stone-300">
              {settings.tagline} — {settings.subtext}. Thoughtfully maintained AC &amp; Non-AC
              suites, flexible 3-hour transit stays, and private PG accommodation.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => navigate('booking')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#171412] px-6 py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-stone-800 dark:bg-[#C59B43] dark:text-stone-950 dark:hover:bg-[#d4aa52]"
              >
                <span>Book Your Room</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#locations"
                className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
              >
                Explore Our Locations
              </a>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-4 border-t border-stone-200 pt-6 sm:gap-6 dark:border-stone-800">
              <div>
                <p className="font-mono-tabular text-xl font-semibold text-stone-900 sm:text-2xl dark:text-stone-50">
                  {rooms.length}
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Private Lodge Rooms
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-xl font-semibold text-stone-900 sm:text-2xl dark:text-stone-50">
                  {pgRooms.length} PG
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Individual Bed Suites
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-xl font-semibold text-stone-900 sm:text-2xl dark:text-stone-50">
                  24x7
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Check-in &amp; Reception
                </p>
              </div>
            </div>
          </div>

          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 lg:col-span-6 dark:border-stone-800">
            <RoomPhoto
              src={heroImage}
              alt="Blossom Inn Lodge Deluxe Room"
              eager
              className="h-full w-full"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 flex flex-col gap-1 text-white sm:bottom-5 sm:left-5 sm:right-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-medium text-[#E5C67D]">
                  Check-in {settings.checkInTime} · Check-out {settings.checkOutTime}
                </p>
                <p className="mt-0.5 font-display text-xl font-semibold sm:text-2xl">
                  Comfort. Like Home.
                </p>
              </div>
              <p className="shrink-0 font-mono-tabular text-xs font-medium text-stone-200 sm:text-sm">
                From ₹800 / night
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Two Branches Section */}
      <section id="locations" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
              Two Pune Locations
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-stone-950 sm:text-4xl dark:text-stone-50">
              Independent Branches, Consistent Hospitality
            </h2>
          </div>
          <p className="max-w-md text-sm text-stone-600 dark:text-stone-400">
            Live room availability counts, transparent branch-specific pricing, and an automatic 10% coupon discount on every booking.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
          {branches.map((branch) => {
            const branchRooms = rooms.filter((r) => r.branch_id === branch.id);
            const availableCount = branchRooms.filter((r) => r.status === 'available').length;
            const fullDayPrice = getBranchRate(branch.id, 'standard_full_day');
            const threeHourPrice = getBranchRate(branch.id, 'standard_three_hour');
            const branchPhoto =
              branch.slug === 'dhankawadi'
                ? images.find((i) => i.storage_path.includes('dhankawadi-exterior'))?.public_url ||
                  images[1]?.public_url
                : images.find((i) => i.storage_path.includes('nahre-modern-ac'))?.public_url ||
                  images[2]?.public_url;

            return (
              <div
                key={branch.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900/70"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-stone-900">
                  <RoomPhoto
                    src={branchPhoto}
                    alt={branch.name}
                    className="h-full w-full"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between text-white">
                    <div>
                      <p className="text-xs text-[#E5C67D]">
                        {branch.total_standard_rooms} Standard Rooms
                        {branch.has_pg ? ` · ${pgRooms.length} PG Rooms` : ''}
                      </p>
                      <h3 className="font-display text-2xl font-semibold">{branch.name}</h3>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-tabular text-xl font-semibold">
                        {formatINR(fullDayPrice)}
                      </p>
                      <p className="text-xs text-stone-300">Full-day stay</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-6">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-stone-600 dark:text-stone-300">
                      <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                        {availableCount} / {branchRooms.length} rooms ready now
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        3-Hour Stay: {formatINR(threeHourPrice)}
                      </span>
                      {branch.has_pg && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            PG Bed: {formatINR(getBranchRate(branch.id, 'pg_bed'))}/mo
                          </span>
                        </>
                      )}
                    </div>

                    <p className="flex items-start gap-2 text-sm text-stone-600 dark:text-stone-400">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C59B43]" />
                      <span>{branch.address}</span>
                    </p>
                    <p className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-400">
                      <Phone className="h-4 w-4 shrink-0 text-[#C59B43]" />
                      <span className="font-mono-tabular">{branch.phone}</span>
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-5 dark:border-stone-800">
                    <button
                      type="button"
                      onClick={() =>
                        navigate('booking', { branchId: branch.id })
                      }
                      className="rounded-lg bg-[#171412] px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 dark:bg-[#C59B43] dark:text-stone-950"
                    >
                      Book {branch.slug === 'dhankawadi' ? 'Dhankawadi' : 'Nahre'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(branch.slug === 'dhankawadi' ? 'dhankawadi' : 'nahre')
                      }
                      className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                    >
                      View Rooms &amp; Rates
                    </button>
                    <a
                      href={branch.maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[#9A7426] hover:underline dark:text-[#C59B43]"
                    >
                      <span>Maps</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Amenities & Hospitality */}
      <section className="border-y border-stone-200/80 bg-[#F3EFE8] py-16 dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
              Guest Amenities
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-stone-950 dark:text-stone-50">
              Everything Required for a Restful Stay
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Sparkles,
                title: 'Sanitized AC & Non-AC Rooms',
                desc: 'Freshly laundered linens, daily housekeeping, and spotless attached bathrooms with hot water geysers.',
              },
              {
                icon: Clock,
                title: 'Flexible 3-Hour & Full-Day Stays',
                desc: 'Choose quick 3-hour transit slots or standard 12:00 PM to 11:00 AM full-day accommodation.',
              },
              {
                icon: Shield,
                title: 'Safe, Family & Couple Friendly',
                desc: '24x7 staffed front desk with CCTV lobby monitoring and strict guest privacy standards.',
              },
              {
                icon: Wifi,
                title: 'High-Speed Wi-Fi & Smart TV',
                desc: 'Reliable broadband connectivity across rooms and Nahre PG study floors for remote work.',
              },
              {
                icon: Users,
                title: 'Dedicated Nahre PG Wing',
                desc: '5 organized PG rooms with 3 standard beds each and configurable extra beds near Zeal College Chowk.',
              },
              {
                icon: Building2,
                title: 'Corporate & Group Stays',
                desc: 'Transparent GST-ready digital receipts with QR confirmation for business travellers.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-stone-200/80 bg-white p-6 dark:border-stone-800 dark:bg-stone-900"
              >
                <item.icon className="h-5 w-5 text-[#C59B43]" />
                <h3 className="mt-3 text-base font-semibold text-stone-900 dark:text-stone-100">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Rooms & Banner Preview */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
              Inside Blossom Inn
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-stone-950 dark:text-stone-50">
              Featured Rooms &amp; Property Gallery
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('gallery')}
            className="text-sm font-medium text-[#9A7426] hover:underline dark:text-[#C59B43]"
          >
            View Full Gallery
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {images.slice(1, 7).map((img) => (
            <button
              key={img.id}
              type="button"
              onClick={() => navigate('gallery')}
              className="group overflow-hidden rounded-xl border border-stone-200 bg-white text-left transition hover:border-[#C59B43] dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="aspect-[16/10] overflow-hidden bg-stone-900">
                <RoomPhoto
                  src={img.public_url}
                  alt={img.title}
                  className="h-full w-full transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-4">
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {img.branch_id === DEFAULT_BRANCH_IDS.nahre ||
                  img.branch_id === '22222222-2222-4222-8222-222222222202'
                    ? 'Nahre Branch'
                    : 'Dhankawadi Branch'}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-stone-900 dark:text-stone-100">
                  {img.title}
                </p>
              </div>
            </button>
          ))}
        </div>

        {bannerImage && (
          <div className="mt-10 overflow-hidden rounded-2xl border border-stone-200 bg-stone-950 dark:border-stone-800">
            <RoomPhoto
              src={bannerImage}
              alt="Blossom Inn Official Promotional Showcase"
              isBanner
              className="h-56 w-full sm:h-72 lg:h-80"
            />
          </div>
        )}
      </section>

      {/* Customer Reviews + Add Feedback */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
              Guest Feedback
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-stone-950 dark:text-stone-50">
              Verified Reviews from Pune Guests
            </h2>
            <div className="mt-6 space-y-4">
              {reviews.slice(0, 4).map((rev) => {
                const branchName =
                  branches.find((b) => b.id === rev.branch_id)?.slug === 'nahre'
                    ? 'Nahre Branch'
                    : 'Dhankawadi Branch';
                return (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {rev.customer_name}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          {branchName} · {rev.stay_type}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 text-[#C59B43]">
                        {Array.from({ length: rev.rating }).map((_, idx) => (
                          <Star key={idx} className="h-4 w-4 fill-current" />
                        ))}
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
                      {rev.comment}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <form
              onSubmit={handleReviewSubmit}
              className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900"
            >
              <h3 className="font-display text-2xl font-semibold text-stone-950 dark:text-stone-50">
                Leave a Guest Review
              </h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Share your experience at Dhankawadi or Nahre.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Branch
                  </label>
                  <select
                    value={reviewForm.branch_id}
                    onChange={(e) =>
                      setReviewForm({ ...reviewForm, branch_id: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Your Name
                  </label>
                  <input
                    required
                    type="text"
                    value={reviewForm.customer_name}
                    onChange={(e) =>
                      setReviewForm({ ...reviewForm, customer_name: e.target.value })
                    }
                    placeholder="e.g. Aditya Kulkarni"
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Rating
                    </label>
                    <select
                      value={reviewForm.rating}
                      onChange={(e) =>
                        setReviewForm({ ...reviewForm, rating: Number(e.target.value) })
                      }
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                    >
                      <option value={5}>5 Stars</option>
                      <option value={4}>4 Stars</option>
                      <option value={3}>3 Stars</option>
                      <option value={2}>2 Stars</option>
                      <option value={1}>1 Star</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Stay Type
                    </label>
                    <select
                      value={reviewForm.stay_type}
                      onChange={(e) =>
                        setReviewForm({ ...reviewForm, stay_type: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                    >
                      <option>Full-Day Stay</option>
                      <option>Three-Hour Stay</option>
                      <option>PG Stay</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Review Comment
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={reviewForm.comment}
                    onChange={(e) =>
                      setReviewForm({ ...reviewForm, comment: e.target.value })
                    }
                    placeholder="Tell us about cleanliness, comfort, and service..."
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
                {reviewErr && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {reviewErr}
                  </p>
                )}
                {reviewMsg && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {reviewMsg}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="w-full rounded-lg bg-[#171412] py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-[#C59B43] dark:text-stone-950"
                >
                  {submittingReview
                    ? 'Submitting...'
                    : user
                    ? 'Submit Review'
                    : 'Sign In with Google & Submit Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
};

export const AboutPage: React.FC = () => {
  const { settings, branches, navigate } = useApp();
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div className="flex items-center gap-4">
        <img
          src={BLOSSOM_LOGO_PATH}
          alt="Blossom Inn Logo"
          className="h-16 w-auto rounded-xl bg-white p-2 border border-stone-200"
        />
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            About Us
          </p>
          <h1 className="font-display text-4xl font-semibold text-stone-950 dark:text-stone-50">
            {settings.brandName}
          </h1>
        </div>
      </div>

      <p className="text-base leading-relaxed text-stone-700 dark:text-stone-300">
        Blossom Inn Lodge operates two dedicated hospitality properties in South Pune — Dhankawadi
        and Nahre — designed around three principles: <strong>Comfort, Privacy, and Hospitality</strong>.
        Whether you need a peaceful full-day stay, a convenient 3-hour transit rest, or long-term
        PG accommodation near Zeal College Chowk, our trained front-desk team ensures spotless rooms
        and transparent pricing.
      </p>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {branches.map((b) => (
          <div
            key={b.id}
            className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900"
          >
            <h2 className="font-display text-2xl font-semibold">{b.name}</h2>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{b.address}</p>
            <p className="mt-2 font-mono-tabular text-sm font-medium text-stone-800 dark:text-stone-200">
              {b.phone} · {b.total_standard_rooms} Rooms {b.has_pg ? '· 5 PG Rooms' : ''}
            </p>
          </div>
        ))}
      </div>

      <div>
        <button
          type="button"
          onClick={() => navigate('booking')}
          className="rounded-lg bg-[#171412] px-6 py-3 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          Reserve Your Stay Now
        </button>
      </div>
    </div>
  );
};

export const BranchPage: React.FC<{ slug: 'dhankawadi' | 'nahre' }> = ({ slug }) => {
  const { branches, rooms, pgRooms, pricing, navigate } = useApp();
  const branch = branches.find((b) => b.slug === slug);

  const branchRooms = useMemo(
    () => rooms.filter((r) => r.branch_id === branch?.id),
    [rooms, branch]
  );
  const branchPricing = useMemo(
    () => pricing.filter((p) => p.branch_id === branch?.id),
    [pricing, branch]
  );
  const branchPgRooms = useMemo(
    () => pgRooms.filter((r) => r.branch_id === branch?.id),
    [pgRooms, branch]
  );

  if (!branch) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 text-center text-sm text-stone-500">
        Loading branch details...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-12">
      <div className="flex flex-col justify-between gap-6 border-b border-stone-200 pb-8 lg:flex-row lg:items-end dark:border-stone-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            Pune Branch · {branch.pincode}
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-stone-950 dark:text-stone-50">
            {branch.name}
          </h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-stone-600 dark:text-stone-400">
            <MapPin className="h-4 w-4 text-[#C59B43]" />
            <span>{branch.address}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('booking', { branchId: branch.id })}
            className="rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
          >
            Book Room at This Branch
          </button>
          <a
            href={branch.maps_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 dark:border-stone-700 dark:text-stone-200"
          >
            <span>Open Google Maps</span>
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>

      {/* Branch Pricing Schedule */}
      <section>
        <h2 className="font-display text-2xl font-semibold text-stone-950 dark:text-stone-50">
          Current Tariff Schedule
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {branchPricing.map((rule) => (
            <div
              key={rule.id}
              className="flex items-center justify-between rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900"
            >
              <div>
                <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  {rule.label}
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  {rule.is_enabled ? 'Active rate' : 'Currently disabled by Admin'}
                </p>
              </div>
              <p className="font-mono-tabular text-xl font-semibold text-[#9A7426] dark:text-[#C59B43]">
                {formatINR(rule.amount)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Standard Rooms Availability Summary (No room numbers shown to guests) */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-stone-950 dark:text-stone-50">
            Available Rooms ({branchRooms.filter((r) => r.status === 'available').length} of{' '}
            {branchRooms.length} Available Now)
          </h2>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            10% Coupon Discount (BLOSSOM10) Applied at Booking
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
          {Array.from(
            branchRooms.reduce((map, room) => {
              const key = room.room_type;
              const existing = map.get(key) || { sample: room, total: 0, available: 0 };
              existing.total += 1;
              if (room.status === 'available') existing.available += 1;
              map.set(key, existing);
              return map;
            }, new Map<string, { sample: Room; total: number; available: number }>())
          ).map(([roomType, group]) => (
            <div
              key={roomType}
              className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="aspect-[16/9] overflow-hidden bg-stone-900">
                <RoomPhoto
                  src={group.sample.image_url}
                  alt={roomType}
                  className="h-full w-full"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
                      {roomType}
                    </span>
                    <span
                      className={`font-mono-tabular text-xs font-semibold ${
                        group.available > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {group.available} / {group.total} Available Now
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
                    {group.sample.is_ac ? 'Air-Conditioned' : 'Non-AC Ventilated'} · Max{' '}
                    {group.sample.max_guests} guests · Assigned privately at reception
                  </p>
                  <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                    {group.sample.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      navigate('room-details', { branchId: branch.id, room: group.sample })
                    }
                    className="flex-1 rounded-lg border border-stone-300 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200"
                  >
                    View Amenities
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate('booking', { branchId: branch.id, room: group.sample })
                    }
                    className="flex-1 rounded-lg bg-[#171412] py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
                  >
                    Book {group.sample.is_ac ? 'AC Room' : 'Room'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* PG Availability Summary for Nahre (No PG room numbers exposed to customers) */}
      {branch.has_pg && (
        <section>
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-2xl font-semibold text-stone-950 dark:text-stone-50">
                  Nahre PG Wing Availability
                </h2>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                  Clean student &amp; working-professional PG rooms with Wi-Fi, wardrobe, study desk, and RO water.
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="font-mono-tabular text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                  {branchPgRooms.reduce(
                    (sum, pg) =>
                      sum +
                      (pg.beds || []).filter(
                        (b) => b.status === 'available' && (!b.is_extra_bed || b.is_permitted)
                      ).length,
                    0
                  )}{' '}
                  Beds Available Now
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Across {branchPgRooms.length} PG Suites · Room assigned at check-in
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 dark:border-stone-800">
              <p className="text-xs text-stone-600 dark:text-stone-400">
                10% coupon discount (BLOSSOM10) automatically applied on PG reservations.
              </p>
              <button
                type="button"
                onClick={() => navigate('booking', { branchId: branch.id })}
                className="rounded-lg bg-[#171412] px-5 py-2.5 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                Book PG Bed or Full Suite
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

export const RoomDetailsPage: React.FC = () => {
  const { selectedRoom, rooms, branches, pricing, navigate } = useApp();
  const room: Room | undefined = selectedRoom || rooms[0];

  if (!room) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm">
        Room details unavailable.
      </div>
    );
  }

  const branch = branches.find((b) => b.id === room.branch_id);
  const fullDay = pricing.find(
    (p) => p.branch_id === room.branch_id && p.category === 'standard_full_day'
  );
  const threeHour = pricing.find(
    (p) => p.branch_id === room.branch_id && p.category === 'standard_three_hour'
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={() =>
          navigate(branch?.slug === 'nahre' ? 'nahre' : 'dhankawadi')
        }
        className="text-xs font-medium text-[#9A7426] hover:underline dark:text-[#C59B43]"
      >
        Back to {branch?.name}
      </button>

      <div className="mt-4 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 lg:col-span-7 dark:border-stone-800">
          <RoomPhoto
            src={room.image_url}
            alt={room.room_type}
            className="h-80 w-full lg:h-full lg:min-h-[380px]"
          />
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-5 dark:border-stone-800 dark:bg-stone-900">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {branch?.name} ·{' '}
                {
                  rooms.filter(
                    (r) =>
                      r.branch_id === room.branch_id &&
                      r.room_type === room.room_type &&
                      r.status === 'available'
                  ).length
                }{' '}
                Rooms Available Now
              </p>
              <h1 className="mt-1 font-display text-3xl font-semibold text-stone-950 dark:text-stone-50">
                {room.room_type}
              </h1>
            </div>

            <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-300">
              {room.description}
            </p>

            <div className="space-y-2 border-y border-stone-100 py-4 text-sm dark:border-stone-800">
              <div className="flex justify-between">
                <span className="text-stone-500">Full-Day Tariff (12 PM – 11 AM)</span>
                <span className="font-mono-tabular font-semibold">
                  {formatINR(fullDay?.amount || 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Three-Hour Short Stay</span>
                <span className="font-mono-tabular font-semibold">
                  {formatINR(threeHour?.amount || 0)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Coupon Discount (BLOSSOM10)</span>
                <span className="font-mono-tabular font-semibold">10% OFF Always</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Maximum Occupancy</span>
                <span className="font-mono-tabular font-semibold">
                  {room.max_guests} Guests
                </span>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Included Amenities
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-stone-700 dark:text-stone-300">
                {room.amenities.map((a) => (
                  <div key={a} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#C59B43]" />
                    <span>{a}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              navigate('booking', { branchId: room.branch_id, room })
            }
            className="mt-6 w-full rounded-lg bg-[#171412] py-3 text-sm font-semibold text-white transition hover:bg-stone-800 dark:bg-[#C59B43] dark:text-stone-950"
          >
            Book {room.room_type}
          </button>
        </div>
      </div>
    </div>
  );
};

export const GalleryPage: React.FC = () => {
  const { images, branches } = useApp();
  const [filter, setFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return images;
    return images.filter((i) => i.category === filter);
  }, [images, filter]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            Property Photographs
          </p>
          <h1 className="mt-1 font-display text-4xl font-semibold text-stone-950 dark:text-stone-50">
            Blossom Inn Gallery
          </h1>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg bg-stone-200/70 p-1 dark:bg-stone-800">
          {[
            { id: 'all', label: 'All' },
            { id: 'room', label: 'Rooms' },
            { id: 'reception', label: 'Reception' },
            { id: 'exterior', label: 'Exteriors' },
            { id: 'gallery', label: 'Facilities' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                filter === tab.id
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-900 dark:text-stone-100'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((img) => {
          const branchLabel =
            img.branch_id === DEFAULT_BRANCH_IDS.nahre ||
            img.branch_id === '22222222-2222-4222-8222-222222222202'
              ? 'Nahre Branch'
              : 'Dhankawadi Branch';
          return (
            <div
              key={img.id}
              className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="aspect-[16/10] bg-stone-900">
                <RoomPhoto
                  src={img.public_url}
                  alt={img.title}
                  isBanner={img.category === 'banner'}
                  className="h-full w-full"
                />
              </div>
              <div className="p-4">
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {branchLabel} · {img.category}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-stone-900 dark:text-stone-100">
                  {img.title}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { branches, settings } = useApp();
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
          24x7 Reception Support
        </p>
        <h1 className="mt-1 font-display text-4xl font-semibold text-stone-950 dark:text-stone-50">
          Contact {settings.brandName}
        </h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Reach either branch desk directly by phone, WhatsApp, or Google Maps directions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        {branches.map((branch) => (
          <div
            key={branch.id}
            className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <h2 className="font-display text-2xl font-semibold">{branch.name}</h2>
            <p className="flex items-start gap-2.5 text-sm text-stone-600 dark:text-stone-300">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C59B43]" />
              <span>{branch.address}</span>
            </p>
            <p className="flex items-center gap-2.5 text-sm text-stone-600 dark:text-stone-300">
              <Phone className="h-4 w-4 shrink-0 text-[#C59B43]" />
              <span className="font-mono-tabular">{branch.phone}</span>
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={`https://wa.me/${branch.whatsapp}?text=${encodeURIComponent(
                  `Hello Blossom Inn (${branch.slug}), I would like to inquire about room availability.`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Chat on WhatsApp
              </a>
              <a
                href={branch.maps_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-200"
              >
                <span>Open in Google Maps</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-stone-200 bg-[#F3EFE8] p-6 text-sm dark:border-stone-800 dark:bg-stone-900/60">
        <p className="font-semibold text-stone-900 dark:text-stone-100">
          Central Guest Desk Email: {settings.supportEmail}
        </p>
        <p className="mt-1 text-stone-600 dark:text-stone-400">
          Standard Full-Day Check-In: {settings.checkInTime} · Standard Check-Out:{' '}
          {settings.checkOutTime}
        </p>
      </div>
    </div>
  );
};
