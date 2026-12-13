import { BRAND } from '../../brand'

// The final wording comes from the launch plan's legal work; these pages hold its place.
export function Legal({ which }: { which: 'privacy' | 'terms' }) {
  return (
    <div className="help">
      <h1>{which === 'privacy' ? 'Privacy policy' : 'Terms of use'}</h1>
      <p>The full {which === 'privacy' ? 'privacy policy' : 'terms'} for {BRAND.name} will be published here before sign-ups open.</p>
    </div>
  )
}
