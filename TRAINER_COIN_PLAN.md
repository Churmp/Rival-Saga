# Trainer coin unlock plan

Design proposal for review. [RULEBOOK.md](RULEBOOK.md) governs gameplay.

## Famous trainers

Each trainer has one cumulative career metric that works with any class. Each track has eight unlocks: the plain portrait coin at the first milestone, then seven foil coins at successively higher quantities of the same metric. The portrait coin is earned. Progress carries forward between tiers. The table proposes an order for the existing foil finishes and a threshold for every unlock. Red's first Saga win unlocks the portrait.

| Tier | Trainer | Career metric | Portrait | White | Sapphire | Jade | Amethyst | Ember | Gold | Rainbow |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| S | Red | Sagas won | 1 | 2 | 3 | 4 | 5 | 7 | 9 | 12 |
| S | Cynthia | Series won | 1 | 2 | 4 | 6 | 9 | 12 | 16 | 20 |
| S | N | Pokémon caught | 15 | 40 | 75 | 120 | 200 | 300 | 450 | 750 |
| A | Lance | Undefeated Gym wins | 1 | 2 | 3 | 5 | 8 | 12 | 16 | 20 |
| A | Steven | Individual Pokémon permanently customized | 5 | 8 | 15 | 25 | 40 | 60 | 90 | 135 |
| A | Giovanni | Money spent on purchases and paid services | $25,000 | $50,000 | $100,000 | $175,000 | $250,000 | $400,000 | $600,000 | $1,000,000 |
| A | Cyrus | Rival Battle wins with zero allied faints | 1 | 3 | 5 | 8 | 12 | 18 | 25 | 35 |
| B | Blue | Rival Battles won | 5 | 10 | 20 | 35 | 50 | 75 | 100 | 150 |
| B | Silver | Officially credited KOs | 15 | 25 | 50 | 80 | 120 | 175 | 250 | 350 |
| B | Gold | Gyms won, including official shared firsts | 1 | 2 | 4 | 6 | 9 | 13 | 18 | 25 |
| C | Leaf | Sagas completed | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| C | May | Series completed | 1 | 2 | 3 | 5 | 7 | 9 | 12 | 16 |

Saga and Series completions count for every qualifying finisher, including the winner. A winner also advances the corresponding win track. If N uses catches, count each successful catch receipt once. Trades, gifts, and repeated ownership changes do not count.

Use finalized results and settled transactions. A result correction or undo changes the qualifying progress. Count a matchup once after any rematch, and use recorded Pokémon-level evidence for KOs and fainting. Transfers between players and refunded spending are excluded from Giovanni's total. Treat the numbers as a tuning draft until their pace is checked against completed Sagas.

Giovanni counts recorded cash paid for goods, Pokémon Auction purchases, and priced services, including fixed fees for supported Game Corner activities. Cash stakes, player transfers, loan repayment, taxes, and penalties do not qualify. Credits reduce the cash amount used for progress.

Steven and Amethyst count new permanent named move or Ability grants on owned Pokémon. A temporary grant, a class-dependent effect, moving an existing grant, and a reward that has yet to arrive do not qualify. Level-only development, Inheritance access, and Fusion access do not count under this definition. Existing permanent move or Ability grants without reliable evidence of the original decision and class are not backfilled.

## Class coins

Class coins have their own unlock track. The proposed board has the same seven foil goals for every class, with career progress tracked separately for each class. Complete the goals in any order. Each foil unlocks as soon as its own requirement is met. Record a class's plain portrait coin separately as its first unlock.

Chef, Lighthouse Keeper, Medic, Stationmaster, and Warden are available with their full coin sets from the start. Their plain portraits and all seven foils require no gameplay milestones. Both artwork variants for a gameplay class share that class's progress.

| Coin | Goal with that class | Tracker |
| --- | --- | --- |
| Portrait | Complete your first Gym. | Gyms completed / 1 |
| White | Play through 10 Gyms. | Gyms completed / 10 |
| Sapphire | Win 20 official Rival Battles. | Rival Battle wins / 20 |
| Jade | Bring 15 distinct Pokémon species to official Rival Battles. Forms of the same species count together. | Distinct species brought / 15 |
| Amethyst | Permanently customize 15 different Pokémon while playing the class, using the same qualifying rules as Steven's career track. | Individual Pokémon permanently customized / 15 |
| Ember | Record 100 officially credited KOs. | Credited KOs / 100 |
| Gold | Win 10 Gyms. Official shared firsts count. | Gym wins / 10 |
| Rainbow | Win two Series while holding the class when each Series win is finalized. | Series wins with the class / 2 |

After a class swap, only the new class earns progress from subsequent events. Progress already earned stays with the class that earned it. Battle stats count for the class recorded at the official battle. Permanent customizations count for the class in use when the qualifying customization is committed. Count each individual Pokémon once per class for Amethyst, and once across the trainer's career for Steven. Award Gym completion and Gym win credit to the class held when the Gym result is finalized, including after a mid-Gym class swap. Award Rainbow Series win credit to the class held when the Series result is finalized.

## Trainer portrait selection

Clicking the trainer portrait opens the coin collection. Players can preview all coins, see progress toward locked coins, and equip any unlocked portrait or foil. The collection replaces the existing image upload and crop flow. Players cannot upload custom portraits once this ships.

The equipped coin is an account preference and follows the player between rooms. The server validates the catalog identifier and current achievement progress before equipping it. An old uploaded image falls back to the default portrait. If a correction revokes the equipped coin, the default portrait appears until the player re-earns the coin or equips another one.

## Implementation checkpoint

- [x] Define the 96 famous trainer coins and the shared class foil goals in the [catalog](trainer-coin-catalog.js).
- [x] Record the class held at Gym and Series settlement. [Progress readers](trainer-coin-progress.js) count finalized results and omit reversed Gym payments. Earlier settlements without a class snapshot contribute to career results only.
- [x] Read Rival Battle wins, credited KOs, clean wins, and distinct species from finalized battle evidence. Use the class captured at server-controlled matchup start, or at first report for standard matchups. A correction keeps the original attribution. A Family Business rematch contributes one official winner and its retained original Pokémon statistics for KOs. Until exact rematch faint evidence is captured, rematches are excluded from clean wins.
- [x] Count N's ordinary Route catches and Legendary Hunt claims once per committed catch decision. The Route test covers retry, reload, the exclusion of Class bonus Pokémon, and undo.
- [x] Read Giovanni's verified purchases and paid services from the money ledger. Count cash paid after credits and deduct linked refunds. Undo removes the corresponding spend.
- [x] Capture permanent move and Ability customizations for Steven and Amethyst from authoritative training, Route Balls, permanent Class and Perk rewards, timed service arrivals, Gym payouts, Rival Contest and Move Tutor Day selections, and applicable Victory Road rewards. Count each Pokémon once per career or per class as appropriate, and exclude reversed decisions.
- [x] Combine the supported counters across eligible saved games through the authenticated account progress endpoint. Keep separate ownership periods after seat reassignment, exclude test games, and leave historical results with ambiguous account attribution unassigned. Deduplicate class species across games.
- [x] Count Saga completions for Leaf and Saga wins for Red from host-finalized Saga standings. Final Shopping uses the nine settled Series, cumulative Saga Points and official Rival Battle history. The host records any required competitive tiebreaks before finalizing.
- [x] Audited spending and customization sources. Verified paid training through ordered undo, purchase classification and refunds, original class attribution, temporary versus permanent access, delayed grant arrival, and corrections through the original source records.
- [x] The portrait button opens the collection and shows progress for locked coins. Account-authorized equip persists the selected coin. Uploaded portraits and cropping are retired. Verified in [HTTP tests](scripts/test-trainer-coins.js) and [Chromium](scripts/test-trainer-card-browser.js).
