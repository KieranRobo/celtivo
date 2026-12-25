// Rewrites src/features/trip-items/airport-names.json from OurAirports, which is in the public domain:
//
//   curl -sSfLo airports.csv https://davidmegginson.github.io/ourairports-data/airports.csv
//   node scripts/airport-names.mts airports.csv
//
// Only airports with scheduled flights. One is called by its town when it's the town's only one and is
// named after it ("Barcelona", not "Josep Tarradellas Barcelona-El Prat"), and otherwise by its own name
// ("London Gatwick").

import { readFileSync, writeFileSync } from "node:fs";

const OUTPUT = "src/features/trip-items/airport-names.json";

type Airport = { code: string; name: string; town: string; country: string };

const [header, ...rows] = parseCsv(readFileSync(process.argv[2], "utf8"));
const airports = rows.flatMap((row): Airport[] => {
  const get = (column: string) => row[header.indexOf(column)] ?? "";
  if (get("scheduled_service") !== "yes" || !/^[A-Z]{3}$/.test(get("iata_code"))) return [];
  return [
    {
      code: get("iata_code"),
      name: get("name"),
      // "Toulouse/Blagnac", "London, Essex", "Ferno (VA)"
      town: get("municipality").split(/[,/(]/)[0].trim(),
      country: get("iso_country"),
    },
  ];
});

const perTown = new Map<string, number>();
const townKey = ({ town, country }: Airport) => `${country} ${town}`;
for (const airport of airports) {
  perTown.set(townKey(airport), (perTown.get(townKey(airport)) ?? 0) + 1);
}

const names = airports
  .map((airport) => [airport.code, shortName(airport)] as const)
  .sort(([a], [b]) => (a < b ? -1 : 1));
writeFileSync(OUTPUT, `${JSON.stringify(Object.fromEntries(names), null, 2)}\n`);
console.log(`${names.length} airports`);

function shortName(airport: Airport): string {
  const { name, town } = airport;
  if (town && name.includes(town) && perTown.get(townKey(airport)) === 1) return town;
  return name.replace(/\s+(?:International\s+)?(?:Airport|Airfield)$/, "").trim() || name;
}

/** Handles quoted fields, which may hold commas, line breaks and doubled quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  for (const [, quoted, plain, end] of text.matchAll(
    /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g,
  )) {
    rows.at(-1)!.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ",") rows.push([]);
  }
  return rows.filter((row) => row.length > 1);
}
