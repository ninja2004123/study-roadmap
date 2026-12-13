+++
title = "Measure your flights"
section = "Testing"
kind = "build"
day = 3
minutes = 25
priority = true
requires = ["trim"]
summary = "Log every throw and let a short script work out the averages."
keypoints = [
  "Throw from the same line, at the same height, every time.",
  "The average says how good a plane is. The best throw says how lucky you were.",
]
exercises = [
  "Add five of your own throws to `flight_log.csv`.",
  "Run `average.py` and note the two averages.",
]
files = [
  ["Flight log (CSV)", "demo/flight_log.csv"],
  ["Script: averages per plane", "demo/average.py"],
]
+++
Guessing which plane is better rarely works. Ten logged throws settle it.

## The script

It reads the log, groups the distances by plane and prints one line for each.

@file materials/demo/average.py

## Solution

With the sample log, run `python3 materials/demo/average.py`:

```
dart    10.1 m average, best 11.0 m
glider   8.5 m average, best 9.3 m
```
