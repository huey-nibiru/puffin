import {
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createTtlCache } from "@/lib/ttl-cache";

const SIGNED_URL_TTL_MS = 45 * 60 * 1000;
const signedUrlCache = createTtlCache<string>(SIGNED_URL_TTL_MS, 400);

function requireEnv(name: string): string {
	const value = process.env[name];
	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}
	return value;
}

let client: S3Client | null = null;

export function getS3Bucket(): string {
	return process.env.S3_BUCKET || "puffin-media";
}

export function getS3Client(): S3Client {
	if (client) return client;

	client = new S3Client({
		region: process.env.AWS_REGION ?? "us-east-2",
		endpoint: requireEnv("AWS_ENDPOINT_URL_S3"),
		forcePathStyle: true,
		credentials: {
			accessKeyId: requireEnv("AWS_ACCESS_KEY_ID"),
			secretAccessKey: requireEnv("AWS_SECRET_ACCESS_KEY"),
		},
	});

	return client;
}

export async function uploadObject(options: {
	key: string;
	body: Buffer;
	contentType: string;
}): Promise<{ bucket: string; key: string }> {
	const bucket = getS3Bucket();
	await getS3Client().send(
		new PutObjectCommand({
			Bucket: bucket,
			Key: options.key,
			Body: options.body,
			ContentType: options.contentType,
			ContentLength: options.body.length,
		}),
	);
	return { bucket, key: options.key };
}

export async function downloadObject(
	bucket: string,
	key: string,
): Promise<Buffer> {
	const result = await getS3Client().send(
		new GetObjectCommand({ Bucket: bucket, Key: key }),
	);
	const bytes = await result.Body?.transformToByteArray();
	if (!bytes) throw new Error("S3 object was empty.");
	return Buffer.from(bytes);
}

export async function getObjectUrl(
	bucket: string,
	key: string,
	expiresIn = 3600,
): Promise<string> {
	return signedUrlCache.get(`${bucket}:${key}:${expiresIn}`, () =>
		getSignedUrl(
			getS3Client(),
			new GetObjectCommand({ Bucket: bucket, Key: key }),
			{ expiresIn },
		),
	);
}
