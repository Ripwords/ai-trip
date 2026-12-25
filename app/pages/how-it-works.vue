<script setup lang="ts">
import { GUIDE_PAGES, MONTHLY_AI_CREDITS, TRIP_LIMIT } from "#shared/utils/public-site"

const sources = [
  ["Which place to suggest", "AI"],
  ["Address and map position", "Google Maps"],
  ["Rating, hours, price level", "Google Maps, when it has them"],
  ["Description and suggested time", "AI"],
  ["Travel time between stops", "Google Maps"],
  ["Public holidays", "The date-holidays list (CC BY-SA 4.0)"],
]
const credits = [
  ["Outline for the whole trip", "1"],
  ["Each day drafted", "1"],
  ["A chat message", "1, or 2 if it needs a lot of research"],
  ["A chat message with Think harder", "3 times the normal cost"],
  ["Suggest a fix, or a deeper AI review", "1"],
  ["Automatic plan checks", "Free"],
  ["Planning by hand", "Free"],
]
</script>

<template>
  <PublicGuide
    :page="GUIDE_PAGES.howItWorks"
    heading="How Plantrip plans a trip"
    intro="You choose where and when. AI drafts each day, Google Maps confirms the places are real, and you decide what stays. Here is what happens at each step, what it costs, and what you should still check yourself."
  >
    <GuideSection heading="From dates to a day-by-day plan">
      <ol>
        <li>
          <strong>Pick a country and dates.</strong> That is all you need to create a trip. Pace,
          budget level, travellers, currency and interests are optional and make the drafts fit you
          better.
        </li>
        <li>
          <strong>Get an outline.</strong> AI suggests a theme for each empty day. Reword a theme,
          or untick the days you want to plan yourself.
        </li>
        <li>
          <strong>Draft the days.</strong> Plantrip fills the ticked days one at a time with stops,
          times and cost estimates.
        </li>
        <li>
          <strong>Review before anything changes.</strong> Drafts are not part of your plan until
          you add them, and you can undo adding them.
        </li>
        <li>
          <strong>Make it yours.</strong> Drag stops into a new order, change times, move a stop to
          another day, or add places of your own. You can also ask for a change in plain words and
          pick which parts of the answer to apply.
        </li>
      </ol>
    </GuideSection>

    <GuideSection heading="How does Plantrip know a place is real?">
      <p>
        An AI model can name a restaurant that never existed. So Plantrip treats an AI suggestion
        only as a name to search for. It looks the name up on Google Maps, and drops the suggestion
        if nothing matches. This table shows where each detail of an AI-suggested stop comes from.
      </p>
      <GuideTable
        caption="Where each detail of a stop comes from"
        :columns="['Detail', 'Source']"
        :rows="sources"
      />
      <p>
        A lookup proves that a place exists. It does not prove that you will like it, or that the
        AI's description is right in every detail. Stops that you type in yourself do not have to be
        on Google Maps.
      </p>
    </GuideSection>

    <GuideSection heading="What do AI credits cost?">
      <p>
        Nothing. Plantrip has no paid plan. Each account gets {{ MONTHLY_AI_CREDITS }} AI credits a
        month, and they reset on the 1st. For example, an outline and drafts for a seven-day trip
        use 8 credits.
      </p>
      <GuideTable caption="AI credits by task" :columns="['Task', 'Credits']" :rows="credits" />
      <p>An account can hold up to {{ TRIP_LIMIT }} trips.</p>
    </GuideSection>

    <GuideSection heading="What should you still check yourself?">
      <ul>
        <li>
          <strong>Holiday hours.</strong> Plantrip warns you when a stop is closed at its planned
          time, using the regular weekly hours. It also points out public holidays and well-known
          busy periods, but it does not know a place's special holiday hours. Some dates, such as
          Eid, follow the moon and can move by a day or two. A few countries, such as Nepal and
          Qatar, have no holiday list yet, and some lists are incomplete, so check official dates
          for a trip planned around a holiday.
        </li>
        <li>
          <strong>Weather.</strong> Overview shows a forecast for today at your destination and the
          next six days. For later dates, “Usually” shows recent years’ temperatures and how often
          it rained or snowed around that date. Weather covers the first 12 areas of your trip.
          Check the forecast again closer to your trip.
        </li>
        <li>
          <strong>Prices.</strong> Costs are estimates. Check the current price before you rely on
          one.
        </li>
        <li>
          <strong>Bookings.</strong> Plantrip does not book anything. If a place needs a reservation
          or a timed ticket, book it with the place.
        </li>
        <li>
          <strong>Entry rules.</strong> Confirm visa and passport rules with an official source. The
          <NuxtLink :to="GUIDE_PAGES.beforeYouFly.path">pre-flight checks guide</NuxtLink> explains
          what to look for.
        </li>
      </ul>
    </GuideSection>
  </PublicGuide>
</template>
