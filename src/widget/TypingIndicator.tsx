import { t } from '../core/i18n'

export function TypingIndicator() {
  return (
    <div class="tk-typing" aria-label={t('typing')}>
      <i></i>
      <i></i>
      <i></i>
    </div>
  )
}
