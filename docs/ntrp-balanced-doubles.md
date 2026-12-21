# NTRP-balanced doubles — 0.10.2

Automatic doubles pairing now matches the highest NTRP with the lowest, then the next highest with the next lowest. Players with the same NTRP are shuffled. The pairing uses the saved self-assessed NTRP; it does not change anyone’s rating.

For sports events, confirmed pairs and both participants in a pending partner request are preserved. Only eligible unpaired players are matched. If their number is odd, the middle-ranked player remains unpaired. At least two eligible players are needed; every player being considered must have a saved NTRP.

For ordinary tournaments, the same balancing runs when an automatic doubles draw starts. The resulting teams are shuffled before bracket placement, so their strength does not determine the bracket order. Manual pairs, singles and existing seed rules retain their previous behavior.

Existing events, pairs, brackets, schedules and results are not updated by this migration. No Python/Render update is needed.

## Validation

17 isolated PostgreSQL integration scenarios passed, including:

- Opposite-rank pairing for eight and six players.
- An odd pool, tied levels and missing NTRP without partial writes.
- Preservation of confirmed pairs and pending requests.
- Owner-only operation and rejection after registration closes.
- Bracket generation retaining the confirmed pairs.
- Ordinary automatic doubles, manual seeded doubles and singles.
- Private helper permissions, no regeneration after start, and repeatable migration.

All four inline HTML scripts passed JavaScript syntax checking. No test players or tournaments were created on the live Supabase project.
