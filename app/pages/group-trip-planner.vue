<script setup lang="ts">
import { GUIDE_PAGES } from "#shared/utils/public-site"

const roles = [
  ["See the plan", "Yes", "Yes", "Yes"],
  ["Vote and comment", "Yes", "Yes", "Yes"],
  ["Change stops and stays", "Yes", "Yes", "No"],
  ["Use the AI on the trip", "Yes", "Yes", "No"],
  ["Add expenses and bookings", "Yes", "Yes", "No"],
  ["Invite people", "Yes", "Yes", "No"],
  ["Create a public share link", "Yes", "No", "No"],
]
const balances = [
  ["Ana", "$300", "$130", "Gets $170"],
  ["Ben", "$90", "$130", "Owes $40"],
  ["Cho", "$0", "$130", "Owes $130"],
]
</script>

<template>
  <PublicGuide
    :page="GUIDE_PAGES.groupTripPlanner"
    heading="Plan a group trip in one place"
    intro="A group trip in Plantrip is one shared itinerary with votes, comments and a running tally of who paid for what. Everyone sees the same plan, and you choose who can change it."
  >
    <GuideSection heading="Who can do what?">
      <p>
        Invite each person by email as an editor or a viewer. They sign in with the Google account
        for that address. Give the editor role to the people who are planning, and the viewer role
        to the people who only want to follow along and have a say.
      </p>
      <GuideTable
        caption="What each role can do on a group trip"
        :columns="['Action', 'Owner', 'Editor', 'Viewer']"
        :rows="roles"
      />
    </GuideSection>

    <GuideSection heading="How do you agree on what to do?">
      <p>
        Each stop has a vote up, a vote down and its own comment thread, so a discussion stays with
        the place it is about. Viewers can vote and comment too. Votes guide the group. They never
        add or remove a stop by themselves.
      </p>
      <ul>
        <li>Add more stops than you need, then let the group vote before you cut the list.</li>
        <li>Put the reason in a comment, such as "closed on Mondays" or "20 minutes away".</li>
        <li>Have one or two editors make the final changes, so the plan stays coherent.</li>
      </ul>
    </GuideSection>

    <GuideSection heading="How do you split the costs?">
      <p>
        Record who paid and who shared the cost. You can split an expense equally, by exact amounts,
        by shares or by percentage. Expenses in other currencies are converted to the trip's
        currency. Plantrip then works out a short list of payments that settles everything.
      </p>
      <p>
        <strong>Example.</strong> Ana pays $300 for an apartment and Ben pays $90 for dinner. Both
        are split equally between three people, so each share is $130.
      </p>
      <GuideTable
        caption="Example of a settled group trip"
        :columns="['Person', 'Paid', 'Share', 'Balance']"
        :rows="balances"
      />
      <p>
        Two payments settle the trip: Cho pays Ana $130, and Ben pays Ana $40. Plantrip shows who
        owes what but does not move money, so you pay each other however you normally do.
      </p>
    </GuideSection>

    <GuideSection heading="How do you show the plan to other people?">
      <p>
        The owner can create a share link that lasts 30 days or until it is revoked. Anyone with the
        link can see the days and places without an account. It never shows hotels, notes, costs or
        bookings, and Plantrip asks search engines not to index it. Someone who likes the plan can
        copy it into their own account and choose new dates.
      </p>
    </GuideSection>
  </PublicGuide>
</template>
