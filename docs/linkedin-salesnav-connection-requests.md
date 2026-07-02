# LinkedIn SalesNav Connection Requests

Operational note from the 2026-07-02 LinkedIn outreach run.

## Source of truth

HubSpot and oXRM together remain the source of truth for recipient state, dedupe, claims, weekly caps, message text, visible evidence, and final outcomes.

Sales Navigator fresh lists may be used only as the visible intake surface. A SalesNav row is not a queue item by itself. Before a visible request is sent, the person must be represented in both HubSpot and oXRM with campaign/list metadata and the exact planned connection note.

## Visible execution result states

After each visible LinkedIn attempt, oXRM must be reconciled immediately:

- `invited_connect_note`: the visible native LinkedIn UI changed to `Pending` after sending the note-backed connection request.
- `skipped`: no request was sent. Include a concrete reason such as `connect_button_not_found`, `visible_salesnav_activity_not_eligible`, or a LinkedIn warning/limit.

Do not leave records in `claimed` after a visible attempt finishes or fails. If the browser path fails before a send, reconcile the record to `skipped` in both HubSpot and oXRM.

## UI finding

Sales Navigator lead profiles can show only `Message` even for 2nd/3rd degree leads. For connection requests, the working visible path was:

1. Use the SalesNav fresh-list row as intake.
2. Open native LinkedIn people search for the same person through the noVNC browser.
3. Click the visible `Connect` button when the native result exposes it.
4. Add the approved note and click visible `Send`.
5. Record the result as `invited_connect_note` only after the UI shows `Pending`.

The browser automation may use read-only inspection to locate controls, but LinkedIn navigation, clicks, typing, and sends must occur through the visible noVNC browser.
