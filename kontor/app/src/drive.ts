// Den rene Drive-klienten deles med Skjold Drive-appen: drive/app/src/core er ren TypeScript uten React Native og uten
// npm-pakker, så den importeres direkte i stedet for å kopieres (metro.config.js lar Metro se mappa). Det som bruker
// React Native (innloggingen, lagringen) ligger i denne appen, fordi nøklene, skjemaet og navnet er Kontor sine.
export { ApiError, DriveClient, normalizeUrl, ROOT_ID, type Ref } from '../../../drive/app/src/core/client';
export { base64url } from '../../../drive/app/src/core/pkce';
export { cleanPath, joinPath } from '../../../drive/app/src/core/paths';
export type { Entry, Me } from '../../../drive/app/src/core/types';
