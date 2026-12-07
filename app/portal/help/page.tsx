/**
 * Phase 6: Customer Portal - Help & FAQ
 * 
 * This is a stub that can be filled with actual help content later
 */

import { HelpCircle, Mail, Package, RotateCcw, Truck } from "lucide-react";

export default function PortalHelpPage() {
	return (
		<div className="min-h-screen bg-gray-50">
			<div className="max-w-4xl mx-auto px-4 py-8">
				<div className="bg-white rounded-xl shadow-sm p-6 mb-6">
					<h1 className="text-2xl font-bold text-gray-900 mb-2">
						Help & Support
					</h1>
					<p className="text-gray-600">
						Find answers to common questions about your orders and returns
					</p>
				</div>

				<div className="grid md:grid-cols-2 gap-6 mb-8">
					<div className="bg-white rounded-xl shadow-sm p-6">
						<div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
							<Package className="w-6 h-6 text-blue-600" />
						</div>
						<h2 className="text-lg font-bold text-gray-900 mb-2">
							Track your order
						</h2>
						<p className="text-gray-600 text-sm">
							Log in with your email and order number to see your order status
							and tracking information.
						</p>
					</div>

					<div className="bg-white rounded-xl shadow-sm p-6">
						<div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
							<RotateCcw className="w-6 h-6 text-blue-600" />
						</div>
						<h2 className="text-lg font-bold text-gray-900 mb-2">
							Return an item
						</h2>
						<p className="text-gray-600 text-sm">
							Request a return through the portal. We'll review your request and
							send you a prepaid return label.
						</p>
					</div>

					<div className="bg-white rounded-xl shadow-sm p-6">
						<div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
							<Truck className="w-6 h-6 text-blue-600" />
						</div>
						<h2 className="text-lg font-bold text-gray-900 mb-2">
							Change shipping address
						</h2>
						<p className="text-gray-600 text-sm">
							Update your shipping address before your order ships. Available
							for unshipped orders only.
						</p>
					</div>

					<div className="bg-white rounded-xl shadow-sm p-6">
						<div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
							<Mail className="w-6 h-6 text-blue-600" />
						</div>
						<h2 className="text-lg font-bold text-gray-900 mb-2">
							Contact support
						</h2>
						<p className="text-gray-600 text-sm">
							Can't find what you're looking for? Email us at
							support@example.com and we'll help you out.
						</p>
					</div>
				</div>

				<div className="bg-white rounded-xl shadow-sm p-6">
					<h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
						<HelpCircle className="w-6 h-6" />
						Frequently Asked Questions
					</h2>

					<div className="space-y-6">
						<div>
							<h3 className="font-medium text-gray-900 mb-2">
								How long do returns take?
							</h3>
							<p className="text-gray-600 text-sm">
								Once we receive your return, we'll inspect the items and process
								your refund within 3-5 business days. Refunds appear on your
								original payment method.
							</p>
						</div>

						<div>
							<h3 className="font-medium text-gray-900 mb-2">
								Can I cancel my order?
							</h3>
							<p className="text-gray-600 text-sm">
								Yes! You can cancel your order through the portal as long as it
								hasn't shipped yet. Once it's shipped, you'll need to request a
								return instead.
							</p>
						</div>

						<div>
							<h3 className="font-medium text-gray-900 mb-2">
								What items are eligible for return?
							</h3>
							<p className="text-gray-600 text-sm">
								Most items can be returned within 30 days of delivery. Items must
								be unused and in original packaging. Some items like final sale
								products may not be returnable.
							</p>
						</div>

						<div>
							<h3 className="font-medium text-gray-900 mb-2">
								How do I track my return?
							</h3>
							<p className="text-gray-600 text-sm">
								After submitting a return request, you'll receive a return number.
								Use this number to check the status of your return in the portal.
							</p>
						</div>
					</div>
				</div>

				<div className="text-center mt-8">
					<a
						href="/portal"
						className="inline-block text-blue-600 hover:text-blue-700 font-medium">
						← Back to portal
					</a>
				</div>
			</div>
		</div>
	);
}
