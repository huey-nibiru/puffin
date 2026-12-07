/**
 * Phase 6: Customer Portal - Order Management
 */

"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
	Package,
	Truck,
	MapPin,
	RotateCcw,
	X,
	CheckCircle,
	AlertCircle,
} from "lucide-react";

type Order = {
	id: string;
	name: string;
	email: string;
	createdAt: string;
	totalPrice: string;
	subtotalPrice: string;
	shippingAddress: any;
	billingAddress: any;
	lineItems: any[];
	fulfillmentStatus: string;
	financialStatus: string;
	cancelledAt: string | null;
};

type Eligibility = {
	eligible: boolean;
	reason?: string;
	canChangeAddress: boolean;
	canSwapProducts: boolean;
	canCancel: boolean;
};

export default function PortalOrdersPage() {
	const searchParams = useSearchParams();
	const [order, setOrder] = useState<Order | null>(null);
	const [eligibility, setEligibility] = useState<Eligibility | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [actionLoading, setActionLoading] = useState(false);
	const [actionResult, setActionResult] = useState<{
		type: "success" | "error";
		message: string;
	} | null>(null);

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
			setEligibility(data.eligibility);
		} catch (err) {
			setError("Failed to load order");
		} finally {
			setLoading(false);
		}
	};

	const handleCancelOrder = async () => {
		if (!order || !confirm("Are you sure you want to cancel this order?")) {
			return;
		}

		setActionLoading(true);
		setActionResult(null);

		try {
			const response = await fetch("/api/portal/actions", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "cancel_order",
					orderId: order.id,
					payload: { reason: "customer" },
				}),
			});

			const data = await response.json();

			if (!response.ok) {
				setActionResult({ type: "error", message: data.error });
				return;
			}

			setActionResult({ type: "success", message: data.message });

			// Reload order
			await loadOrder(order.id);
		} catch (err) {
			setActionResult({
				type: "error",
				message: "Failed to cancel order",
			});
		} finally {
			setActionLoading(false);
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

	if (error || !order) {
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

	return (
		<div className="min-h-screen bg-gray-50">
			<div className="max-w-4xl mx-auto px-4 py-8">
				{/* Header */}
				<div className="bg-white rounded-xl shadow-sm p-6 mb-6">
					<div className="flex items-start justify-between">
						<div>
							<h1 className="text-2xl font-bold text-gray-900">
								Order {order.name}
							</h1>
							<p className="text-gray-600 mt-1">
								Placed on {new Date(order.createdAt).toLocaleDateString()}
							</p>
						</div>
						<div className="text-right">
							<div className="text-2xl font-bold text-gray-900">
								${order.totalPrice}
							</div>
							<div className="text-sm text-gray-600 mt-1">
								{order.financialStatus}
							</div>
						</div>
					</div>

					{order.cancelledAt && (
						<div className="mt-4 bg-red-50 text-red-700 px-4 py-3 rounded-lg flex items-center gap-2">
							<X className="w-5 h-5" />
							<span>This order was cancelled</span>
						</div>
					)}

					{actionResult && (
						<div
							className={`mt-4 px-4 py-3 rounded-lg flex items-center gap-2 ${
								actionResult.type === "success"
									? "bg-green-50 text-green-700"
									: "bg-red-50 text-red-700"
							}`}>
							{actionResult.type === "success" ? (
								<CheckCircle className="w-5 h-5" />
							) : (
								<AlertCircle className="w-5 h-5" />
							)}
							<span>{actionResult.message}</span>
						</div>
					)}
				</div>

				{/* Eligibility banner */}
				{eligibility && !eligibility.eligible && (
					<div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 mb-6">
						<p className="text-yellow-800">
							<strong>Note:</strong> {eligibility.reason}
						</p>
					</div>
				)}

				{/* Actions */}
				{eligibility?.eligible && (
					<div className="bg-white rounded-xl shadow-sm p-6 mb-6">
						<h2 className="text-lg font-bold text-gray-900 mb-4">
							Self-serve actions
						</h2>
						<div className="grid gap-3">
							{eligibility.canChangeAddress && (
								<button className="flex items-center gap-3 p-4 border border-gray-300 rounded-lg hover:bg-gray-50 text-left">
									<MapPin className="w-5 h-5 text-blue-600" />
									<div>
										<div className="font-medium text-gray-900">
											Change shipping address
										</div>
										<div className="text-sm text-gray-600">
											Update delivery address before shipment
										</div>
									</div>
								</button>
							)}

							{eligibility.canCancel && !order.cancelledAt && (
								<button
									onClick={handleCancelOrder}
									disabled={actionLoading}
									className="flex items-center gap-3 p-4 border border-gray-300 rounded-lg hover:bg-gray-50 text-left disabled:opacity-50">
									<X className="w-5 h-5 text-red-600" />
									<div>
										<div className="font-medium text-gray-900">
											Cancel order
										</div>
										<div className="text-sm text-gray-600">
											Cancel before it ships
										</div>
									</div>
								</button>
							)}

							<a
								href={`/portal/returns?orderId=${order.id}`}
								className="flex items-center gap-3 p-4 border border-gray-300 rounded-lg hover:bg-gray-50 text-left">
								<RotateCcw className="w-5 h-5 text-blue-600" />
								<div>
									<div className="font-medium text-gray-900">
										Request a return
									</div>
									<div className="text-sm text-gray-600">
										Return items for a refund
									</div>
								</div>
							</a>
						</div>
					</div>
				)}

				{/* Items */}
				<div className="bg-white rounded-xl shadow-sm p-6 mb-6">
					<h2 className="text-lg font-bold text-gray-900 mb-4">Order items</h2>
					<div className="space-y-3">
						{order.lineItems.map((item: any, i: number) => (
							<div
								key={i}
								className="flex gap-4 pb-3 border-b last:border-0 last:pb-0">
								<div className="w-16 h-16 bg-gray-100 rounded-lg flex items-center justify-center">
									<Package className="w-8 h-8 text-gray-400" />
								</div>
								<div className="flex-1">
									<div className="font-medium text-gray-900">{item.name}</div>
									<div className="text-sm text-gray-600">Qty: {item.quantity}</div>
								</div>
								<div className="text-right">
									<div className="font-medium text-gray-900">${item.price}</div>
								</div>
							</div>
						))}
					</div>
				</div>

				{/* Shipping Address */}
				{order.shippingAddress && (
					<div className="bg-white rounded-xl shadow-sm p-6">
						<h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
							<Truck className="w-5 h-5" />
							Shipping address
						</h2>
						<div className="text-gray-700">
							<p>{order.shippingAddress.name}</p>
							<p>{order.shippingAddress.address1}</p>
							{order.shippingAddress.address2 && (
								<p>{order.shippingAddress.address2}</p>
							)}
							<p>
								{order.shippingAddress.city}, {order.shippingAddress.province}{" "}
								{order.shippingAddress.zip}
							</p>
							<p>{order.shippingAddress.country}</p>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
