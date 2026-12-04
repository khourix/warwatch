# Studies

One-off studies, each run by hand to answer one question and write its report to `docs/` (index: [docs/README.md](../../docs/README.md)).
The live build never imports them. Each adds `warwatch/` to its path, so it reads the same modules the build uses:

    python3 warwatch/studies/timingstudy.py

| Script | Report |
| --- | --- |
| `basesites.py` | builds the base registry ([BASES_REVIEW.md](../../docs/BASES_REVIEW.md)) |
| `basespike.py` | [BASESPIKE.md](../../docs/BASESPIKE.md) |
| `featurelab.py` | [FEATURELAB.md](../../docs/FEATURELAB.md) |
| `featurestudy.py` | [FEATURESTUDY.md](../../docs/FEATURESTUDY.md) |
| `indicatorstudy.py` | [INDICATORSTUDY.md](../../docs/INDICATORSTUDY.md) |
| `nullfit.py` | a null-model check for the indicator studies |
| `outsidestudy.py` | [OUTSIDE.md](../../docs/OUTSIDE.md) |
| `predstudy.py` | [PREDSTUDY_PLAN.md](../../docs/PREDSTUDY_PLAN.md) |
| `sourcestudy.py` | shared reading of the sources for the studies |
| `timingstudy.py` | [TIMINGSTUDY.md](../../docs/TIMINGSTUDY.md) |
| `tradelab.py` | [TRADELAB.md](../../docs/TRADELAB.md) |
| `wikistudy.py` | [WIKISTUDY.md](../../docs/WIKISTUDY.md) |

Studies the live build imports (`basestudy.py`, `leadstudy.py`) and the ones the monthly refit runs (`eventstudy.py`, `calibrate.py`,
`improve.py`) stay in `warwatch/`.
