+++
title = "Measure your flights"
category = "walkthrough"
typing = true
objectives = ["Log every throw the same way", "Get each plane's average and best with a short script"]
+++
# Introduction
:: title
~ Which of your two planes is better? One great throw does not tell you. A log and a few lines of code will.

# Throw the same way
:: points Keep everything else still
- The same starting line
~ Stand on the same line every time.
- The same height
~ Let go at the same height.
- Indoors, or on a still day
~ And throw indoors, or on a still day.

# The log
:: console One row for each throw
<<< text | flight_log.csv
@file materials/demo/flight_log.csv
>>>
~ Write down the plane, the number of the throw, the distance in metres, and anything odd that you saw.

# The script
:: code Average and best for each plane
<<< python | average.py
@file materials/demo/average.py
>>>
~ [+1-4] We bring in the CSV tools, and start with an empty set of flights.
~ [+5-8] Then we open the log, and add each distance to the list for its plane.
~ [+9-11] At the end, we print the average and the best throw for every plane.

# Run it
:: console The result
<<< text | Terminal
python3 materials/demo/average.py
>>>
~ Run the script from the project folder.
<<< text | Output
dart    10.1 m average, best 11.0 m
glider   8.5 m average, best 9.3 m
>>>
~ In these six throws, the dart flew further on average, by more than a metre and a half.

# Now you choose
:: points Pause and answer
- The glider stalled once. Delete that row?
~ Pause and think. The glider stalled on its first throw. Should you delete that row?
- Keep it: it happened
~ Keep it. It happened, and the average should show it.
- Say why in the note
~ The note column is where you say what went wrong.

# Summary
:: recap Remember
- Change one thing at a time
~ Change one thing at a time.
- Trust many throws, not one
~ And trust many throws more than one good one.
