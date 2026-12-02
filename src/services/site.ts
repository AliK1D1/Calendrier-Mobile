/** Adresse du site web (même app, mêmes comptes) : liens d'invitation et « Ouvrir sur le site ». */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? "https://calendrier-opal.vercel.app").replace(/\/+$/, "");

/** Politique de confidentialité (page /a-propos du site), exigée par l'App Store dans l'app. */
export const PRIVACY_URL = `${SITE_URL}/a-propos`;
