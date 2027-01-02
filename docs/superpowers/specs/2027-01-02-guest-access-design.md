# Guest access

Lets someone join one trip without an account, using the share link plus a code. The owner chooses how much a guest can see and do.

## Who can open the link

| Setting              | Who gets in                                   | What they get                                                                            |
| -------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Anyone with the link | Anyone                                        | Days and places only. This is how links worked before, and existing links stay this way. |
| People with the code | Anyone with the link and the 8-character code | The plan only, everything (read-only), or everything plus changing stops.                |

The level belongs to the link, not to a person. Changing it applies to every guest on their next request.

## Approaches considered

1. **better-auth's anonymous plugin.** It adds a public `POST /sign-in/anonymous`, which would hand out users without a code. Worse, it issues an ordinary session, so every route that calls `requireAuth` would accept a guest until someone remembered to refuse one.
2. **A code on the shared page only.** Simple, but cannot support editing or a list of who joined.
3. **A separate guest cookie (chosen).** better-auth never sees it, so `requireAuth`, MCP, OAuth and every user feature refuse guests without any new check. A route accepts guests only by calling `requireTripVisitor(event, level)`.

## Decisions

- A guest is a `user` row (comments and the activity log need one) with a `guest-…@guest.invalid` address and no better-auth session or account, plus a `trip_members` row holding the SHA-256 of their cookie.
- `trip_guest_access` has one row per trip in code mode: the level and the encrypted code. No row means the link is open and plan-only, so "open link that allows editing" cannot be stored. It is its own table so the code never travels with a `trips` row.
- `requireTripAccess` works out a guest's role from that row each time. Turning sharing off, expiry, removal and a lower level all take effect on the next request.
- Plan-only guests never reach `/api/trips/**`. They use the same reduced response as an open link.
- Code: 8 characters from 31, without 0, O, 1, I and L, from a CSPRNG, compared in constant time.
- Wrong codes are counted in Postgres with one atomic upsert made before the comparison: 5 per address and trip in 15 minutes, 50 per trip in an hour. IPv6 counts per /64. A blocked address stops adding to the trip's count. Only joining is limited, so guests already in are unaffected.
- Removing a guest also changes the code. Turning sharing off, or switching to an open link, removes every guest.
- At most 20 guests at once per trip.
- A guest with edit access can add, move, change and delete stops, vote and comment. Money, bookings, hotels, lists, notes and settings stay read-only. Adding a stop may search Google Places; nothing else that costs money is open to guests, except the cached travel times worked out after a stop changes.
- Guests don't see booking confirmation numbers, members' flights, the AI chat or the activity log, which can name people who were invited.
- If a guest signs in with Google, that account does not inherit the trip. The browser still holds the guest pass, so the trip still opens there. Inviting their email makes them a full member, and membership wins over the guest pass.

## Non-goals

A code per person, guest access to more than one trip at a time through one code, turning a guest into an account, and copying a trip from a coded link.
