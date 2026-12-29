import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { AppLogo } from '@/components/AppLogo'
import { HeaderSearch } from '@/components/HeaderSearch'
import { OfflineStrip } from '@/components/OfflineStrip'
import { RouteErrorBoundary } from '@/components/RouteErrorBoundary'
import { UserMenu } from '@/components/UserMenu'
import { useAuthStore } from '@/lib/auth-store'
import { formatNumber } from '@/lib/format'
import { navItemsFor, type NavItem } from '@/lib/nav-items'
import { useJobCounts, useRecommendationSettings } from '@/lib/queries'
import { enabledTabs } from '@/lib/recommendations'
import { TO_PAGE_TOP, usePageTop } from '@/lib/use-page-top'
import '@/styles/app-layout.css' // .app-* — the header, its nav links and the content column around every page

/**
 * The shell every page renders in: a header that stays at the top of the window, with the app name
 * and the running version and — once signed in — the search field, the header links of the shared
 * nav list (MAM-8: Library, MAM-34: the owner's TMDb page after it, then MAM-14: Jobs) and the user
 * menu, and the page itself in `<main>`.
 * Pages are lazy, so the Suspense boundary sits here, around the outlet only — the header stays put
 * while a page's code loads. MAM-16 — while the server can't be reached, a strip under the header
 * says so, and stays at the top with it.
 *
 * A page that crashes is caught here too, so its fallback fills `<main>` and the header (the way
 * back home) stays on screen. The boundary around the whole router in App.tsx is only for a
 * failure in this shell itself.
 *
 * MAM-33 — the Recommendations link goes once the user's settings say all four of their tabs are off:
 * the page would only say so. It stays while they load and when they can't be read, as a failed read
 * must not hide a feature.
 *
 * The Jobs link counts the user's jobs that wait for their decision, on every page: nothing else says so
 * away from the Jobs page. A page opened by a link starts at its top (usePageTop), and a header link
 * brings the page already on screen back to its top too.
 */
export function AppLayout() {
  const { t } = useTranslation()
  usePageTop()
  const user = useAuthStore((state) => state.user)
  const recommendationSettings = useRecommendationSettings(user !== null)
  const recommendationsOff = recommendationSettings.data !== undefined
    && enabledTabs(recommendationSettings.data).length === 0
  const jobCounts = useJobCounts(user !== null)
  // Nothing while unknown, and nothing once a refresh failed: an old count could send them for nothing.
  const jobsWaiting = jobCounts.isSuccess ? jobCounts.data.needsYouCount : 0

  return (
    <div className="app-shell">
      {/* MAM-16 — one sticky block, so the strip stays directly under the header whatever height
          the header takes (a second row on a phone). */}
      <div className="app-top">
        <header className="app-header">
          <Link to="/" state={TO_PAGE_TOP} className="app-brand" title={t('versionTitle')}>
            <AppLogo />
            {/* MAM-16 — the version under the name. Blocks rather than spans, so the link is named
                "Media Acquisition Manager v0.1.0" with the space a screen reader needs between them. */}
            <div className="app-brand-text">
              <div className="app-brand-name">{t('appName')}</div>
              <div className="app-brand-version">{t('version', { version: __APP_VERSION__ })}</div>
            </div>
          </Link>
          {user && (
            <>
              <div className="app-header-center">
                <HeaderSearch />
                <nav className="app-nav" aria-label={t('nav.label')}>
                  {/* MAM-16 — the field stands in for MAM-12's Search link, which the list keeps as
                      the page's entry. */}
                  {navItemsFor('header', user)
                    .filter(({ path }) => path !== '/search' && !(recommendationsOff && path === '/recommendations'))
                    .map((item) => (
                      <HeaderLink key={item.path} item={item} waiting={item.path === '/jobs' ? jobsWaiting : 0} />
                    ))}
                </nav>
              </div>
              <div className="app-header-end">
                <UserMenu user={user} />
              </div>
            </>
          )}
        </header>
        <OfflineStrip />
      </div>
      <main className="app-main">
        <Suspense fallback={<p className="app-loading">{t('loading')}</p>}>
          <RouteErrorBoundary>
            <Outlet />
          </RouteErrorBoundary>
        </Suspense>
      </main>
    </div>
  )
}

// ── a header link ──

/** The highest count the badge shows; past it, "99+". */
const MAX_SHOWN = 99

/** One page's link, with how many things on that page wait for the user, if any do. */
function HeaderLink({ item: { path, labelKey, icon: Icon, end }, waiting }: { item: NavItem; waiting: number }) {
  const { t } = useTranslation()
  // The badge is a bare number, and would be the link's whole name once a narrow screen hides the label.
  const name = waiting > 0 ? t('nav.jobsWaiting', { count: waiting, value: formatNumber(waiting) }) : undefined

  return (
    // The title names the link once a narrow screen hides its label.
    <NavLink to={path} end={end} state={TO_PAGE_TOP} className="app-nav-link" title={name ?? t(labelKey)} aria-label={name}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="label-text">{t(labelKey)}</span>
      {waiting > 0 && (
        <span className="app-nav-count" aria-hidden="true">
          {waiting > MAX_SHOWN ? t('nav.countOver', { value: formatNumber(MAX_SHOWN) }) : formatNumber(waiting)}
        </span>
      )}
    </NavLink>
  )
}
