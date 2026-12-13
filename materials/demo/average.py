import csv
from pathlib import Path

flights = {}
with open(Path(__file__).with_name("flight_log.csv"), newline="") as log:
    for row in csv.DictReader(log):
        flights.setdefault(row["plane"], []).append(float(row["distance_m"]))

for plane, metres in flights.items():
    average = sum(metres) / len(metres)
    print(f"{plane:6} {average:5.1f} m average, best {max(metres):.1f} m")
