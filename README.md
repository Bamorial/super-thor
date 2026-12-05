# thor (phone only)

Track food, workouts, weight and steps. A web app you add to your iPhone home screen.
**All data stays on the phone**: no account, no server, no sync.

## What it does

- **Meals:** build a meal from the ingredients you cooked with (300 g chicken + 200 g rice + …) and get the total kcal.
  Log it by portion, or by grams if you weigh the finished food.
- **Built-in foods:** about 200 common foods (vegetables, fruit, meat and fish, dairy, grains, legumes and nuts, sauces, snacks, drinks, alcohol) with standard per-100 g values, browsable by category. Updates add new built-in foods without touching yours.
- **Food:** your own food list with values per **100 g**, **100 ml** or **1 piece** (egg = 72 kcal per piece → log "3").
  Drinks have an alcohol % and count grams of alcohol and standard drinks.
- **Training:** your workouts (e.g. Push day) with exercises, started with one tap and pre-filled with last time's numbers.
  Exercise types: weights (reps × kg), bodyweight (reps, optional extra kg), cardio/time (minutes). Personal records are tracked.
- **Body:** weight with a smoothed trend, steps (typed in or pasted from an Apple Health Shortcut).
- **Stats:** tap or drag sideways on any chart to read the exact values of a day. Charts: weight, eaten vs burned, daily balance, expected vs real weight change, protein, alcohol, steps, training, strength. Tap ⓘ under a chart for how to read it.
- **Copy for AI:** in Stats, copies the selected range (7 days to 1 year) as a prompt: your profile, goal, every food and meal with times, recipes, workouts, steps, weight and alcohol, plus questions for nutrition advice. Paste it into ChatGPT or Claude.
- **Goal:** lose / maintain / gain at a % of body weight per week (each goal remembers its own rate). Each day's goal is what you burned that day (resting + that day's steps and workouts) minus your deficit. After 2–3 weeks the resting part is corrected from your real weight change.
- **Themes:** Dark+, Light+, GitHub Dark, One Dark Pro, Dracula, Monokai, Tokyo Night, Catppuccin, Nord, Gruvbox, Solarized.

## The math

| What | Formula |
|---|---|
| Resting burn | Mifflin–St Jeor × daily-life factor (1.2 desk job) |
| Steps | 0.0005 kcal × body kg × steps |
| Bodyweight set | (MET − 1) × (body kg + extra kg) × reps × 3 s |
| Weights set | (MET − 1) × body kg × 2 min |
| Cardio | (MET − 1) × body kg × minutes |
| Est. 1-rep max | kg × (1 + reps / 30) |
| Alcohol | ml × % × 0.789 g/ml; 10 g = 1 standard drink; 7 kcal/g |
| Weight trend | exponential average, α = 0.1 |
| Maintenance (measured) | average intake on full days − weight slope × 7700, over 21 days; the gap to the formula burn corrects the resting burn |
| Day's goal | resting burn + that day's steps + workouts ± rate % × kg × 7700 / 7, never below 1500 (men) / 1200 (women) |

MET − 1 is used so exercise isn't counted twice with the resting burn.

## Run it locally

```sh
npm test          # math tests
npm run serve     # http://localhost:8090
```

## Put it on the phone

It needs an HTTPS address once, to install. Any free static host works (GitHub Pages, Cloudflare Pages).
The host only serves the app's files; your data never leaves the phone.
Open the address in Safari → Share → **Add to Home Screen**.

## Backup

Settings → **Save backup** writes a JSON file (to Files, iCloud Drive or AirDrop). **Restore** reads it back.
Deleting the home-screen app deletes its data, so keep a recent backup.
# super-thor
