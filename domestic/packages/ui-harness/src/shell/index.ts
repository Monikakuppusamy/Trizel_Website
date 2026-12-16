/** The shared desk shell. Importing from here also loads shell.css. */
import './shell.css';
export { AppShell } from './AppShell';
export { TrizelLogo } from './TrizelLogo';
export { UserMenu } from './UserMenu';
export type { UserMenuTools } from './UserMenu';
export { Notice } from './Notice';
export { LoadState } from './LoadState';
export { ConfirmDialog, useConfirm } from './ConfirmDialog';
export type { ConfirmRequest } from './ConfirmDialog';
export { MeProvider, useMe, useCanRunOps, useReceivables, receivablesOf } from './MeContext';
export { shownStatus } from './submissionStatus';
export { BLANK_SEAT, DEMO_CONVENIENCE } from './demo';
export { istStamp, istLong } from './format';
export {
  ApiError, authedFetch, authHeaders, currentSession, getMe, onSessionExpired, signIn, signOut,
  platformSignInAvailable, signInWithPlatform, submitAuthenticatorCode, chooseCompany, companiesOnOffer,
  endSessionOnPageHide,
} from './session';
export type { Me, DeskSession, Seat, PlatformStep } from './session';
