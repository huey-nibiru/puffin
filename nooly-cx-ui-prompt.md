# Update Nooly CX UI to match the current Puffin desk

You are working in the Nooly CX app (`nooly-support-platform`). Restyle it so the signed-in desk looks and behaves like the current Puffin desk. Keep Nooly CX’s backend data, queries, schema, auth, and routes. Change presentation only.

The visual source of truth is the Puffin repo at `/Users/cyberking/Documents/Github/puffin`, especially:

- `app/home/desk/shell.tsx` — sidebar and page chrome
- `app/home/desk/user-menu.tsx` — account menu
- `app/main/page.tsx` — conversation panel frame
- `app/ticket-queue/open-mail/inbox-toolbar.tsx` — list toolbar
- `app/ticket-queue/open-mail/open-mail-list.tsx` — conversation cards
- `app/globals.css` and `lib/color-theme.ts` — Earth, Fire, Water, Air, plus light, dark, and system

Read those files before editing. Reproduce the layout and interaction. Do not copy Puffin’s database, Gmail ingest, ticket queries, or new API routes into Nooly CX.

## Do not change

- Database schema, migrations, and SQL.
- Server actions, API routes, auth, OAuth, and workspace scoping.
- How mail, tickets, customers, orders, and integrations are loaded or written.
- Existing route paths. Point the new chrome at the routes Nooly CX already has.
- Real account, store, user, and mailbox values. Never hardcode a name, email, or store from Puffin.

If a control in the target UI has no backend in Nooly CX, render it with local component state and leave it unwired. Do not add tables or endpoints to support it.

## App chrome

Replace the current icon-rail plus resizable channel column (`app/ticket-queue/shell/sidebar-client.tsx`) with one inset sidebar.

- The page is `h-dvh`, no page scroll. Background is the theme page color.
- Desktop sidebar sits in `py-2 pl-2`. The aside is `w-60`, `rounded-2xl`, `border`, light shadow, fill `#F2F2F2`. Do not put `overflow-hidden` on the aside. The account menu must paint outside it.
- Collapsed sidebar is `w-[72px]` and shows one-letter labels.
- Below `lg`, the sidebar is a fixed drawer, full height, only the right corners rounded, with a scrim. A menu button in the content opens it.
- Content sits beside the sidebar. The conversation page has `p-2` and one rounded panel (`rounded-xl`, border, `bg-surface-muted`, soft shadow) that fills the remaining height. Hide the page header on that screen. The panel title lives in the list toolbar.

## Sidebar contents

Top row: store mark, store name, chevron, then search, create, and collapse. Search filters the nav labels in place. Create is a small menu of links to screens that already exist (new conversation, inbox settings, views, labels). Do not invent destinations.

Helpdesk / Marketing is a two-part pill. Helpdesk is the live app. Marketing items can link to existing marketing routes or stay as labeled placeholders if those routes do not exist. Do not build a marketing backend.

Helpdesk nav, using Nooly CX’s existing hrefs and counts:

- Getting started, with the real checklist fraction when that data exists
- Home
- All conversations
- Comments
- Spam
- Tools: AI agent, Customer portal, Reports, Customers
- Views: AI agent, Open tickets, Pending, Resolved tickets
- Inboxes: a plus on the right edge of the heading that goes to the existing inbox settings page. Under it, one row per real connected inbox (the connected mailbox address). Clicking a row opens that inbox’s existing list. A log-out icon on the mailbox row disconnects only if Nooly CX already has that action. A Contact form row opens the existing contact-form list if that channel already exists. Do not add a channel filter, query param, or SQL predicate that Nooly CX does not already use.
- Labels and contact reasons from existing facet data. Empty labels say “No labels yet”.

Active item: `bg-accent-soft`, medium weight, `text-accent`. All conversations is not active when a specific inbox is selected.

Footer, one row: circular initial, email, and role, then icon buttons for notifications, settings, and help. Notifications and help can open a small local popover if there is no backend. Settings opens the existing settings area. Clicking the identity group opens the account menu upward.

## Account menu

Opens upward from the footer chip, `w-[312px]`, `bg-background`, stacked white-or-surface cards with gaps, `rounded-[22px]` outer shell. Use the signed-in user and the current store. Sections, top to bottom:

1. Header card: gray initial, bold name, email if it differs from the name, chevron. Links to the existing profile page.
2. Status card: Online (green), Busy (orange), Offline (red), with the selected one in a pill. “Mark offline automatically” with the subtitle “When inactive for 15 minutes” and a toggle. “1 agent online” with an initial and a chevron. Presence and the toggle are local state.
3. Preferences card: Interface sounds toggle (local). Appearance: sun, moon, and monitor, wired to the real light / dark / system theme. Sidebar Attached / Floating (local only; Floating does not change layout). Four color swatches: Earth, Fire, Water, Air, wired to the real color theme. Custom scene “Gradient” and Glass “Frosted” are local rows. “More in look and feel” links to profile.
4. Account card: Switch account, showing the current store name, listing the user’s real workspaces and calling the existing switch action. Keyboard shortcuts is a local row.
5. Its own card: Log out, in red (`#E11D48`), using the existing sign-out action.

Remove any older profile color picker (Puffin, Mono, Lava, Coral reef, Earth). Color choice lives in this menu.

The menu chrome uses theme tokens (`bg-background`, `bg-surface`, `text-foreground`). Do not hardcode the lavender menu background.

## Color themes

Earth is the default `:root` and `.dark` palette. Fire, Water, and Air override `html[data-color-theme]`, including dark variants.

- Earth: ground `#f3efe6`, ink `#2e291f`, accent `#6d7344`
- Fire: ground `#fbf3f1`, ink `#3f1614`, accent `#d14332`. Dark fire is crimson, not brown: background `#24080e`, surface `#360e16`, selected `#7a2030`, accent `#f04444`
- Water: ground `#eef3f2`, ink `#1a2c30`, accent `#3d6f6c`
- Air: ground `#f4f6f5`, ink `#243036`, accent `#6d8794`

Copy the token sets from Puffin `app/globals.css` and `lib/color-theme.ts`. Remap zinc to the active theme so existing zinc utilities follow it. Persist appearance in the same way Nooly CX already stores theme. Persist the color theme only if Nooly CX already saves a user preference. Otherwise keep it in `localStorage` and `document.documentElement.dataset.colorTheme`.

Inbox surfaces use these tokens: panel, cards, menus, unread dot (`bg-accent`), and buttons. Do not hardcode lavender or `#1F93FF`.

## Conversation list

Keep the existing thread query and open-thread route. Change the row into a separate card.

- List: `flex flex-col gap-2 px-2 py-2` inside the rounded panel.
- Card: `rounded-2xl bg-surface`, light shadow. The open card gets `ring-1 ring-accent/40`.
- Left: 32px circle with the sender’s initial. Color can be a stable hash of the sender name. On hover, the circle hides and a checkbox covers it.
- First line: bold sender, a tiny mail icon, then right-aligned time. A 6px unread dot in `bg-accent` sits immediately left of the time. Do not print the word “Unread”.
- Second line: subject. Third line, when the row is detailed: one truncated gray preview. “No preview” when the body is empty.
- A chevron is absolutely positioned at the top right and appears only on hover. It opens the existing row actions (assign, read state, pending, resolve, spam, hide) using the actions Nooly CX already has.

Toolbar inside the panel, not in the page header:

- Title is “Conversations”, or the inbox name when one inbox is selected.
- A more menu (select all, mark all read) if those actions already exist.
- A status pill with an accent dot: Open, Pending, Resolved, Hidden, Spam, and All. Each item navigates with the existing status or view params. Do not invent a new status model.
- Mine, Unassigned, and All tabs, wired to the existing assignment filters. Show a count only when the current query already returns one.
- Filter and display controls can match the Puffin menus visually. If a filter field does not change Nooly CX’s query, keep the control but do not add SQL to make it work.

List width can stay on Nooly CX’s existing resize behavior. Arrow keys can move the selection and open a thread only if that keyboard handling already exists or can be added entirely on the client without new endpoints.

## Thread view

Keep the existing message list, reply composer, assignment, status, and customer side panel. Restyle them with the same tokens: surface cards, zinc borders, accent for the selected state. Do not change reply sending, Shopify lookups, or ticket mutations.

## Settings, home, and other pages

Wrap existing pages in the new shell so the sidebar and account menu are the same everywhere. Do not redesign their data. Settings pages can use the same surface cards and type scale. Inbox settings still shows the real connection state and the existing connect and disconnect actions.

## Check

- Sidebar is inset and rounded on desktop, and a drawer on a narrow viewport. The account menu opens upward and is not clipped.
- Earth, Fire, Water, and Air change the page, cards, and unread dot. Dark Fire reads red, not brown.
- All conversations, a connected inbox, and Contact form still show the same records they showed before. Only the frame and row layout change.
- Opening, replying, assigning, and changing status still call the existing actions.
- No schema, query, or API diff except a theme preference write that already existed.
