# FGBF notifications — setup and rollout

This is optional OneSignal **Web Push**, not native App Store push. The installed PWA and desktop website use the same site. iOS/iPadOS 16.4+ requires adding FGBF to Home Screen and opening it there. Android and supported desktop browsers use browser notification permission. Each owner must opt in on each device.

## Install after merge

1. Create a free OneSignal Web Push app, select **Custom Code**. Website origin: https://arehman1998.github.io (origin, not a separate native iOS app). Set the default notification icon to https://arehman1998.github.io/fgbf/icons/icon-192.png. Disable welcome notification and automatic permission prompts in the dashboard if offered. The SDK supplies custom worker path/scope; do not register it at the existing PWA worker scope.
2. In [FGBF Apps Script editor](https://script.google.com/home/projects/1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD/edit), create **Push.gs** and update matching files Code.gs, Lineups.gs, Discord.gs, Trades.gs, Moves.gs and Audit.gs from GitHub main. Save all. Do not run setup functions or recreate triggers.
3. Project Settings → Script properties: **add** ONESIGNAL_APP_ID (public UUID), ONESIGNAL_REST_API_KEY (secret App API key from OneSignal Keys & IDs), PUSH_MODE=test. Preserve all existing properties: do not save a stale property form. Never commit or send the REST key to chat. No access to roster, claims, PINs, or spreadsheet data is granted to OneSignal.
4. Run previewFgbfPush (read-only, no messages), verify test mode. Deploy → Manage deployments → edit existing web app → New version → Deploy, with the same URL (required for new config and enrollment routes).
5. Ensure https://arehman1998.github.io/fgbf/push/onesignal/OneSignalSDKWorker.js serves JS. Open FGBF (iOS Home Screen app) → sign in as AR → Alerts → Set up / manage notifications → Enable notifications → Allow. Test enrollment is AR only.
6. Run previewFgbfPush again. Run sendFgbfPushTest **once** from the editor; verify the notification arrives with the app closed, and tapping it opens Alerts. Test each target device/browser type separately. API acceptance alone does not prove actual delivery.
7. Only after confirmation, change PUSH_MODE to live. Each owner signs in and explicitly enables notifications. No need to change any trigger. The existing 5-minute Discord tick sends up to two queued events per run after existing jobs. Delivery depends on platform permissions/network, not instantaneous. If interrupted an event can be delayed or expire; no league automation is retried by push.
8. Turn off on a device from Alerts → Set up / manage notifications → Turn off notifications. Device/browser OS settings can also disable push. Shared devices should opt out before sharing. An owner who has changed browsers or cleared data should enroll again. There is a 12-device cap per owner; commissioner can remove old push:device properties individually after confirming device identity.

## Event routing

- League: hourly-before-lock reminder, trade review and veto/cancel/processed, free agency, weekly final.
- Owner-only: game day (once per ET day, about 15 minutes before the first series with one of that owner's starters; Discord.gs `gameDayPush_`), incoming offer, waiver results (won/lost), pro roster status change, automatic bench substitution.
- Not sent: individual maps, provisional scores, private proposal details, draft claims, roster-rule warnings, audit holds, individual votes, daily marketing. Dedupe uses event IDs and OneSignal UUID idempotency keys; no past notification import. Subscription IDs are not exposed by the public feed. No event content contains owners' PINs, identities, player names, offers or claims.
- All notifications open the relevant tab; the existing PIN checks still protect private details. This is coarse, all-important-events opt-in per device, not separate category toggles.
- Device enrollment is persistent intentionally, separate from the tab-local PIN session. A shared device can change enrollment only by explicitly opting in with the new owner's PIN.
- The OneSignal SDK is loaded only when a user chooses to set up/manage on Alerts. No signup popup on page load. The app ID is fetched via pushConfig; the secret API key stays server-side.

## Rollback / troubleshooting

Set PUSH_MODE=off (default when missing). No new notifications are queued or sent. Existing queued events expire; do not replay them. Existing Discord, scoring and owner flows remain active. Browser-side opt-out still works from OS settings if the service is disabled. Restore previous web app deployment version if the new route causes a regression; saved trigger code can be reverted from GitHub history without changing triggers or scoring. Website rollback through a revert PR, but keep the OneSignal worker URL available so subscribed devices do not lose their worker unexpectedly.

OneSignal docs: https://documentation.onesignal.com/docs/en/onesignal-service-worker ; https://documentation.onesignal.com/docs/en/web-sdk-reference ; https://documentation.onesignal.com/reference/push-notification .
