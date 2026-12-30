import raw from "./us-merc.json";

export type OpsMapInset = {
	width: number;
	top: number;
	height: number;
	left: number;
	bbox: Array<{ x: number; y: number }>;
};

export type OpsMapData = {
	width: number;
	height: number;
	projection?: { centralMeridian?: number };
	insets: OpsMapInset[];
	paths: Record<string, { path: string; name?: string }>;
};

export const US_MERC = raw as OpsMapData;

export function projectLatLng(
	lat: number,
	lng: number,
	map: OpsMapData = US_MERC,
): [number, number] {
	if (!map.insets?.length) {
		return [((lng + 125) / 59) * 960, ((50 - lat) / 26) * 600];
	}
	const meridian = map.projection?.centralMeridian || 0;
	const radius = 6381372;
	const x = radius * (lng - meridian) * (Math.PI / 180);
	const y = -radius * Math.log(Math.tan(((90 + lat) * Math.PI) / 360));
	const inset =
		map.insets.find(
			(item) =>
				x >= item.bbox[0].x &&
				x <= item.bbox[1].x &&
				y >= item.bbox[0].y &&
				y <= item.bbox[1].y,
		) ||
		map.insets.reduce((best, item) =>
			item.width * item.height > best.width * best.height ? item : best,
		);
	const box = inset.bbox;
	const px =
		((x - box[0].x) / (box[1].x - box[0].x)) * inset.width + inset.left;
	const py =
		((y - box[0].y) / (box[1].y - box[0].y)) * inset.height + inset.top;
	if (
		!(
			px > -50 &&
			px < (map.width || 960) + 50 &&
			py > -50 &&
			py < (map.height || 600) + 50
		)
	) {
		return [((lng + 125) / 59) * 960, ((50 - lat) / 26) * 600];
	}
	return [px, py];
}
