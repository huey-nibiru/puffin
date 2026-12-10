import { describe, expect, it } from "vitest";
import { emptyInboxForm } from "./model";
import { inTransaction, saveInboxPatch, type Query } from "./patch";

function mockQuery(failAt?: string) {
	const calls: { sql: string; params: unknown[] }[] = [];
	const query = (async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []) => {
		calls.push({ sql: sql.trim(), params });
		if (failAt && sql.includes(failAt)) throw new Error("boom");
		if (sql.includes("UPDATE inboxes")) return [{ id: "inbox-1" }] as unknown as T[];
		return [] as T[];
	}) as Query;
	return { calls, query };
}

const ids = {
	accountId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
	inboxId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
	actorId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
	memberIds: [] as string[],
	labelIds: [] as string[],
	storeIds: [] as string[],
};

describe("inbox patch transaction", () => {
	it("writes the inbox, related rows, and one audit entry per changed field", async () => {
		const { calls, query } = mockQuery();
		const current = emptyInboxForm("yousefmacer inbox");
		const saved = await saveInboxPatch(query, {
			...ids,
			current,
			patch: { name: "Studio inbox", bccEmail: "records@yourstore.com" },
		});
		expect(saved.settings.name).toBe("Studio inbox");
		expect(saved.changes.map((change) => change.field).sort()).toEqual(["bccEmail", "name"]);
		const sql = calls.map((call) => call.sql.split("\n")[0]);
		expect(sql[0]).toBe("BEGIN");
		expect(sql.some((line) => line.startsWith("UPDATE inboxes"))).toBe(true);
		expect(sql.filter((line) => line.startsWith("INSERT INTO audit_log"))).toHaveLength(2);
		expect(sql.at(-1)).toBe("COMMIT");
		const audit = calls.filter((call) => call.sql.startsWith("INSERT INTO audit_log"));
		expect(JSON.parse(String(audit[0]?.params[3]))).toMatchObject({
			field: "name",
			old: "yousefmacer inbox",
			new: "Studio inbox",
		});
	});

	it("rolls back when a statement fails", async () => {
		const { calls, query } = mockQuery("UPDATE inboxes");
		await expect(
			saveInboxPatch(query, {
				...ids,
				current: emptyInboxForm("Inbox"),
				patch: { name: "Renamed" },
			}),
		).rejects.toThrow("boom");
		expect(calls.map((call) => call.sql.split("\n")[0])).toEqual([
			"BEGIN",
			"UPDATE inboxes SET",
			"ROLLBACK",
		]);
	});

	it("does not open a transaction when nothing changed", async () => {
		const { calls, query } = mockQuery();
		const current = emptyInboxForm("Inbox");
		await saveInboxPatch(query, { ...ids, current, patch: {} });
		expect(calls).toHaveLength(0);
	});
});

describe("inTransaction", () => {
	it("commits after the work", async () => {
		const seen: string[] = [];
		const query = (async <T extends Record<string, unknown>>(sql: string) => {
			seen.push(sql);
			return [] as T[];
		}) as Query;
		await inTransaction(query, async () => "ok");
		expect(seen).toEqual(["BEGIN", "COMMIT"]);
	});
});
