#!/usr/bin/env node
/**
 * Release-only legal draft gate.
 *
 * The default `pnpm test` suite intentionally stays green while shipped draft
 * legal decks (fr-FR, it-IT, de-DE) remain in DRAFT: their `draftNotice` leaves
 * are part of the interim catalog contract and must remain until human legal
 * review signs off. This gate is the release blocker: it fails as soon as ANY
 * shipped locale's resolved legal document still carries a non-empty
 * `draftNotice`.
 *
 * Run explicitly with `pnpm test:legal-release` (or the node command). It is
 * deliberately NOT chained into `pnpm test`.
 */
import { resolveNamespace } from './lib/i18n-chain.mjs';

const SHIPPED_LOCALES = [
  'en',
  'es-419',
  'es-AR',
  'es-ES',
  'pt-BR',
  'pt-PT',
  'fr-FR',
  'it-IT',
  'de-DE',
];
const DOCUMENTS = ['privacy', 'terms'];

const drafts = [];
for (const locale of SHIPPED_LOCALES) {
  const legal = resolveNamespace(locale, 'legal');
  for (const doc of DOCUMENTS) {
    const notice = legal[doc]?.draftNotice;
    if (typeof notice === 'string' && notice.trim().length > 0) {
      drafts.push(`${locale}/${doc}: ${notice.trim()}`);
    }
  }
}

if (drafts.length > 0) {
  console.error('[legal-release] BLOCKED — draftNotice present in shipped legal catalogs:');
  for (const draft of drafts) console.error(`  - ${draft}`);
  console.error('[legal-release] Clear each draftNotice after legal review, regenerate mirrors, then re-run this gate.');
  process.exit(1);
}

console.log('[legal-release] PASS — no shipped legal catalog carries a draftNotice.');
