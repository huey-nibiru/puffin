"use client";

import { setPassword } from "./actions";
import { DeskField, DeskForm, fieldClass } from "./desk-form";

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
	return (
		<DeskForm action={setPassword} submitLabel="Save password">
			{hasPassword && (
				<DeskField label="Current password">
					<input
						name="current"
						type="password"
						autoComplete="current-password"
						required
						className={fieldClass}
					/>
				</DeskField>
			)}
			<DeskField label="New password">
				<input
					name="password"
					type="password"
					autoComplete="new-password"
					required
					minLength={8}
					className={fieldClass}
				/>
			</DeskField>
			<DeskField label="Confirm password">
				<input
					name="confirm"
					type="password"
					autoComplete="new-password"
					required
					minLength={8}
					className={fieldClass}
				/>
			</DeskField>
		</DeskForm>
	);
}
