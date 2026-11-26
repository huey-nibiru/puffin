import type { StaticImageData } from "next/image";
import almondCroissant from "./product-media/Almond_Croissant.png";
import blueberryPancake from "./product-media/Blueberry_Pancake.png";
import cinnamonRoll from "./product-media/Cinnamon_Roll.png";
import classicVanilla from "./product-media/Classic_Vanilla.png";
import cookieButter from "./product-media/Cookue_Butter_Syrup.png";
import dulceDeLeche from "./product-media/Dulce_de_Leche.png";
import peachCobble from "./product-media/Peach_Cobble.png";
import saltedPistachio from "./product-media/Salted_Pistachio.png";
import syrupPump from "./product-media/syrup_pump.png";

export const FLAVOR_PRICE = 18.95;
export const PUMP_PRICE = 3.95;

export const STOCK_UP_TIERS = [
	{ bottles: 2, percent: 5 },
	{ bottles: 3, percent: 10 },
	{ bottles: 4, percent: 15 },
] as const;

export type ProductKind = "flavor" | "pump";

export type CatalogProduct = {
	id: string;
	handle: string;
	name: string;
	kind: ProductKind;
	price: number;
	image: StaticImageData;
	imageFile: string;
	/** Shopify product handle used to resolve the live variant. */
	shopifyHandle: string;
};

export const FLAVORS: CatalogProduct[] = [
	{
		id: "almond-croissant",
		handle: "almond-croissant",
		name: "Almond Croissant",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: almondCroissant,
		imageFile: "Almond_Croissant.png",
		shopifyHandle: "almond-syrup",
	},
	{
		id: "blueberry-pancake",
		handle: "blueberry-pancake",
		name: "Blueberry Pancake",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: blueberryPancake,
		imageFile: "Blueberry_Pancake.png",
		shopifyHandle: "blueberry-coffee-syrup",
	},
	{
		id: "cinnamon-roll",
		handle: "cinnamon-roll",
		name: "Cinnamon Roll",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: cinnamonRoll,
		imageFile: "Cinnamon_Roll.png",
		shopifyHandle: "cinnamon-syrup",
	},
	{
		id: "classic-vanilla",
		handle: "classic-vanilla",
		name: "Classic Vanilla",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: classicVanilla,
		imageFile: "Classic_Vanilla.png",
		shopifyHandle: "classic-vanilla-syrup",
	},
	{
		id: "cookie-butter",
		handle: "cookie-butter",
		name: "Cookie Butter",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: cookieButter,
		imageFile: "Cookue_Butter_Syrup.png",
		shopifyHandle: "cookie-butter-syrup",
	},
	{
		id: "dulce-de-leche",
		handle: "dulce-de-leche",
		name: "Dulce de Leche",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: dulceDeLeche,
		imageFile: "Dulce_de_Leche.png",
		shopifyHandle: "dulce-de-leche-syrup",
	},
	{
		id: "peach-cobble",
		handle: "peach-cobble",
		name: "Peach Cobble",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: peachCobble,
		imageFile: "Peach_Cobble.png",
		shopifyHandle: "peach-cobbler-syrup",
	},
	{
		id: "salted-pistachio",
		handle: "salted-pistachio",
		name: "Salted Pistachio",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: saltedPistachio,
		imageFile: "Salted_Pistachio.png",
		shopifyHandle: "salted-pistachio-coffee-syrup",
	},
];

export const SYRUP_PUMP: CatalogProduct = {
	id: "syrup-pump",
	handle: "syrup-pump",
	name: "Syrup Pump",
	kind: "pump",
	price: PUMP_PRICE,
	image: syrupPump,
	imageFile: "syrup_pump.png",
	shopifyHandle: "syrup-pump",
};

export const CATALOG: CatalogProduct[] = [...FLAVORS, SYRUP_PUMP];

export type StoreCatalogProduct = {
	id: string;
	handle: string;
	name: string;
	kind: ProductKind;
	price: number;
	imageFile: string;
	shopifyHandle: string;
};

export type StoreCatalog = {
	stockUpTiers: { bottles: number; percent: number }[];
	products: StoreCatalogProduct[];
};

export const PRODUCT_IMAGES: Record<string, StaticImageData> = {
	"Almond_Croissant.png": almondCroissant,
	"Blueberry_Pancake.png": blueberryPancake,
	"Cinnamon_Roll.png": cinnamonRoll,
	"Classic_Vanilla.png": classicVanilla,
	"Cookue_Butter_Syrup.png": cookieButter,
	"Dulce_de_Leche.png": dulceDeLeche,
	"Peach_Cobble.png": peachCobble,
	"Salted_Pistachio.png": saltedPistachio,
	"syrup_pump.png": syrupPump,
};

const EMPTY_CATALOG: StoreCatalog = { stockUpTiers: [], products: [] };

export function parseStoreCatalog(value: unknown): StoreCatalog {
	if (!value || typeof value !== "object") return EMPTY_CATALOG;
	const raw = value as { stockUpTiers?: unknown; products?: unknown };
	const stockUpTiers = Array.isArray(raw.stockUpTiers)
		? raw.stockUpTiers.flatMap((tier) => {
				if (!tier || typeof tier !== "object") return [];
				const row = tier as { bottles?: unknown; percent?: unknown };
				const bottles = Number(row.bottles);
				const percent = Number(row.percent);
				if (!Number.isFinite(bottles) || !Number.isFinite(percent)) return [];
				return [{ bottles, percent }];
			})
		: [];
	const products = Array.isArray(raw.products)
		? raw.products.flatMap((product) => {
				if (!product || typeof product !== "object") return [];
				const row = product as Partial<StoreCatalogProduct>;
				if (
					typeof row.id !== "string" ||
					typeof row.name !== "string" ||
					(row.kind !== "flavor" && row.kind !== "pump") ||
					typeof row.shopifyHandle !== "string"
				) {
					return [];
				}
				const price = Number(row.price);
				if (!Number.isFinite(price)) return [];
				return [
					{
						id: row.id,
						handle: typeof row.handle === "string" ? row.handle : row.id,
						name: row.name,
						kind: row.kind,
						price,
						imageFile: typeof row.imageFile === "string" ? row.imageFile : "",
						shopifyHandle: row.shopifyHandle,
					},
				];
			})
		: [];
	return { stockUpTiers, products };
}

/** Stored on the workspace. Local images are attached again by filename when present. */
export const CATALOG_SEED = {
	stockUpTiers: STOCK_UP_TIERS.map((tier) => ({
		bottles: tier.bottles,
		percent: tier.percent,
	})),
	products: CATALOG.map(({ image: _image, ...product }) => product),
};
