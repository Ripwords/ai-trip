<p align="center">
  <img src=".github/assets/banner.png" alt="Plantrip — structured AI itineraries where every place is verified against Google Maps" width="100%" />
</p>

<h1 align="center">Plantrip</h1>

<p align="center">
  <strong>The AI trip planner that isn't allowed to make places up.</strong>
</p>

<p align="center">
  <a href="https://www.plantrip.my"><img alt="Live demo" src="https://img.shields.io/badge/demo-plantrip.my-d44425?style=flat-square" /></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-3d3328?style=flat-square" /></a>
  <img alt="Nuxt 4" src="https://img.shields.io/badge/Nuxt-4-00DC82?style=flat-square&logo=nuxtdotjs&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Bun" src="https://img.shields.io/badge/Bun-runtime-000000?style=flat-square&logo=bun&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/Postgres-Drizzle-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
  <a href="https://vercel.com"><img alt="Deployed on Vercel" src="https://img.shields.io/badge/deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white" /></a>
</p>

<p align="center">
  <a href="https://www.plantrip.my"><strong>Try it</strong></a> ·
  <a href="#run-it">Run it</a> ·
  <a href="docs/manual.md">Manual</a> ·
  <a href="docs/development.md">Development guide</a>
</p>

---

Ask a chatbot to plan a trip and it will happily book you lunch at a restaurant that closed in 2019.

Plantrip's AI can only **suggest** places. Google Maps has to find them before they reach your plan.

<p align="center">
  <img src=".github/assets/day.png" alt="A day in Kyoto in Plantrip: numbered stops with times and travel time between them, beside a map with the same numbered pins" width="100%" />
</p>

## How it works

```mermaid
flowchart LR
  A["Find ramen<br/>near Shibuya"] --> B["AI suggests<br/>candidates"]
  B --> C{"On Google<br/>Maps?"}
  C -- no --> D["Left out"]
  C -- yes --> E["Real hours, rating<br/>and coordinates"]
  E --> F["You press Add"]
```

Nothing in your plan changes until you say so, and you can undo it if you change your mind.

## What you get

<table>
  <tr>
    <td width="34%"><img src=".github/assets/phone.png" alt="The same Kyoto day on a phone" /></td>
    <td valign="top">
      <h3>🗺️ Plan</h3>
      Drag stops around, see travel times, and get told when a place is closed that day.
      <h3>👯 Go together</h3>
      Invite friends, vote on stops, comment and split the bill.
      <h3>✈️ Keep it in one place</h3>
      Flights, hotels, bookings, packing lists, visa rules and encrypted passports.
      <h3>📱 Take it with you</h3>
      Installs on your phone and syncs to your calendar.
    </td>
  </tr>
</table>

And when you're home, colour in the map:

<p align="center">
  <img src=".github/assets/travels.png" alt="The Travels page: a world map with visited countries coloured in, beside a searchable country list" width="100%" />
</p>

Every feature is explained in the [manual](docs/manual.md).

## Run it

You need [Bun](https://bun.sh), Docker, and keys for Google Maps, Google sign-in and [DeepSeek](https://platform.deepseek.com).

```bash
git clone https://github.com/Ripwords/ai-trip.git && cd ai-trip
bun install
cp .env.example .env    # add your keys
bun run docker:dev      # local Postgres
bun run db:migrate
bun run dev             # http://localhost:3000
```

For the Docker database, set both `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in `.env` to `postgresql://postgres:postgres@localhost:5437/ai_trip`.

The [development guide](docs/development.md) covers every environment variable, the architecture, the API and how to contribute.

## License

[MIT](LICENSE) © Teoh Jia Jing
