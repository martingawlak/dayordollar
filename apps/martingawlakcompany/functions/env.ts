import type { SsoEnv } from "@mgc/sso";
import type { AccountsBinding } from "./account-panel";

export interface Env extends SsoEnv {
  STRIPE_SECRET_KEY: string;
  /**
   * "1": signed-in buyers check out as their one Stripe Customer shared with
   * the other sites (functions/api/checkout.ts). Unset: as today, by email.
   * Turn on only after the key gains Customers: Write.
   */
  STRIPE_SHARED_CUSTOMER?: string;
  /** The accounts Worker's private Mailer entrypoint (Cloudflare Email Sending). */
  /** The accounts Worker's private Members entrypoint: the shared Inbox (functions/account-panel.ts). */
  INBOX?: AccountsBinding;
  /** The Range Desk (/desk/, functions/desk-lib.ts): the emails allowed in, comma-separated. Unset = nobody. */
  DESK_ADMINS?: string;
  /** The Range Desk's drawings. Unset: the page keeps them in the browser only. */
  DESK?: KVNamespace;
  /** Signups from the cigar lounge page (functions/lounge-lib.ts). */
  LOUNGE?: D1Database;
  /** The radio's songs and song list (functions/radio-lib.ts, filled by scripts/radio/sync.py). Unset: no radio. */
  RADIO?: R2Bucket;
  MAILER: { contact(m: { name: string; email: string; phone: string; message: string }): Promise<boolean> };
}
