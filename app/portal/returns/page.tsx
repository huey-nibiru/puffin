/**
 * Phase 6: Customer Portal - Returns Flow
 */

"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Package, CheckCircle, AlertCircle } from "lucide-react";

type ReturnItem = {
	lineItemId: string;
	variantId: string;
	productTitle: string;
	variantTitle?: string;
	quantity: number;
	price: number;
	maxQuantity: number;
	notes?: string;
};

type ReturnReason =
	| "wrong_item"
	| "defective"
	| "not_as_described"
	| "changed_mind"
	| "size_fit"
	| "other";

const RETURN_REASONS: { value: ReturnReason; label: string }[] = [
	{ value: "wrong_item", label: "Wrong item received" },
	{ value: "defective", label: "Item is defective" },
	{ value: "not_as_described", label: "Not as described" },
	{ value: "changed_mind", label: "Changed my mind" },
	{ value: "size_fit", label: "Size or fit issue" },
	{ value: "other", label: "Other" },
];

export default function PortalReturnsPage() {
	const searchParams = useSearchParams();
	const [order, setOrder] = useState<any>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const [returnNumber, setReturnNumber] = useState("");

	const [selectedItems, setSelectedItems] = useState<ReturnItem[]>([]);
	const [reason, setReason] = useState<ReturnReason>("other");
	const [reasonNote, setReasonNote] = useState("");

	useEffect(() => {
		const orderId = searchParams.get("orderId");
		if (!orderId) {
			setError("No order ID provided");
			setLoading(false);
			return;
		}

		loadOrder(orderId);
	}, [searchParams]);

	const loadOrder = async (orderId: string) => {
		try {
			const response = await fetch(`/api/portal/orders?orderId=${orderId}`);
			const data = await response.json();

			if (!response.ok) {
				setError(data.error || "Failed to load order");
				return;
			}

			setOrder(data.order);
		} catch (err) {
			setError("Failed to load order");
		} finally {
			setLoading(false);
		}
	};

	const toggleItem = (item: any) => {
		const existing = selectedItems.find((i) => i.lineItemId === item.id);

		if (existing) {
			setSelectedItems(selectedItems.filter((i) => i.lineItemId !== item.id));
		} else {
			setSelectedItems([
				...selectedItems,
				{
					lineItemId: item.id,
					variantId: item.variant_id,
					productTitle: item.name,
					variantTitle: item.variant_title,
					quantity: 1,
					price: parseFloat(item.price),
					maxQuantity: item.quantity,
				},
			]);
		}
	};

	const updateItemQuantity = (lineItemId: string, quantity: number) => {
		setSelectedItems(
			selectedItems.map((item) =>
				item.lineItemId === lineItemId
					? { ...item, quantity: Math.max(1, Math.min(quantity, item.maxQuantity)) }
					: item,
			),
		);
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();

		if (selectedItems.length === 0) {
			setError("Please select at least one item to return");
			return;
		}

		setSubmitting(true);
		setError("");

		try {
			const response = await fetch("/api/portal/returns", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					orderId: order.id,
					orderName: order.name,
					items: selectedItems,
					reason,
					reasonNote: reasonNote.trim() || undefined,
				}),
			});

			const data = await response.json();

			if (!response.ok) {
				setError(data.error || "Failed to submit return");
				return;
			}

			setReturnNumber(data.returnNumber);
			setSubmitted(true);
		} catch (err) {
			setError("Failed to submit return request");
		} finally {
			setSubmitting(false);
		}
	};

	if (loading) {
		return (
			<div className="min-h-screen bg-gray-50 flex items-center justify-center">
				<div className="text-center">
					<div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4" />
					<p className="text-gray-600">Loading order...</p>
				</div>
			</div>
		);
	}

	if (error && !order) {
		return (
			<div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
				<div className="bg-white rounded-xl shadow-sm p-8 max-w-md w-full text-center">
					<AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
					<h2 className="text-xl font-bold text-gray-900 mb-2">
						Unable to load order
					</h2>
					<p className="text-gray-600 mb-6">{error}</p>
					<a
						href="/portal"
						className="inline-block bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700">
						Back to login
					</a>
				</div>
			</div>
		);
	}

	if (submitted) {
		return (
			<div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
				<div className="bg-white rounded-xl shadow-sm p-8 max-w-md w-full text-center">
					<CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
					<h2 className="text-2xl font-bold text-gray-900 mb-2">
						Return request submitted
					</h2>
					<p className="text-gray-600 mb-6">
						Your return request has been submitted successfully. Our team will
						review it shortly.
					</p>
					<div className="bg-gray-100 rounded-lg p-4 mb-6">
						<div className="text-sm text-gray-600 mb-1">Return number</div>
						<div className="text-xl font-bold text-gray-900">{returnNumber}</div>
					</div>
					<div className="space-y-3">
						<a
							href={`/portal/orders?orderId=${order.id}`}
							className="block w-full bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700">
							Back to order
						</a>
						<a
							href="/portal/help"
							className="block w-full text-blue-600 hover:text-blue-700">
							Need help?
						</a>
					</div>
				</div>
			</div>
		);
	}

	const totalRefund = selectedItems.reduce(
		(sum, item) => sum + item.quantity * item.price,
		0,
	);

	return (
		<div className="min-h-screen bg-gray-50">
			<div className="max-w-3xl mx-auto px-4 py-8">
				<div className="bg-white rounded-xl shadow-sm p-6 mb-6">
					<h1 className="text-2xl font-bold text-gray-900 mb-2">
						Request a return
					</h1>
					<p className="text-gray-600">
						Select the items you'd like to return from order {order.name}
					</p>
				</div>

				<form onSubmit={handleSubmit} className="space-y-6">
					{/* Items selection */}
					<div className="bg-white rounded-xl shadow-sm p-6">
						<h2 className="text-lg font-bold text-gray-900 mb-4">
							Select items
						</h2>
						<div className="space-y-3">
							{order.lineItems.map((item: any, i: number) => {
								const selected = selectedItems.find(
									(si) => si.lineItemId === item.id,
								);

								return (
									<div
										key={i}
										className={`p-4 border rounded-lg cursor-pointer transition-colors ${
											selected
												? "border-blue-500 bg-blue-50"
												: "border-gray-300 hover:bg-gray-50"
										}`}
										onClick={() => toggleItem(item)}>
										<div className="flex gap-4">
											<div className="w-12 h-12 bg-gray-100 rounded flex items-center justify-center flex-shrink-0">
												<Package className="w-6 h-6 text-gray-400" />
											</div>
											<div className="flex-1">
												<div className="font-medium text-gray-900">
													{item.name}
												</div>
												<div className="text-sm text-gray-600">
													${item.price} × {item.quantity} available
												</div>
											</div>
											{selected && (
												<div
													className="flex items-center gap-2"
													onClick={(e) => e.stopPropagation()}>
													<button
														type="button"
														onClick={() =>
															updateItemQuantity(
																selected.lineItemId,
																selected.quantity - 1,
															)
														}
														className="w-8 h-8 border border-gray-300 rounded hover:bg-white">
														−
													</button>
													<span className="w-12 text-center font-medium">
														{selected.quantity}
													</span>
													<button
														type="button"
														onClick={() =>
															updateItemQuantity(
																selected.lineItemId,
																selected.quantity + 1,
															)
														}
														className="w-8 h-8 border border-gray-300 rounded hover:bg-white">
														+
													</button>
												</div>
											)}
										</div>
									</div>
								);
							})}
						</div>
					</div>

					{/* Reason */}
					<div className="bg-white rounded-xl shadow-sm p-6">
						<h2 className="text-lg font-bold text-gray-900 mb-4">
							Return reason
						</h2>
						<div className="space-y-3">
							{RETURN_REASONS.map((r) => (
								<label
									key={r.value}
									className="flex items-center gap-3 p-3 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50">
									<input
										type="radio"
										name="reason"
										value={r.value}
										checked={reason === r.value}
										onChange={(e) =>
											setReason(e.target.value as ReturnReason)
										}
										className="w-4 h-4"
									/>
									<span className="text-gray-900">{r.label}</span>
								</label>
							))}
						</div>

						<div className="mt-4">
							<label className="block text-sm font-medium text-gray-700 mb-2">
								Additional details (optional)
							</label>
							<textarea
								value={reasonNote}
								onChange={(e) => setReasonNote(e.target.value)}
								rows={3}
								className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								placeholder="Tell us more about why you're returning these items..."
							/>
						</div>
					</div>

					{/* Summary */}
					{selectedItems.length > 0 && (
						<div className="bg-white rounded-xl shadow-sm p-6">
							<h2 className="text-lg font-bold text-gray-900 mb-4">Summary</h2>
							<div className="space-y-2 mb-4">
								{selectedItems.map((item) => (
									<div key={item.lineItemId} className="flex justify-between text-sm">
										<span className="text-gray-700">
											{item.productTitle} × {item.quantity}
										</span>
										<span className="font-medium text-gray-900">
											${(item.quantity * item.price).toFixed(2)}
										</span>
									</div>
								))}
							</div>
							<div className="border-t pt-4">
								<div className="flex justify-between">
									<span className="text-lg font-bold text-gray-900">
										Total refund
									</span>
									<span className="text-lg font-bold text-gray-900">
										${totalRefund.toFixed(2)}
									</span>
								</div>
							</div>
						</div>
					)}

					{error && (
						<div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg">
							{error}
						</div>
					)}

					<button
						type="submit"
						disabled={submitting || selectedItems.length === 0}
						className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed">
						{submitting ? "Submitting..." : "Submit return request"}
					</button>
				</form>
			</div>
		</div>
	);
}
