> **Authority: IMPLEMENTATION STATUS**
> December 20, 2026. [RULEBOOK.md](RULEBOOK.md) governs gameplay. This audit records existing behavior and questions.

# Money, targeting and debt

Reviewed balance changes, affordability checks and related ledger paths against [Money & Payouts](https://app.notion.com/p/3ceee8471dea816d94a1d88b69137a62), [Sage](https://app.notion.com/p/3d6ee8471dea81fda5e7dba259a648fd) and [Protection Tokens](https://app.notion.com/p/3ceee8471dea817d87fde556c4be4729). This is a source review with focused gameplay tests. Individual legacy paths have not all been exercised in a browser or migrated to new ledger labels.

## Findings left unchanged

- **Full Palette.** [Painter](https://app.notion.com/p/3d6ee8471dea813d8dd7c6c47dd94fc3) warns before commitment and bills $500 per uncovered Tera after revisions even if unused. [Cleanup](gym-payment-commands.js) can take the balance below zero. Confirm whether the player must cover the eventual bill when committing or whether cleanup may impose debt. [Actor](https://app.notion.com/p/3d6ee8471dea8112bd4ce1dfaa3a4b51) explicitly specifies Debt Resolution for Costume Change. Actor remains paused.
- **No cash due while in debt.** [Checkout](shop-checkout.js) compares signed balance with the price after credits. [Juggle](class-juggle.js) compares it with cost plus fees. Both can reject a zero cash total. [Loan](class-loan-commands.js) requires a nonnegative balance even to borrow. Confirm whether these restrictions should apply while the player owes money.

## Payday correction

[Payday](payday-costs.js) now requires an adverse recipient. Omitted scope yields no fee. [Provisional declarations](server.js) use validated player, resource, Pokémon and species selections. [Juggle](class-juggle.js) binds the actual selected owners. Quick Ball uses the pre-transfer owner. An opposing response is scoped to the pending effect user. A reroll of someone else's Class choice uses the affected Class recipient.

[Redirects](referee-response-resolution.js) pause for the original user's decision when an additional fee is affordable. The existing response retains the proposed selection across reload. Refusal or insufficient funds leaves the prior target intact. Accepted costs stay linked to the root and the response correction. Existing payments from older saves retain their original undo path.

## Payment paths

| Classification | Review and disposition |
| --- | --- |
| Activation Cost | [Sanctuary](class-sage.js) reserves the voluntary charge for each targeted Sage, including unfielded eligible species matches, before responses and returns it if targeting moves away. Payday checks the full quote before transfers. Both identify the category on new payment rows. |
| Other voluntary payments | [Dragon Calling](class-dragon-calling.js), Juggle, [Bet Slip](class-bet-slip.js), [Smoke Bomb](class-smoke-bomb.js), [Emergency Escape](class-emergency-escape.js), [Control effects](token-control-effects.js), [training](type-package-training.js), [rentals](secret-rental-commands.js), [Road Toll](victory-road-toll.js), [Token wheel](victory-road-token-wheel.js), [trades](transaction-commands.js), [Vulture](perk-vulture.js) and Shop use affordability checks. [Mass Liberation](class-mass-liberation.js) allows optional $3,000 payments for affordable recipients. Preserve discounts and source timing. |
| Forced Payment | A finalized involuntary Sanctuary redirect debits the original user in full. Cursed Mark additions have a separate cap of one additional payment per Sage per Gym. [Tax Collector](perk-tax-collector.js), [Cold Tax](class-stance.js) and [Street Performance](class-street-performance.js) already impose full debits on affected rivals. |
| Theft and limits | [Infestation](infestation-runtime.js) retains the $3,000 debit with debt and its own protections. [New World Order](victory-road-new-world-order.js) uses positive funds and its own limits. |
| Earnings and corrections | [Cash income](cash-income.js) applies [Advance Payment](https://app.notion.com/p/3cfee8471dea81a9863fef732216c46b) where applicable. Adding net income to the signed balance repays debt first. Gym payouts preserve the signed balance. Rich Kid Loan tracks its own repayment obligation. Reservation returns and host corrections restore amounts without treating them as new income. [Dirty Trick](class-dirty-trick.js) preserves all committed payments on negation. |

See [Track D](CLASS_TRACK_D.md) for regression evidence, [Sage scenarios](scripts/test-class-sage.js) and the [connected browser test](scripts/test-class-d-browser.js).
