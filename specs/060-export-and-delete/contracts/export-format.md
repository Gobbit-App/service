# Export format v1 (060, D579)

The format is defined by `accountExportSchema` in `@gobbit/shared/account-export`. The API parses its response with this schema before sending it, so only the fields listed here can appear. A breaking change bumps `version`.

```jsonc
{
  "format": "gobbit-account-export",
  "version": 1,
  "exportedAt": "2026-12-06T10:00:00.000Z",
  "profile": {
    "email": "…",
    "username": "…" | null,
    "firstName": "…" | null,
    "lastName": "…" | null,
    "location": "…" | null,
    "avatarUrl": "https://…" | null,
    "createdAt": "…",
    "registeredVia": null | "waitlist_invite" | "deck_invite" | "link_invite" | "open_sign_in" | …,
    "settings": { "reminderEmails": true },
    "analyticsConsent": { "state": "allowed" | "declined" | null, "history": [{ "state": "…", "at": "…" }] }
  },
  "decks": [
    {
      "name": "…",
      "kind": "personal" | "shared" | "communal",
      "role": "owner" | "maintainer" | "editor" | "reader",
      "joinedAt": "…",
      "categories": [{ "name": "…" }],          // personal deck only; others list categories of exported cards
      "cards": [
        {
          "type": "text" | "link" | "image" | "table" | "calc" | "reminder" | "event" | "survey",
          "title": "…",
          "body": "…",                          // Markdown with the four directives
          "payload": { },                         // type payload; image publicIds become "url"
          "coverUrl": "https://…" | null,
          "categories": ["…"],
          "sources": [{ "label": "…", "url": "…" }],
          "status": "published" | "proposed" | "archived",
          "favorite": true,
          "createdAt": "…",
          "updatedAt": "…"
        }
      ]
    }
  ],
  "favorites": [{ "deck": "…", "title": "…" }],      // favorites on cards made by others: title only
  "surveyAnswers": [{ "deck": "…", "survey": "…", "answer": "…", "at": "…" }],
  "sharesSent": [{ "channel": "share_target" | "email" | "paste" | "import" | …, "deck": "…", "at": "…", "status": "…" }],
  "eventMutes": [{ "deck": "…", "card": "…", "at": "…" }],    // event cards the person muted
  "invitesSent": [{ "deck": "…", "role": "…", "state": "pending" | "accepted" | "cancelled" | "expired", "at": "…" }],
  "searches": [{ "query": "…", "at": "…" }],
  "devices": {
    "sessions": [{ "createdAt": "…", "lastSeenAt": "…", "browser": "…" }],
    "pushSubscriptions": [{ "createdAt": "…" }],
    "shareTokens": [{ "label": "…", "createdAt": "…", "lastUsedAt": "…" | null }],
    "googleSignIn": { "linked": true, "linkedAt": "…" } | null
  }
}
```

Smart share is operator-set and never shown by the API (050 FR-002), so `settings` omits it.

## Rules

- **Cards** are those the person created that are live and still visible to them: decks where they are a live member or owner, filtered by `visibleCategoriesWhere(role)` and `itemRevealedWhere()`. A card in a category they can no longer see is left out. A soft-deleted card is left out.
- **No other person**: there are no creator, inviter, reviewer or member names, and no address except their own. `invitesSent` lists address invites only, with no address. Invite links the person created are not exported (owner decision, 2026-12-07). `favorites` on other people's cards carry the title only.
- **No secrets**: no token values, hashes, push endpoints or keys, and no Google subject id.
- **Images** are delivery URLs, built by the same helper the public pages use. They are not embedded.
- **Proposals** the person made appear with `status: "proposed"`.
- **Search history** is included only while `search_queries` keeps it (it is pruned by the existing job).
- The web saves the file as `gobbit-export-YYYY-MM-DD.json`.
