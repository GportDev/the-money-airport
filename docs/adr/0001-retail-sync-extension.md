# 1. Read store orders with a Chrome extension built with WXT

Date: 2026-12-25. Status: accepted.

## Context

Retail Sync needs the items of each store order. The bank only sends a merchant and an amount.

- Amazon's order emails stopped naming items in July 2026.
- A server job would need the User's store passwords. The API also sleeps when idle on Render's free plan and has no scheduler.
- Data vendors need a contract, and item data for every store we want is unconfirmed.

## Decision

A Chrome extension reads the order pages in the User's own signed-in browser, about once a day while Chrome is open. It calls the API with the User's session cookie: host permission for the app's origin makes Chrome send it, so there is no pairing token and no public route.

We build it with WXT. It gives a Manifest V3 build, typed browser APIs, and separate builds per environment, and it is the only library the extension adds. Auto-imports are off, as in the rest of the codebase.

Tests load a separate build in Chromium that reads made-up store pages from localhost.

## Consequences

- Money Airport never holds a store password.
- Orders arrive only while Chrome runs with the extension installed. It loads from a local folder, so every update is a rebuild and a reload.
- A store can change its pages at any time. Readers then fail with an error and save nothing, and someone has to fix them.
- Amazon's Conditions of Use exclude automated reading. The User accepted that risk for personal use. The extension reads slowly, one page at a time, and stops at a sign-in page or bot check.
- Amazon shows no total per shipment, so some partial charges need the User to pick the items.
