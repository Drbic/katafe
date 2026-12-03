import Announcements from "@/components/Announcements";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import OfferingsSection from "@/components/OfferingsSection";
import DailyMenuSection from "@/components/DailyMenuSection";
import ReservationSection from "@/components/ReservationSection";
import GallerySection from "@/components/GallerySection";
import Footer from "@/components/Footer";
import { site } from "@/lib/content";
import { getPublicConfig, openingHoursSpec } from "@/lib/data/hours";

// Stránka se po minutě obnoví a hned po každé změně v administraci (revalidatePath("/")).
export const revalidate = 60;

export default async function Home() {
  const config = await getPublicConfig();

  // Strukturovaná data pro vyhledávače se skládají ze stejné otevírací doby jako patička i formulář.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CafeOrCoffeeShop",
    name: site.name,
    address: { "@type": "PostalAddress", streetAddress: "náměstí U Vodárny 111", addressLocality: site.city, addressCountry: "CZ" },
    telephone: site.phone,
    email: site.email,
    openingHoursSpecification: openingHoursSpec(config.weekly),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Announcements items={config.announcements} />
      <Header />
      <main>
        <Hero hours={config.hoursHero} />
        <OfferingsSection />
        <DailyMenuSection />
        <ReservationSection config={config} />
        <GallerySection />
      </main>
      <Footer hours={config.hoursLines} />
    </>
  );
}
