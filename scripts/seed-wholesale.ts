import { config } from "dotenv";

config({ path: ".env" });

const STAGES = [
	"Outreach sent",
	"Followed up",
	"Interested",
	"Sample sent",
	"Tasting",
	"Ordering",
	"Not now",
	"Declined",
] as const;

const FIRST_NAMES = [
	"Ava",
	"Ben",
	"Cara",
	"Diego",
	"Elena",
	"Farah",
	"Gabe",
	"Hana",
	"Ivan",
	"Jules",
];

const LAST_NAMES = [
	"Adler",
	"Brooks",
	"Chen",
	"Diaz",
	"Ellis",
	"Frost",
	"Grant",
	"Hayes",
	"Ibarra",
	"Jones",
];

function ownerName(index: number) {
	const first = FIRST_NAMES[index % FIRST_NAMES.length];
	const last = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length];
	return `${first} ${last}`;
}

const CITIES = [
	{ city: "Los Angeles", state: "CA", lat: 34.0522, lng: -118.2437 },
	{ city: "San Francisco", state: "CA", lat: 37.7749, lng: -122.4194 },
	{ city: "San Diego", state: "CA", lat: 32.7157, lng: -117.1611 },
	{ city: "Sacramento", state: "CA", lat: 38.5816, lng: -121.4944 },
	{ city: "Portland", state: "OR", lat: 45.5152, lng: -122.6784 },
	{ city: "Seattle", state: "WA", lat: 47.6062, lng: -122.3321 },
	{ city: "Denver", state: "CO", lat: 39.7392, lng: -104.9903 },
	{ city: "Phoenix", state: "AZ", lat: 33.4484, lng: -112.074 },
	{ city: "Austin", state: "TX", lat: 30.2672, lng: -97.7431 },
	{ city: "Dallas", state: "TX", lat: 32.7767, lng: -96.797 },
	{ city: "Houston", state: "TX", lat: 29.7604, lng: -95.3698 },
	{ city: "Chicago", state: "IL", lat: 41.8781, lng: -87.6298 },
	{ city: "Minneapolis", state: "MN", lat: 44.9778, lng: -93.265 },
	{ city: "Detroit", state: "MI", lat: 42.3314, lng: -83.0458 },
	{ city: "Nashville", state: "TN", lat: 36.1627, lng: -86.7816 },
	{ city: "Atlanta", state: "GA", lat: 33.749, lng: -84.388 },
	{ city: "Miami", state: "FL", lat: 25.7617, lng: -80.1918 },
	{ city: "Charlotte", state: "NC", lat: 35.2271, lng: -80.8431 },
	{ city: "Washington", state: "DC", lat: 38.9072, lng: -77.0369 },
	{ city: "Philadelphia", state: "PA", lat: 39.9526, lng: -75.1652 },
	{ city: "New York", state: "NY", lat: 40.7128, lng: -74.006 },
	{ city: "Boston", state: "MA", lat: 42.3601, lng: -71.0589 },
	{ city: "Brooklyn", state: "NY", lat: 40.6782, lng: -73.9442 },
	{ city: "Oakland", state: "CA", lat: 37.8044, lng: -122.2712 },
	{ city: "Santa Monica", state: "CA", lat: 34.0195, lng: -118.4912 },
] as const;

const PREFIXES = [
	"Harbor",
	"Northstar",
	"Oak & Ember",
	"Riverbend",
	"Lumen",
	"Copper Kettle",
	"Fieldnote",
	"Marigold",
	"West End",
	"Bluebird",
	"Saffron",
	"Hearth",
	"Juniper",
	"Atlas",
	"Golden Hour",
	"Paper Crane",
	"Little Finch",
	"Cedar Room",
	"Market Lane",
	"Sunday Best",
];

const KINDS = [
	"Cafe",
	"Market",
	"Kitchen",
	"Bakery",
	"Grocer",
	"Hotel",
	"Deli",
	"Roastery",
	"Bistro",
	"Pantry",
];

const STREETS = [
	"Main Street",
	"Market Street",
	"Oak Avenue",
	"Union Street",
	"Broadway",
	"Pine Street",
	"Lake Avenue",
	"2nd Avenue",
	"Mission Street",
	"Grand Avenue",
];

const NEXT_STEPS: Record<(typeof STAGES)[number], string> = {
	"Outreach sent": "Wait for a reply",
	"Followed up": "Send the line sheet",
	Interested: "Book a tasting",
	"Sample sent": "Check in after samples land",
	Tasting: "Confirm first order",
	Ordering: "Schedule the next delivery",
	"Not now": "Circle back next quarter",
	Declined: "Close the loop",
};

function slug(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function jitter(base: number, index: number, span: number) {
	const wave = Math.sin(index * 12.9898) * 43758.5453;
	const unit = wave - Math.floor(wave);
	return Number((base + (unit - 0.5) * span).toFixed(6));
}

function dayOffset(daysAgo: number) {
	const date = new Date();
	date.setDate(date.getDate() - daysAgo);
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
}

function accountName(index: number) {
	const prefix = PREFIXES[index % PREFIXES.length];
	const kind = KINDS[Math.floor(index / PREFIXES.length) % KINDS.length];
	const city = CITIES[index % CITIES.length].city;
	return `${prefix} ${kind} ${city}`;
}

async function main() {
	const { withUnscopedTransaction } = await import("@/db");
	const { ensureWholesaleSchema } = await import("@/lib/wholesale/ddl");
	await ensureWholesaleSchema();

	const inserted = await withUnscopedTransaction(async (query) => {
		const [workspace] = await query<{ id: string }>(
			`SELECT id FROM workspaces ORDER BY created_at LIMIT 1`,
		);
		if (!workspace) {
			throw new Error("Create a workspace before seeding wholesale accounts.");
		}
		await query(`SELECT set_config('app.workspace_id', $1, true)`, [
			workspace.id,
		]);
		await query(
			`DELETE FROM wholesale_customers
			 WHERE workspace_id = $1 AND external_id LIKE 'sample_%'`,
			[workspace.id],
		);

		for (let i = 0; i < 100; i++) {
			const place = CITIES[i % CITIES.length];
			const stage = STAGES[i % STAGES.length];
			const name = accountName(i);
			const streetNo = 100 + ((i * 17) % 880);
			const street = STREETS[i % STREETS.length];
			const address = `${streetNo} ${street}, ${place.city}, ${place.state}`;
			const email = `orders@${slug(name)}.sample.test`;
			const owner = ownerName(i);
			const lastTouch = dayOffset(i % 28);
			const firstContact = dayOffset(20 + (i % 70));
			const ordering = stage === "Ordering";
			const orderedAt = ordering
				? i % 16 === 5
					? dayOffset(i % 12)
					: dayOffset(40 + (i % 50))
				: "";
			await query(
				`INSERT INTO wholesale_customers (
					workspace_id, external_id, email, name, company, tags, orders, spent,
					stage, waiting_on, owner, city, area, address, lat, lng, approx,
					next_step, notes, last_touch, first_contact, source, ordered_at,
					verified, wholesale, wholesale_manual, wholesale_why, updated_by
				) VALUES (
					$1, $2, $3, $4, $5, $6, $7, $8,
					$9, $10, $11, $12, $13, $14, $15, $16, false,
					$17, $18, $19, $20, $21, $22,
					true, true, true, $23, $24
				)`,
				[
					workspace.id,
					`sample_${String(i + 1).padStart(3, "0")}`,
					email,
					name,
					name,
					"sample, wholesale",
					ordering ? 2 + (i % 8) : 0,
					ordering ? String(480 + i * 35) : "0",
					stage,
					i % 3 === 0 ? "us" : "them",
					owner,
					place.city,
					place.city,
					address,
					jitter(place.lat, i, 0.08),
					jitter(place.lng, i + 19, 0.08),
					NEXT_STEPS[stage],
					`${name} is a sample wholesale account in ${place.city}.`,
					lastTouch,
					firstContact,
					"Sample data",
					orderedAt,
					"Sample data",
					owner,
				],
			);
		}

		const [count] = await query<{ n: string }>(
			`SELECT COUNT(*)::text AS n
			 FROM wholesale_customers
			 WHERE workspace_id = $1 AND wholesale = true`,
			[workspace.id],
		);
		return Number(count?.n || 0);
	});

	console.log(`Seeded 100 sample wholesale accounts. Wholesale total: ${inserted}.`);
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
