import type { StaticImageData } from "next/image";
import almondCroissant from "./product-media/Almond_Croissant.png";
import blueberryPancake from "./product-media/Blueberry_Pancake.png";
import cinnamonRoll from "./product-media/Cinnamon_Roll.png";
import classicVanilla from "./product-media/Classic_Vanilla.png";
import cookieButter from "./product-media/Cookue_Butter_Syrup.png";
import dulceDeLeche from "./product-media/Dulce_de_Leche.png";
import peachCobble from "./product-media/Peach_Cobble.png";
import saltedPistachio from "./product-media/Salted_Pistachio.png";
import syrupPump from "./product-media/syrup_pump.avif";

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
	/** Fill in when the Shopify catalog is connected. */
	shopifyProductId: string | null;
	shopifyVariantId: string | null;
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
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "blueberry-pancake",
		handle: "blueberry-pancake",
		name: "Blueberry Pancake",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: blueberryPancake,
		imageFile: "Blueberry_Pancake.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "cinnamon-roll",
		handle: "cinnamon-roll",
		name: "Cinnamon Roll",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: cinnamonRoll,
		imageFile: "Cinnamon_Roll.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "classic-vanilla",
		handle: "classic-vanilla",
		name: "Classic Vanilla",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: classicVanilla,
		imageFile: "Classic_Vanilla.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "cookie-butter",
		handle: "cookie-butter",
		name: "Cookie Butter",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: cookieButter,
		imageFile: "Cookue_Butter_Syrup.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "dulce-de-leche",
		handle: "dulce-de-leche",
		name: "Dulce de Leche",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: dulceDeLeche,
		imageFile: "Dulce_de_Leche.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "peach-cobble",
		handle: "peach-cobble",
		name: "Peach Cobble",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: peachCobble,
		imageFile: "Peach_Cobble.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
	{
		id: "salted-pistachio",
		handle: "salted-pistachio",
		name: "Salted Pistachio",
		kind: "flavor",
		price: FLAVOR_PRICE,
		image: saltedPistachio,
		imageFile: "Salted_Pistachio.png",
		shopifyProductId: null,
		shopifyVariantId: null,
	},
];

export const SYRUP_PUMP: CatalogProduct = {
	id: "syrup-pump",
	handle: "syrup-pump",
	name: "Syrup Pump",
	kind: "pump",
	price: PUMP_PRICE,
	image: syrupPump,
	imageFile: "syrup_pump.avif",
	shopifyProductId: null,
	shopifyVariantId: null,
};

export const CATALOG: CatalogProduct[] = [...FLAVORS, SYRUP_PUMP];
