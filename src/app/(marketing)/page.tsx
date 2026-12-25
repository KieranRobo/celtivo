import { ChatAnswers } from "@/features/marketing/components/chat-answers";
import { ClosingCta } from "@/features/marketing/components/closing-cta";
import { ExampleTrips } from "@/features/marketing/components/example-trips";
import { Hero } from "@/features/marketing/components/hero";
import { HowItWorks } from "@/features/marketing/components/how-it-works";
import { Privacy } from "@/features/marketing/components/privacy";
import { SiteFooter } from "@/features/marketing/components/site-footer";
import { SiteHeader } from "@/features/marketing/components/site-header";
import { WaysIn } from "@/features/marketing/components/ways-in";
import { exampleTrips } from "@/features/marketing/example-trips";
import { airportNames } from "@/features/trip-items/airports";

export default function LandingPage() {
  return (
    <div className="page-ground">
      <SiteHeader />
      <main>
        <Hero />
        <ChatAnswers />
        <ExampleTrips airports={airportNames(exampleTrips.flatMap(({ items }) => items))} />
        <WaysIn />
        <HowItWorks />
        <Privacy />
        <ClosingCta />
      </main>
      <SiteFooter />
    </div>
  );
}
