# Legacy auto slots

Each JSON file is the exact string that the historical checkout's `SaveManager.save('auto')` wrote to
`kq.save.v1.auto` in `MemoryStorage`. The generator sets up representative checkpoints with the
release's state constructors and fixes the save timestamp for reproducibility.

| Tag | Commit | Beat | State |
| --- | --- | --- | --- |
| v0.6.0 | `cf51793c5fb412539e67fd3ab8caebb1e3621cbf` | `p1` | Mara at the prologue spawn before the first quest offer |
| v0.7.0 | `e0e413f924abd93a21562d9672aaf97816c50ac2` | `p2` | First quest complete, relief quest in progress, 173 XP, spent talent point, Eschenstab, Bussole and two Codex facts |
| v0.8.0 | `583d8f9bffecb79e68c0c4a3ebdc756c91f667ad` | `p2` | Same mid-prologue character with a live quest enemy group, a dropped Balsam and photo progress |

Run from the worktree root after installing dependencies. Vitest runs the tagged serializer in Node.

```sh
fixture_dir="$PWD/tests/fixtures/saves"
for tag in v0.6.0 v0.7.0 v0.8.0; do
  release_dir="$TMPDIR/kq-$tag"
  mkdir -p "$release_dir"
  git archive "$tag" | tar -x -C "$release_dir"
  mkdir -p "$release_dir/tests/fixtures/saves"
  cp "$fixture_dir/generate.ts" "$release_dir/tests/fixtures/saves/"
  [ -e "$release_dir/node_modules" ] || ln -s "$PWD/node_modules" "$release_dir/node_modules"
  cat > "$release_dir/tests/fixtures/saves/generate.test.ts" <<'TS'
import { test } from 'vitest';
import { generateReleaseSlot } from './generate';
test('capture the release auto slot', () => generateReleaseSlot(process.env.KQ_FIXTURE_TAG!, process.env.KQ_FIXTURE_OUTPUT!));
TS
  (cd "$release_dir" && KQ_FIXTURE_TAG="$tag" KQ_FIXTURE_OUTPUT="$fixture_dir/$tag.json" ./node_modules/.bin/vitest run tests/fixtures/saves/generate.test.ts) || exit
done
```

`pre-quelle-k3.json` uses the serializer from `c75a0e6d17e2f5618d210c48046e8038bee52693`
(`4cd2559^`). It captures the old K3 Heimweg objective and station point, a completed
station quest, the former fallback name and an earned talent rank.

```sh
fixture_dir="$PWD/tests/fixtures/saves"
archive_dir=$(mktemp -d "${TMPDIR:-/tmp}/kq-station.XXXXXX")
git archive '4cd2559^' src | tar -x -C "$archive_dir"
mkdir -p "$archive_dir/tests/fixtures/saves"
cp package.json "$archive_dir/"
cp "$fixture_dir/generate.ts" "$archive_dir/tests/fixtures/saves/"
ln -s "$PWD/node_modules" "$archive_dir/node_modules"
cat > "$archive_dir/generate.mts" <<'TS'
import { generateStationSlot } from './tests/fixtures/saves/generate.ts';
generateStationSlot(process.argv[2]!);
TS
node --import tsx "$archive_dir/generate.mts" "$fixture_dir/pre-quelle-k3.json"
```

## Campaign checkpoints

The generator builds these slots with the named checkout's serializer and state constructors.
The July boss examples deliberately retain the same progress across three train snapshots so the
receipt fields can be compared. Train 5 and 5b were integration builds with the same relevant fields
as train 5c. The fixtures use the train 5c commit that reached main.

| Fixture | Source | Saved boundary |
| --- | --- | --- |
| `v0.9.0` | tag `v0.9.0` | Laub's second touch prompt at the spring |
| `train-5c` | `2c825b6c` | Tour transfer to the pond before the arrival flag |
| `train-5c-stones` | `2c825b6c` | Lücken with the completing line already marked said (TASK-099) |
| `train-6` | `708a60d9` | Court inspection with the old premature quest credit |
| `train-7` | `51df5842` | February horn lead-in before the pack exists |
| `train-8` | `295129a7` | Wachhaus primary and fixed escort defeats |
| `train-9` | `146e5d8d` | Strohmann phase two before the boss resume changes |
| `train-10` | `0a0e355e` | Strohmann phase two after the resume change |
| `train-11` | `e8c26a4c` | Strohmann phase two with reveal and supply receipts |

To regenerate, follow the station archive instructions above with the fixture's source instead
of `4cd2559^`, archive both `src` and `content`, and replace the script's body with:

```ts
import { generateCampaignSlot } from './tests/fixtures/saves/generate.ts';
generateCampaignSlot(process.argv[2]!, process.argv[3]!);
```

Pass the fixture name and output file to the script. The runtime tests use those bytes directly and
check migration idempotence, retained progress and Continue into the current story and quest systems.

## Captured opening checkpoints

The slots under `opening/` are the actual first autosaves from the story runtime of tags
`v0.6.0` through `v0.9.0` and main `e8c26a4c`. The capture uses the archived story, content,
event bus, and writer with an in-memory browser store and headless presentation. The real story
starts from a blank store. The capture supplies a fixed clock and uses the authored teleport as
the player's pose.

To recapture, archive `src`, `content` and `package.json` at the tag as above. Link the installed
`node_modules`, copy `capture-opening.ts` into `tests/fixtures/saves/` in the archive, and create
`tests/capture-opening.test.ts` in that archive:

```ts
import { it } from 'vitest';
import { captureOpening } from './fixtures/saves/capture-opening';
it('captures the opening checkpoint', () => captureOpening(process.env.KQ_OPENING_SAVE!));
```

Set `KQ_OPENING_SAVE` to the output file and run
`./node_modules/.bin/vitest run tests/capture-opening.test.ts` from the archive.
