import type { FlightLeg, SharedTripItem } from "@/features/trip-items/schema";
import type { Person } from "@/features/trip-items/who";

// The landing page's example trips. The people, bookings, flight numbers and addresses are made up.

export type ExampleTrip = {
  id: string;
  /** On the button that picks it. */
  label: string;
  size: string;
  /** On the trip itself. */
  name: string;
  /** The moment it's stopped at, in milliseconds. */
  now: number;
  travellers: Person[];
  items: SharedTripItem[];
};

type Plan = Pick<SharedTripItem, "category" | "title"> & Partial<SharedTripItem>;

/** Here, people's names are their ids. */
const group = (...names: string[]): Person[] => names.map((name) => ({ id: name, name }));

function trip(timeZone: string, plans: Plan[]): SharedTripItem[] {
  return plans.map((plan, index) => ({
    id: String(index),
    kind: plan.category,
    summary: null,
    provider: null,
    location: null,
    endLocation: null,
    startsLocal: null,
    endsLocal: null,
    timeZone,
    endTimeZone: null,
    startsAt: null,
    people: [],
    // Whoever is named, or else everyone.
    who: { on: plan.people ?? "everyone", isChosen: true, names: [], version: 1 },
    addedBy: null,
    details: [],
    legs: [],
    needsCheck: false,
    duplicateNote: null,
    version: 0,
    duplicate: null,
    issues: [],
    mustFix: false,
    ...plan,
  }));
}

const AIRPORT_ZONES = {
  LGW: "Europe/London",
  LHR: "Europe/London",
  DUB: "Europe/Dublin",
  BER: "Europe/Berlin",
  MAD: "Europe/Madrid",
  BCN: "Europe/Madrid",
  LIS: "Europe/Lisbon",
  HND: "Asia/Tokyo",
  KIX: "Asia/Tokyo",
  SIN: "Asia/Singapore",
};
type Airport = keyof typeof AIRPORT_ZONES;

/** `leg("ZZ101", "LGW", "2027-05-21T07:55", "LIS", "2027-05-21T10:35")` */
function leg(
  flightNumber: string,
  from: Airport,
  departs: string,
  to: Airport,
  arrives: string,
): FlightLeg {
  const end = (airport: Airport, localTime: string) => ({
    airport,
    localTime,
    timeZone: AIRPORT_ZONES[airport],
    at: null,
  });
  return { airline: null, flightNumber, departure: end(from, departs), arrival: end(to, arrives) };
}

const flight = (addedBy: string, people: string[], ...legs: FlightLeg[]): Plan => ({
  category: "flight",
  title: "Flight",
  people,
  addedBy,
  legs,
  startsLocal: legs[0].departure.localTime,
  endsLocal: legs.at(-1)!.arrival.localTime,
});

const lisbon: ExampleTrip = {
  id: "lisbon",
  label: "Ana's 30th, Lisbon",
  size: "9 people, 4 airports",
  name: "Ana's 30th",
  now: Date.parse("2027-05-22T14:20:00+01:00"),
  travellers: group("Ana", "Sam", "Priya", "Aoife", "Tom", "Jack", "Lena", "Max", "Carmen"),
  items: trip("Europe/Lisbon", [
    flight(
      "Sam",
      ["Ana", "Sam", "Priya"],
      leg("ZZ101", "LGW", "2027-05-21T07:55", "LIS", "2027-05-21T10:35"),
      leg("ZZ102", "LIS", "2027-05-24T14:05", "LGW", "2027-05-24T16:45"),
    ),
    flight(
      "Aoife",
      ["Aoife", "Tom"],
      leg("ZZ215", "DUB", "2027-05-21T10:05", "LIS", "2027-05-21T12:50"),
      leg("ZZ216", "LIS", "2027-05-24T13:20", "DUB", "2027-05-24T16:05"),
    ),
    flight("Jack", ["Jack"], leg("ZZ215", "DUB", "2027-05-21T10:05", "LIS", "2027-05-21T12:50")),
    flight(
      "Lena",
      ["Lena", "Max"],
      leg("ZZ330", "BER", "2027-05-21T12:25", "LIS", "2027-05-21T15:15"),
      leg("ZZ331", "LIS", "2027-05-24T16:40", "BER", "2027-05-24T21:15"),
    ),
    flight(
      "Carmen",
      ["Carmen"],
      leg("ZZ408", "MAD", "2027-05-21T18:00", "LIS", "2027-05-21T18:20"),
      leg("ZZ409", "LIS", "2027-05-24T18:10", "MAD", "2027-05-24T20:30"),
    ),
    {
      category: "stay",
      title: "Graça apartment",
      location: "Rua Inventada 12, Graça",
      startsLocal: "2027-05-21T15:00",
      endsLocal: "2027-05-24T11:00",
      addedBy: "Sam",
      details: [{ label: "Beds", value: "Five doubles, one sofa bed" }],
    },
    {
      category: "transport",
      kind: "van hire",
      title: "Nine-seat van",
      location: "Lisbon airport",
      startsLocal: "2027-05-21T11:15",
      endsLocal: "2027-05-22T19:30",
      addedBy: "Sam",
    },
    {
      category: "food",
      title: "Lunch at Taberna Falsa",
      location: "Cais do Sodré",
      startsLocal: "2027-05-22T13:30",
      endsLocal: "2027-05-22T15:00",
      addedBy: "Lena",
      details: [{ label: "Table for", value: "9" }],
    },
    {
      category: "activity",
      title: "Surf lesson",
      location: "Costa da Caparica",
      startsLocal: "2027-05-22T16:00",
      endsLocal: "2027-05-22T18:00",
      addedBy: "Tom",
      details: [{ label: "Included", value: "Wetsuits and boards" }],
    },
    {
      category: "food",
      title: "Birthday dinner",
      location: "Alfama",
      startsLocal: "2027-05-22T20:30",
      addedBy: "Priya",
      details: [{ label: "Note", value: "They know it's Ana's birthday" }],
    },
    {
      category: "transport",
      kind: "train",
      title: "Train to Sintra",
      location: "Rossio station",
      startsLocal: "2027-05-23T09:40",
      addedBy: "Carmen",
    },
    {
      category: "activity",
      title: "Palace visit",
      location: "Sintra",
      startsLocal: "2027-05-23T11:30",
      addedBy: "Carmen",
    },
    {
      category: "food",
      title: "Seafood by the beach",
      location: "Praia das Maçãs",
      startsLocal: "2027-05-23T19:00",
      addedBy: "Max",
    },
  ]),
};

const andorra: ExampleTrip = {
  id: "andorra",
  label: "Ski week, Andorra",
  size: "4 people, 1 long coach ride",
  name: "Andorra",
  now: Date.parse("2027-02-10T12:10:00+01:00"),
  travellers: group("Sam", "Aoife", "Tom", "Priya"),
  items: trip("Europe/Andorra", [
    flight(
      "Sam",
      ["Sam", "Aoife", "Tom"],
      leg("ZZ605", "LGW", "2027-02-13T08:10", "BCN", "2027-02-13T11:20"),
      leg("ZZ606", "BCN", "2027-02-20T19:45", "LGW", "2027-02-20T21:05"),
    ),
    flight("Priya", ["Priya"], leg("ZZ701", "LHR", "2027-02-13T09:00", "BCN", "2027-02-13T12:05")),
    {
      category: "transport",
      kind: "coach",
      title: "Coach to Soldeu",
      location: "Barcelona airport, ground floor",
      startsLocal: "2027-02-13T14:45",
      endsLocal: "2027-02-13T19:15",
      addedBy: "Sam",
    },
    {
      category: "stay",
      title: "Chalet Fals",
      location: "Soldeu",
      startsLocal: "2027-02-13T20:00",
      endsLocal: "2027-02-20T10:00",
      addedBy: "Aoife",
      details: [{ label: "Late arrival", value: "Ring the bell at the side door" }],
    },
    {
      category: "other",
      kind: "ski hire",
      title: "Pick up skis",
      location: "Next to the gondola",
      startsLocal: "2027-02-14T08:30",
      addedBy: "Tom",
    },
    {
      category: "activity",
      title: "Beginner lesson",
      location: "Nursery slope",
      people: ["Priya", "Tom"],
      startsLocal: "2027-02-14T10:00",
      endsLocal: "2027-02-14T13:00",
      addedBy: "Tom",
    },
    {
      category: "activity",
      title: "Thermal spa",
      location: "Escaldes",
      startsLocal: "2027-02-17T17:00",
      endsLocal: "2027-02-17T20:00",
      addedBy: "Priya",
    },
    {
      category: "food",
      title: "Fondue night",
      location: "Canillo",
      startsLocal: "2027-02-17T20:45",
      addedBy: "Aoife",
    },
    {
      category: "transport",
      kind: "coach",
      title: "Coach to Barcelona",
      location: "Soldeu, church stop",
      startsLocal: "2027-02-20T11:30",
      endsLocal: "2027-02-20T16:00",
      addedBy: "Sam",
    },
  ]),
};

const japan: ExampleTrip = {
  id: "japan",
  label: "Two weeks in Japan",
  size: "6 people, 3 cities",
  name: "Japan 2027",
  now: Date.parse("2027-04-08T11:30:00+09:00"),
  travellers: group("Mei", "Ruth", "Dev", "Oscar", "Wei", "Hana"),
  items: trip("Asia/Tokyo", [
    flight(
      "Mei",
      ["Mei", "Ruth", "Dev"],
      leg("ZZ811", "LHR", "2027-04-02T11:40", "HND", "2027-04-03T09:20"),
      leg("ZZ812", "KIX", "2027-04-16T11:25", "LHR", "2027-04-16T17:50"),
    ),
    flight("Oscar", ["Oscar"], leg("ZZ811", "LHR", "2027-04-02T11:40", "HND", "2027-04-03T09:20")),
    flight(
      "Wei",
      ["Wei", "Hana"],
      leg("ZZ920", "SIN", "2027-04-03T08:10", "HND", "2027-04-03T16:05"),
      leg("ZZ921", "KIX", "2027-04-16T13:10", "SIN", "2027-04-16T18:55"),
    ),
    {
      category: "stay",
      title: "Hotel Uso",
      location: "Asakusa, Tokyo",
      startsLocal: "2027-04-03T15:00",
      endsLocal: "2027-04-08T09:00",
      addedBy: "Mei",
    },
    {
      category: "activity",
      title: "Sushi class",
      location: "Tsukiji, Tokyo",
      startsLocal: "2027-04-05T10:00",
      endsLocal: "2027-04-05T12:30",
      addedBy: "Hana",
    },
    {
      category: "other",
      kind: "luggage delivery",
      title: "Suitcases to Kyoto",
      startsLocal: "2027-04-08T08:30",
      endsLocal: "2027-04-09T18:00",
      addedBy: "Ruth",
      summary: "Sent ahead, so tonight is hand luggage only.",
    },
    {
      category: "transport",
      kind: "train",
      title: "Shinkansen to Kyoto",
      location: "Car 7, seats 3A to 4C",
      startsLocal: "2027-04-08T10:00",
      endsLocal: "2027-04-08T12:15",
      addedBy: "Wei",
    },
    {
      category: "stay",
      title: "the townhouse",
      location: "Higashiyama, Kyoto",
      startsLocal: "2027-04-08T15:00",
      endsLocal: "2027-04-12T10:00",
      addedBy: "Mei",
    },
    {
      category: "activity",
      title: "Tea ceremony",
      location: "Gion, Kyoto",
      people: ["Mei", "Oscar", "Ruth"],
      startsLocal: "2027-04-08T17:00",
      endsLocal: "2027-04-08T18:00",
      addedBy: "Ruth",
    },
    {
      category: "activity",
      title: "Shrine walk",
      location: "Fushimi, Kyoto",
      startsLocal: "2027-04-09T07:00",
      addedBy: "Dev",
    },
    {
      category: "food",
      title: "Izakaya",
      location: "Pontocho, Kyoto",
      startsLocal: "2027-04-09T19:30",
      addedBy: "Oscar",
    },
    {
      category: "transport",
      kind: "train",
      title: "Train to Osaka",
      location: "Kyoto station",
      startsLocal: "2027-04-12T11:00",
      addedBy: "Wei",
    },
    {
      category: "stay",
      title: "Hotel Nise",
      location: "Namba, Osaka",
      startsLocal: "2027-04-12T15:00",
      endsLocal: "2027-04-16T08:00",
      addedBy: "Mei",
    },
  ]),
};

export const exampleTrips = [lisbon, andorra, japan];
