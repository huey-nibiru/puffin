import {
	formatMailboxList,
	type MailboxAddress,
} from "@/lib/mail/recipients";

export function RecipientLines({
	to,
	cc,
	bcc,
}: {
	to: MailboxAddress[];
	cc: MailboxAddress[];
	bcc: MailboxAddress[];
}) {
	if (to.length === 0 && cc.length === 0 && bcc.length === 0) return null;
	return (
		<div className="text-[12px] leading-5 text-zinc-500">
			{to.length > 0 && <p className="break-words">To: {formatMailboxList(to)}</p>}
			{cc.length > 0 && <p className="break-words">Cc: {formatMailboxList(cc)}</p>}
			{bcc.length > 0 && <p className="break-words">Bcc: {formatMailboxList(bcc)}</p>}
		</div>
	);
}
