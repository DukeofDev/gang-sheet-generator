# Browser smoke tests

These scripts drive the real site in Chromium with Playwright. They complement the unit
tests in `tests/` (`npm test`), which only cover the pure logic.

```
pip install playwright pillow && playwright install chromium
python3 e2e/run.py              # every script
python3 e2e/run.py projects     # one script, by file name without .py
```

Each script prints what it did and ends with the list of page errors; the runner
fails when that list is not empty. The scripts use a phone-sized viewport.
Screenshots and downloads go to `e2e/.work`, which is not tracked.
