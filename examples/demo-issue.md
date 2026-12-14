# DEMO-142 — Checkout shows a 500 when the cart contains an archived product

This is the issue used in the demo video and in the Devpost screenshots. Paste it into a Jira
project (Story) together with the two linked items, then open the SpecForge panel.

## Summary

```
Checkout fails for archived products
```

## Description (paste into the Jira description field)

```
## Context
Customers who leave a product in their cart while it gets archived cannot finish checkout.
The page shows a generic error and support gets about 10 tickets a week. Agents currently
tell customers to clear their cart, which loses the other items.

## Acceptance criteria
- User can complete checkout
- Error message is shown appropriately

## Notes
- The cart service already exposes an `archived` flag (DEMO-140, done).
- Design page: Checkout resilience design (Confluence, linked on this issue).
```

## Links that make the demo interesting

1. Link this issue as **is blocked by** `DEMO-143` — "Cart service: return archived flag in
   the cart response" — and leave DEMO-143 **In Progress**. SpecForge reports the open
   dependency as a blocking finding even after the acceptance criteria are fixed.
2. Add a Confluence remote link to a page that mentions a rate limit of 20 requests per second
   and authentication with the customer token. SpecForge reports "rate limiting — raised in
   the linked page" as a warning, because the issue never mentions it.
3. Leave the story points empty. SpecForge warns that the issue is not estimated.

## What the demo shows

| Moment | What the viewer sees |
| --- | --- |
| Panel opens | 60/100, "Needs work", **BLOCKED**, 2 blocking findings, 4 warnings |
| Scroll the findings | "2 of 2 criteria describe an intention, not an observable outcome", "Blocked by DEMO-143 (In Progress)", "2 topics in the linked documents are not covered by the issue", "No story point or time estimate is set" |
| Proposed spec | 5 rewritten criteria, 3 proposed edge cases marked *(proposed)*, 4 sub-tasks |
| Confirmation modal | Exact list of changes before the button is enabled |
| After applying | Acceptance criteria rewritten in place, four sub-tasks created, comment posted with the score and a fingerprint |
| Rovo | "Is DEMO-142 ready to build?" answered with the same numbers, then "apply it" → action refuses without `confirm: true` |

The screenshot-ready report is in `sample-verification.md` next to this file.
