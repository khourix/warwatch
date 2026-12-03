# Forward record, model without conflict-history terms (candidate S1, hidden from the page)

Every day the live build appends its probabilities for every theatre it covers to `forward/log_nohist.csv` before any outcome is known. Each row carries the hash of the row before it, so a later edit anywhere breaks the chain from that row on; `python3 warwatch/forward_score.py` checks it. This report scores the forecasts that have matured: made at least 30 days before `warwatch/data/events_through.txt` (2026-10-12), outside the 30 days after an event.

Chain: **intact**, 522 rows, 2026-11-05 to 2026-12-03.

Matured forecasts so far: 0. Too few to score; the first report with numbers needs about a quarter of daily forecasts.


## Forward gates

Read once, when 365 days have matured: Brier skill against the base rate above 0, the lower end of the AUC interval (resampling theatre-months) above 0.5, and the AUC beating a shuffled-timing control (each theatre's probabilities shifted in time against its outcomes, 1,000 shifts) at p < 0.05 / 5 = 0.0100, one share for each forecast read (any event in 30 days, armed force in 30 days, a strike wave in 7 days, any event in 30 days without the conflict-history terms, and the LLM forecaster's any event in 30 days). The first two alone pass as often for a forecast with its timing scrambled as for the real one, so the third is what tests timing. From 90 matured days the same numbers are shown as an interim description; only the read at 365 days can promote a target.

Not read yet: 0 of 90 matured days for the first interim report, 365 for the read.
