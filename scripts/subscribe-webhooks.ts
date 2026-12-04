/**
 * Subscribes the Instagram account to the webhook fields the automations
 * runner handles (comments, messages, messaging_postbacks).
 *
 *   pnpm ig:subscribe          subscribe, then print what Meta has on record
 *   pnpm ig:subscribe --check  only print what Meta has on record
 *
 * Saving the Callback URL in the Meta dashboard is a separate, earlier step:
 * this tells Meta which ACCOUNT's events to send there.
 */
import { checkSubscription, subscribeAccount } from '../src/lib/automations/webhook';

const result = process.argv.includes('--check') ? await checkSubscription() : await subscribeAccount();
console.log(result);
if (!result.ok) {
  console.error(
    '\nSubscription failed. Check that the token carries instagram_business_basic plus ' +
      'instagram_business_manage_comments and instagram_business_manage_messages, and that a ' +
      'Callback URL is saved under Instagram -> API setup -> Configure webhooks.',
  );
}
process.exit(result.ok ? 0 : 1);
