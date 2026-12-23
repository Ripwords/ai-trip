<script setup lang="ts">
import { GUIDE_PAGES } from "#shared/utils/public-site"

const validity = [
  ["Thailand", "At least 6 months after you arrive"],
  ["United States", "6 months beyond your stay, unless your country is exempt"],
  ["Schengen area", "3 months after you leave, and issued in the last 10 years"],
  ["Japan", "The length of your stay"],
]
const checks = [
  ["Visa rules for your passport", "Yes, from a public dataset"],
  ["Passport expiry", "Yes, against the trip dates"],
  ["Flight times and changes", "Yes, for flights you add"],
  ["Layover country", "Yes, for flights you add"],
  ["Blank passport pages", "No"],
  ["Vaccines and health rules", "No"],
  ["Travel insurance", "No"],
]
</script>

<template>
  <PublicGuide
    :page="GUIDE_PAGES.beforeYouFly"
    heading="What to check before an international flight"
    intro="Check four things before you fly abroad: whether you need a visa, how long your passport must stay valid, the rules where you change planes, and your flight's current times. Start early, because a visa or a new passport can take weeks."
  >
    <GuideSection heading="Do you need a visa?">
      <p>
        It depends on the passport you travel with, not on where you live. Look up your nationality
        on the official immigration or embassy website of the country you are visiting. The answer
        is usually one of four: no visa, a visa on arrival, an online visa or travel authorisation,
        or a visa you must get in advance.
      </p>
      <p>
        Check the length and purpose of the stay as well. Visa-free entry often covers tourism for a
        limited number of days, but not work.
      </p>
    </GuideSection>

    <GuideSection heading="How long must your passport be valid?">
      <p>
        Many travellers plan for six months of validity after the trip, because that covers most of
        the stricter rules. The actual requirement differs by country. These are four examples.
      </p>
      <GuideTable
        caption="Examples of passport validity rules"
        :columns="['Destination', 'Passport must be valid for']"
        :rows="validity"
      />
      <p>
        Sources:
        <a href="https://www.gov.uk/foreign-travel-advice/thailand/entry-requirements"
          >UK advice for Thailand</a
        >,
        <a href="https://www.cbp.gov/document/bulletins/six-month-club-update"
          >US Customs and Border Protection</a
        >,
        <a
          href="https://europa.eu/youreurope/citizens/travel/entry-exit/non-eu-nationals/index_en.htm"
          >Your Europe</a
        >
        and
        <a href="https://www.gov.uk/foreign-travel-advice/japan/entry-requirements"
          >UK advice for Japan</a
        >, read in December 2026. The Thailand and Japan pages are written for British passport
        holders, and the Schengen rule is for visitors from outside the EU. Check the rule for your
        own passport.
      </p>
    </GuideSection>

    <GuideSection heading="Do layovers have their own rules?">
      <p>
        Yes. Some countries ask for a transit visa even if you stay in the airport. You may also
        have to enter the country to collect bags, change airports or change terminals, and then its
        normal entry rules apply. Check this before you buy separate tickets, because you may have
        to collect your bags and check in again.
      </p>
    </GuideSection>

    <GuideSection heading="What does Plantrip check for you?">
      <p>
        From seven days before you leave, your Plantrip dashboard shows a short briefing with your
        flight and any visa or passport warning. You can also turn on reminders for trips, flights
        and passport expiry.
      </p>
      <GuideTable
        caption="Which pre-flight checks Plantrip does"
        :columns="['Check', 'In Plantrip']"
        :rows="checks"
      />
      <p>
        Plantrip reads visa rules from the public Passport Index dataset and refreshes them twice a
        year, so a recent change may be missing. Treat its answer as a prompt to look, and an
        official government source as the final word.
      </p>
    </GuideSection>
  </PublicGuide>
</template>
