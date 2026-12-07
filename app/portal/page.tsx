/**
 * Phase 6: Customer Portal Login
 */

"use client";

import { useState } from "react";
import { PackageSearch } from "lucide-react";

export default function PortalLoginPage() {
	const [email, setEmail] = useState("");
	const [orderNumber, setOrderNumber] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setLoading(true);
		setError("");

		try {
			const response = await fetch("/api/portal/auth", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email, orderNumber }),
			});

			const data = await response.json();

			if (!response.ok) {
				setError(data.error || "Failed to authenticate");
				return;
			}

			// In production, show "Check your email for the magic link"
			// For now, redirect directly with the token
			if (data.token) {
				// Verify the token and redirect
				const verifyResponse = await fetch(
					`/api/portal/auth?token=${data.token}`,
				);

				if (verifyResponse.ok) {
					window.location.href = `/portal/orders?orderId=${data.token}`;
				} else {
					setError("Failed to verify token");
				}
			}
		} catch (err) {
			setError("Something went wrong. Please try again.");
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
			<div className="max-w-md w-full">
				<div className="bg-white rounded-xl shadow-sm p-8">
					<div className="flex flex-col items-center mb-8">
						<div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center mb-4">
							<PackageSearch className="w-8 h-8 text-white" />
						</div>
						<h1 className="text-2xl font-bold text-gray-900">
							Customer Portal
						</h1>
						<p className="text-gray-600 text-center mt-2">
							Manage your orders and returns
						</p>
					</div>

					<form onSubmit={handleSubmit} className="space-y-5">
						<div>
							<label
								htmlFor="email"
								className="block text-sm font-medium text-gray-700 mb-1">
								Email address
							</label>
							<input
								type="email"
								id="email"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								required
								className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								placeholder="you@example.com"
							/>
						</div>

						<div>
							<label
								htmlFor="orderNumber"
								className="block text-sm font-medium text-gray-700 mb-1">
								Order number
							</label>
							<input
								type="text"
								id="orderNumber"
								value={orderNumber}
								onChange={(e) => setOrderNumber(e.target.value)}
								required
								className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								placeholder="#1234"
							/>
							<p className="text-xs text-gray-500 mt-1">
								Found in your order confirmation email
							</p>
						</div>

						{error && (
							<div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">
								{error}
							</div>
						)}

						<button
							type="submit"
							disabled={loading}
							className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
							{loading ? "Verifying..." : "Access my orders"}
						</button>
					</form>

					<div className="mt-6 text-center">
						<a
							href="/portal/help"
							className="text-sm text-blue-600 hover:text-blue-700">
							Need help?
						</a>
					</div>
				</div>

				<div className="mt-6 text-center text-sm text-gray-600">
					<p>
						For security, we'll verify your email and order before granting
						access.
					</p>
				</div>
			</div>
		</div>
	);
}
