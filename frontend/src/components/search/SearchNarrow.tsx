import { useId, useRef, type FormEvent, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { seasonName } from '@/lib/library-episodes'
import type { SearchRequest, SearchResponse } from '@/lib/types'
import '@/styles/auth.css' // .auth-field — the label over each field of the form, as the dialogs lay them out
import '@/styles/search.css' // .search-narrow, .search-results-*, .search-form*, .search-badges

/** The form's fields, as typed. MAM-16 — the title is typed in the header, so it has none. */
export interface NarrowFields {
  year: string
  /** MAM-32 */
  season: string
  imdbId: string
  tmdbId: string
}

interface SearchNarrowProps {
  /** The search on screen, else the one being made: its title, and what narrows it. */
  search: SearchResponse | SearchRequest
  searching: boolean
  /** Whether the form is open; the parent folds it once Apply's search is on screen. */
  open: boolean
  onToggle: () => void
  /** The button that opens the form, which takes the focus when the parent folds it. */
  toggleRef: Ref<HTMLButtonElement>
  fields: NarrowFields
  onEdit: (changes: Partial<NarrowFields>) => void
  onApply: () => void
}

/**
 * What was searched for, over its results: the title, what already narrows it (the year, the season, the
 * ids), and Narrow, which opens the form that changes them. The form is folded because the releases are
 * what people come for, and it took the room above them; what narrows the search stays on the line, so
 * nothing folded acts in silence.
 */
export function SearchNarrow({ search, searching, open, onToggle, toggleRef, fields, onEdit, onApply }: SearchNarrowProps) {
  const { t } = useTranslation(['search', 'library'])
  const formId = useId()
  const firstField = useRef<HTMLInputElement>(null)
  const identifier = (scheme: 'Imdb' | 'Tmdb' | 'TmdbTv', value: string) =>
    t('library:work.identifier', { scheme: t(`library:schemes.${scheme}`), value })
  // The show's id has no field (it comes with a recommendation), but it narrows the search all the same.
  const narrowedBy = [
    search.year != null && t('form.byYear', { year: search.year }),
    search.season != null && seasonName(Number(search.season)),
    search.imdbId != null && identifier('Imdb', search.imdbId),
    search.tmdbId != null && identifier('Tmdb', search.tmdbId),
    search.tmdbTvId != null && identifier('TmdbTv', search.tmdbTvId),
  ].filter((chip) => chip !== false)

  const toggle = () => {
    // At once, so the first field is there to take the focus; there is none once it is folded.
    flushSync(onToggle)
    firstField.current?.focus()
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onApply()
  }

  return (
    <div className="search-narrow">
      <div className="search-results-head">
        <p className="search-results-for">
          {/* The title is a child of the markup, never a value Trans fills in: with escaping off
              (i18n.ts), a title holding "<strong>" or "{{text}}" would become markup or a
              placeholder instead of showing those characters. */}
          <Trans
            t={t}
            i18nKey="form.resultsFor"
            components={{ strong: <strong />, text: <span>{search.text}</span> }}
          />
        </p>
        {narrowedBy.length > 0 && (
          <ul className="search-badges" aria-label={t('form.narrowedBy')}>
            {narrowedBy.map((chip) => (
              <li key={chip}><span className="ui-badge ui-badge-outline">{chip}</span></li>
            ))}
          </ul>
        )}
        <Button
          ref={toggleRef}
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={open}
          aria-controls={open ? formId : undefined}
          onClick={toggle}
        >
          {open
            ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
          {t('form.narrow')}
        </Button>
        {/* Always there, so a screen reader hears the words that come into it. */}
        <span className="search-results-status" role="status">
          {searching && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {searching && t('form.submitting')}
        </span>
      </div>
      {open && (
        // noValidate: the rules live on the server, and its sentence is the one to show.
        <form id={formId} className="search-form" noValidate onSubmit={submit}>
          <div className="search-form-fields">
            <label className="auth-field">
              <span className="ui-label">{t('form.year')}{' '}{t('form.optional')}</span>
              <Input
                ref={firstField}
                value={fields.year}
                placeholder={t('form.yearPlaceholder')}
                inputMode="numeric"
                autoComplete="off"
                onChange={(event) => onEdit({ year: event.target.value })}
              />
            </label>
            <label className="auth-field">
              <span className="ui-label">{t('form.season')}{' '}{t('form.optional')}</span>
              <Input
                value={fields.season}
                placeholder={t('form.seasonPlaceholder')}
                inputMode="numeric"
                autoComplete="off"
                onChange={(event) => onEdit({ season: event.target.value })}
              />
            </label>
            <label className="auth-field">
              <span className="ui-label">{t('form.imdbId')}{' '}{t('form.optional')}</span>
              <Input
                value={fields.imdbId}
                placeholder={t('form.imdbIdPlaceholder')}
                autoComplete="off"
                onChange={(event) => onEdit({ imdbId: event.target.value })}
              />
            </label>
            <label className="auth-field">
              <span className="ui-label">{t('form.tmdbId')}{' '}{t('form.optional')}</span>
              <Input
                value={fields.tmdbId}
                placeholder={t('form.tmdbIdPlaceholder')}
                inputMode="numeric"
                autoComplete="off"
                onChange={(event) => onEdit({ tmdbId: event.target.value })}
              />
            </label>
            <Button type="submit" variant="outline" disabled={searching}>
              {searching && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              {t('form.apply')}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
