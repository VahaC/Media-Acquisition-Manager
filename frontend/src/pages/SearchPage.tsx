import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { SearchView } from '@/components/search/SearchView'
import '@/styles/settings-list.css' // .settings-* — the page's column and its header

/**
 * MAM-12 — the Search page: a title looked for in the library and in every enabled release source at
 * once. Its heading, over the search and its results (SearchView), which a recommendation's Releases
 * dialog shows too. The page's address is the search alone: `?q=` until it is made, then `?id=`.
 */
export function SearchPage() {
  const { t } = useTranslation('search')
  const [, setSearchParams] = useSearchParams()

  return (
    <div className="settings-page">
      <div className="settings-header">
        <div className="settings-intro">
          <h1 className="settings-title">{t('title')}</h1>
          <p className="settings-lead">{t('lead')}</p>
        </div>
      </div>

      <SearchView onSearched={(id, replace) => setSearchParams({ id }, { replace })} />
    </div>
  )
}
