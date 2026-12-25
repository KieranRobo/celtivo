import { eq } from "drizzle-orm";

import { db } from "@/db";
import { inboundEmails, travellers, trips } from "@/db/schema";
import { validateItems } from "@/features/extraction/items/validate";
import { inboundAddress } from "@/features/inbound/address";
import { replaceEmailItems } from "@/features/trip-items/repository";

import { assertFakeDatabase } from "./env.ts";
import { readLines } from "./read.ts";

// Sample trips, all invented, with dates counted from today. Their links, addresses and people never
// change, and each trip's items stand in for one forwarded email. Seeding again replaces only those, so
// the dates move on and anything you added stays.

const ZONE = "Europe/Madrid";

type Sample = {
  slug: string;
  name: string;
  destination?: string;
  /** The trip's email row. Its number also makes the tokens in the addresses. */
  number: number;
  items: string;
};

const SAMPLES: Sample[] = [
  { slug: "fake-empty", name: "Empty trip", destination: "Lisbon", number: 1, items: "" },
  {
    slug: "fake-upcoming",
    name: "Upcoming trip",
    destination: "Málaga, Spain",
    number: 2,
    items: `
flight: FK210 | with=Fake Air | from=LGW | to=AGP | start=+12 09:10 | end=+12 12:55 | zone=Europe/London | endzone=${ZONE} | ref=UPFLY1 | people=Maya Example, Jonas Example
flight: FK211 | with=Fake Air | from=AGP | to=LGW | start=+16 18:20 | end=+16 20:05 | zone=${ZONE} | endzone=Europe/London | ref=UPFLY1
stay: Casa Inventada | kind=apartment | start=+12 16:00 | end=+16 10:00 | zone=${ZONE} | where=Calle Inventada 12, Málaga | ref=UPSTAY-2201 | price=612.00 EUR | code=4471 | Bedrooms=3
food: Dinner at La Falsa | start=+13 20:30 | zone=${ZONE} | where=Plaza Inventada 3, Málaga | Table for=3
activity: Sunset kayaking | kind=kayak tour | start=+13 19:30 | end=+13 21:30 | zone=${ZONE} | where=Playa Inventada, Málaga | Bring=Swimwear and a towel
transport: Train to Granada | kind=train | start=+14 09:15 | end=+14 10:32 | zone=${ZONE} | where=Málaga María Zambrano | ref=UPTRAIN7
activity: Palace visit | start=+14 14:00 | end=+14 12:00 | zone=${ZONE} | where=Granada`,
  },
  {
    slug: "fake-mid-trip",
    name: "Mid-trip",
    destination: "Seville, Spain",
    number: 3,
    items: `
flight: FK330 | with=Fake Air | from=LGW | to=SVQ | start=-2 08:05 | end=-2 11:50 | zone=Europe/London | endzone=${ZONE} | ref=MIDFLY | people=Maya Example
stay: Hotel Falso | start=-2 15:00 | end=+2 11:00 | zone=${ZONE} | where=Calle Ficticia 8, Seville | ref=MIDSTAY-3301 | price=540.00 EUR | code=9026 | Breakfast=Included
food: Tapas at Bar Falso | start=-1 21:00 | zone=${ZONE} | where=Calle Ficticia 20, Seville
activity: Walking tour | start=+0 10:00 | end=+0 12:30 | zone=${ZONE} | where=Plaza Ficticia, Seville | Guide=Meet by the fountain
food: Lunch at the market | start=+0 13:30 | zone=${ZONE} | where=Mercado Ficticio, Seville
activity: Boat trip | start=+0 17:00 | end=+0 18:30 | zone=${ZONE} | where=Muelle Ficticio, Seville
food: Dinner at Casa Ficticia | start=+0 21:00 | zone=${ZONE} | where=Calle Ficticia 31, Seville | Table for=3
transport: Taxi to the airport | kind=taxi | start=+2 11:30 | zone=${ZONE} | where=Hotel Falso`,
  },
  {
    // A day of travel for everyone, days with nothing booked, and a party past midnight. No destination.
    slug: "fake-ski",
    name: "Ski trip",
    number: 4,
    items: `
flight: FK760 | with=Fake Air | from=LGW | to=BCN | start=+5 09:20 | end=+5 12:35 | zone=Europe/London | endzone=${ZONE} | ref=SKIFLY1 | people=EXAMPLE/MAYA MS, EXAMPLE/JONATHAN MR, EXAMPLE/PRIYA MS
flight: FK761 | with=Fake Air | from=BCN | to=LGW | start=+11 20:40 | end=+11 22:05 | zone=${ZONE} | endzone=Europe/London | ref=SKIFLY2 | people=EXAMPLE/MAYA MS, EXAMPLE/JONATHAN MR, EXAMPLE/PRIYA MS
transport: Coach from Barcelona Airport to Pas de la Casa | kind=airport coach | with=Fake Coaches | start=+5 14:10 | end=+5 18:40 | zone=Europe/Andorra | where=Barcelona Airport, T1 coach bays, stops 5 to 8 | to=Pas de la Casa, Plaça Inventada | ref=SKIBUS-88 | people=Maya Anne Example, Jonathan Example, Priya Example | Luggage=One bag and one pair of skis each | Show=The ticket on your phone
stay: Hotel Inventat | kind=hotel | start=+5 15:00 | end=+11 11:30 | zone=Europe/Andorra | where=Carrer Inventat 4, Pas de la Casa, Andorra | ref=SKISTAY-4410 | people=Maya Example | Check-in=15:00 - 23:00 | Check-out=07:30 - 11:30
activity: Skis and boots | kind=ski hire | start=+6 09:00 | end=+11 10:00 | zone=Europe/Andorra | where=Esports Inventats, Pas de la Casa | ref=SKIHIRE9 | Bring=Your passport, as a deposit
activity: New Year's Eve party | kind=party | start=+6 21:30 | zone=Europe/Andorra | where=Sala Inventada, Pas de la Casa | Dress=Something warm
transport: Coach to Barcelona Airport | kind=airport coach | with=Fake Coaches | start=+11 13:30 | end=+11 17:45 | zone=Europe/Andorra | where=Plaça Inventada, Pas de la Casa | ref=SKIBUS-89`,
  },
  {
    // Two fly together and one flies later, on a booking that names Jonas as Jonathan. The hire names only
    // whoever booked it, and the way home names nobody.
    slug: "fake-apart",
    name: "Flying apart",
    destination: "Andorra",
    number: 5,
    items: `
flight: FK800 | with=Fake Air | from=LGW | to=BCN | start=+5 10:00 | end=+5 13:10 | zone=Europe/London | endzone=${ZONE} | ref=APFLY1 | people=EXAMPLE/MAYA MS, EXAMPLE/PRIYA MS
flight: FK810 | with=Fake Air | from=LGW | to=BCN | start=+5 10:55 | end=+5 14:05 | zone=Europe/London | endzone=${ZONE} | ref=APFLY2 | people=EXAMPLE/JONATHAN MR
transport: Coach to Pas de la Casa | kind=airport coach | with=Fake Coaches | start=+5 14:45 | end=+5 19:15 | zone=Europe/Andorra | where=Barcelona Airport, T1 | to=Pas de la Casa, Plaça Inventada | ref=APBUS1 | people=Maya Example, Priya Example, Jonathan Example
stay: Casa Falsa | kind=apartment | start=+5 15:00 | end=+11 10:00 | zone=Europe/Andorra | where=Carrer Inventat 9, Pas de la Casa | ref=APSTAY1
activity: Skis | kind=ski hire | start=+6 08:00 | end=+10 17:00 | zone=Europe/Andorra | where=Esports Inventats, Pas de la Casa | ref=APHIRE1 | people=Maya Example
transport: Coach to Barcelona Airport | kind=airport coach | with=Fake Coaches | start=+11 13:00 | end=+11 17:30 | zone=Europe/Andorra | where=Plaça Inventada, Pas de la Casa | ref=APBUS2 | people=Maya Example, Priya Example, Jonathan Example
flight: FK801 | with=Fake Air | from=BCN | to=LGW | start=+11 19:45 | end=+11 21:10 | zone=${ZONE} | endzone=Europe/London | ref=APFLY3`,
  },
];

const PEOPLE = ["Maya", "Jonas", "Priya"];

export type SeededTrip = { name: string; slug: string; address: string };

/** Adds the sample trips, or brings them up to date. The database must already be migrated. */
export async function seedSampleTrips(now = new Date()): Promise<SeededTrip[]> {
  assertFakeDatabase(process.env.DATABASE_URL);
  // Swedish dates are ISO 8601.
  const today = now.toLocaleDateString("sv-SE", { timeZone: ZONE });
  return Promise.all(SAMPLES.map((sample) => seedTrip(sample, today)));
}

async function seedTrip(sample: Sample, today: string): Promise<SeededTrip> {
  const { slug, name, destination, number } = sample;
  // Eight characters, as in every address (features/inbound/address.ts).
  const token = (person: number) => `sample${number}${person}`;

  await db.transaction(async (tx) => {
    await tx
      .insert(trips)
      .values({ slug, name, destination, inboundToken: token(0) })
      .onConflictDoNothing();
    const [trip] = await tx.select({ id: trips.id }).from(trips).where(eq(trips.slug, slug));
    // Someone renamed or removed since keeps their row, and so stays that way.
    await tx
      .insert(travellers)
      .values(
        PEOPLE.map((name, index) => ({
          tripId: trip.id,
          name,
          inboundToken: token(index + 1),
        })),
      )
      .onConflictDoNothing();
    if (!sample.items) return;

    const emailId = `00000000-0000-4000-8000-00000000000${number}`;
    const maya = await tx.query.travellers.findFirst({
      columns: { id: true },
      where: eq(travellers.inboundToken, token(1)),
    });
    await tx
      .insert(inboundEmails)
      .values({
        id: emailId,
        tripId: trip.id,
        travellerId: maya?.id,
        rawKey: `sample/${slug}.eml`,
        rawSize: sample.items.length,
        envelopeFrom: "maya@example.com",
        envelopeTo: inboundAddress(name, token(1), PEOPLE[0]),
        headerFrom: "maya@example.com",
        headerFromName: "Maya Example",
        subject: "Fwd: Sample bookings",
        status: "extracted",
        extractionPath: "ai",
        processedAt: new Date(),
      })
      .onConflictDoNothing();
    const { flights, items } = readLines(sample.items, today);
    await replaceEmailItems(tx, { tripId: trip.id, emailId }, validateItems(flights, items));
  });
  return { name, slug, address: inboundAddress(name, token(1), PEOPLE[0]) };
}
