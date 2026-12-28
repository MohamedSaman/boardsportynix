import type { Player } from '../types';

const REASONS: Record<string, string> = {
  matched: 'Matched with a Sportynix app account. Waiting for board approval.',
  no_account: 'No Sportynix app account uses this phone number yet.',
  under_13: 'Under 13. The Sportynix app does not accept this player yet.',
  phone_not_verified: 'Has an app account, but the phone number is not verified by OTP.',
  id_not_entered: 'Has an app account, but has not entered a NIC or Board ID in the app.',
  id_mismatch: "The NIC or Board ID entered in the app is different from the board's.",
  wrong_id_type: 'Entered the wrong type of ID in the app (NIC instead of Board ID, or the reverse).',
  several_accounts: 'More than one app account uses this phone number.',
  account_already_linked: 'This app account is already linked to another board player.',
  different_account: 'The new NIC belongs to a different app account from the one already linked.',
  incomplete_board_details: 'Needs a valid phone number and NIC on the board record.'
};

export const WARNING_LABELS: Record<string, string> = {
  email_mismatch: 'Emails are different',
  email_missing_on_board: 'No email on the board record',
  email_missing_in_app: 'No email on the app account',
  email_hidden_by_apple: 'Email hidden by Apple sign-in',
  name_differs: 'Names are different',
  dob_differs: 'Dates of birth are different'
};

/** One sentence explaining where this player is in verification. */
export function verificationMessage(player: Player): string {
  if (player.appVerified) {
    if (player.appAccountMissing) return 'The linked Sportynix app account no longer exists. Check with the player.';
    if (player.nicUpgrade) return `New NIC ${player.nicUpgrade.nic} is waiting to be matched and approved.`;
    return `Approved by ${player.verifiedBy || 'the board'}.`;
  }
  if (player.verificationStatus === 'Rejected') return `Rejected: ${player.verificationNote || 'no reason given'}`;
  return REASONS[player.verificationReason || ''] || 'Not checked with the Sportynix app yet.';
}
