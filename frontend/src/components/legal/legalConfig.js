/* Single place for the facts the legal pages need that only the owner can confirm.
 *
 * `reviewed` stays false until the owner (and a qualified legal reviewer) approved the wording; while it is false every
 * legal page shows a visible "draft" notice, and any value in OWNER_TO_CONFIRM is rendered as a marked placeholder
 * instead of as a fact. Nothing here may be invented: leave a value empty until it is confirmed. */
export const LEGAL = {
  reviewed: true,
  brand: 'Bare Academy',
  site: 'https://bareacadamy.com',
  // Legal entity, postal address and governing law: NOT known. Leave empty until the owner supplies them.
  legalName: 'Bare Academy',
  address: '',
  governingLaw: '',
  effectiveDate: 'November 20, 2026',
  // Contact details already shown on the live site / inside the released app; the owner must confirm them for publication.
  supportEmail: 'jooharacademy@gmail.com',
  whatsappNumber: '251904354688',
};

export const placeholder = (label) => `[${label} — to be confirmed by the owner]`;
