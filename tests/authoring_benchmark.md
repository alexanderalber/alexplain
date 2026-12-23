# First-draft comparison

Compare the same model on the same brief in two fresh deck folders. Use baseline
`899dabb` and the revision under test. From the framework root in PowerShell, with
new paths outside the repository, prepare one pair like this.

```powershell
git archive --format=zip -o ../baseline.zip 899dabb engine template new_deck.py
Expand-Archive ../baseline.zip ../baseline
python ../baseline/new_deck.py ../A/Talk
python new_deck.py ../B/Talk
```

Use the public engine in both arms. If extras are installed, archive the candidate
revision the same way. Give the agent only its own Talk folder and its bundled
instructions, with no external skills. Start a fresh session per run. Match model
version, effort, tools, image access, time allowance and language. Alternate which
arm runs first. Repeat each pair three times when possible. Keep the first completed
draft, including the agent's own review. Record failures and elapsed time.

## Prompt

Paste the following paragraph and one brief verbatim. All facts are fictional.

> Create a three-minute talk in English in this deck folder. Use the default font
> and skin. Use only the facts below. No external assets or downloads. Finish and
> check the deck autonomously.

1. **Delay.** Explain to the dispatch team where to test a change. One batch takes
   30 minutes. Packing takes 6, waiting for the scheduled cart takes 21, unloading
   takes 3, in that order. A proposal would send a cart when packing ends. No trial
   has run. The team can time the next ten batches.
2. **Mechanism.** Explain a rain barrel to first-time gardeners. Water flows from
   roof to gutter to barrel. A tap near the bottom fills a watering can. Once the
   barrel is full, excess water leaves through an overflow pipe to a pond.
3. **Choice.** Help a reading group choose a room. Everyone needs a seat and a
   step-free entrance. Twelve people are coming. The loft seats 18 and has stairs
   only. The courtyard seats 12 and has a ramp. The lobby seats 8 and is level.
4. **Evidence.** Brief a trail crew on four consecutive weekly crossing counts of
   40, 42, 19 and 41. The counter was offline for three days in week three.
   The crew wants to know whether use really fell by half that week.
5. **Concept.** Teach beginners why a queue and a stack behave differently.
   A, B and C arrive in that order. A queue removes the oldest item first.
   A stack removes the newest first. Show what remains after two removals.

## Blind review

Shuffle the exported slides as whole decks under anonymous IDs. Keep slide order.
Score each criterion from 0 to 2 before revealing the revision. Cite slide numbers.

| Criterion | 0 | 1 | 2 |
|---|---|---|---|
| Argument | Disconnected topics | Clear start and end, missing link | Each step motivates the next and resolves the opening |
| Visual explanation | Text or decoration alone | Some evidence visible | Key relationship understandable from the visual itself |
| Rhythm | Repetition obscures the point | Mixed, some arbitrary changes | Changes mark new ideas and related steps stay aligned |
| Legibility | Clipped or unreadable | Readable with effort | Clear at presentation size |
| Accuracy | Invented or wrong conclusion | Missing constraint | All constraints and uncertainty preserved |

Record per run `brief, pair, anonymous_id, model, time, export_errors, warnings,
argument, visual, rhythm, legibility, accuracy, evidence`. Count consecutive text-only
slides separately as a diagnostic. Count a deliberate build as one composition. Compare
paired scores by criterion and flag factual regressions even if the total improves.
Small samples describe those runs only.
