import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { getGuestCartSummary } from "../api/guestCart";
import MinimumSpendOffers from "./MinimumSpendOffers";

const offers = [
    { id: 1, title: "Spend 500", offer_type: "MINIMUM_SPEND", minimum_spend: 500, discount_type: "FIXED", fixed_amount: 30 },
    { id: 2, title: "Spend 600", offer_type: "MINIMUM_SPEND", minimum_spend: 600, discount_type: "FIXED", fixed_amount: 60 },
    { id: 3, title: "Spend 800", offer_type: "MINIMUM_SPEND", minimum_spend: 800, discount_type: "FIXED", fixed_amount: 80 },
];

beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("offday-guest-cart-v1", JSON.stringify([
        { id: "guest-cart:1", product: 1, discounted_price: 600, quantity: 1, shipping_fee: 0 },
    ]));
});

afterEach(cleanup);

describe("minimum spend offers in the bag", () => {
    it("applies each eligible offer and retains every offer as its own card", () => {
        const summary = getGuestCartSummary(offers);
        expect(summary.minimum_spend_offers.map((offer) => offer.discount_amount)).toEqual([30, 60, 0]);
        expect(summary.minimum_spend_discount).toBe(90);
        expect(summary.total).toBe(510);

        const { container } = render(<MinimumSpendOffers offers={summary.minimum_spend_offers} />);
        expect([...container.querySelectorAll(".cart-spend-offer-heading strong")].map((heading) => heading.textContent)).toEqual([
            "Spend 500", "Spend 600", "Spend 800",
        ]);
        expect(container.querySelectorAll(".cart-minimum-spend-offer")).toHaveLength(3);
        expect(container.querySelectorAll(".cart-minimum-spend-discount")).toHaveLength(2);
    });

    it("caps stacked percentage discounts at the merchandise subtotal", () => {
        const summary = getGuestCartSummary([
            { id: 1, offer_type: "MINIMUM_SPEND", minimum_spend: 500, discount_type: "PERCENTAGE", discount_percentage: 90 },
            { id: 2, offer_type: "MINIMUM_SPEND", minimum_spend: 600, discount_type: "PERCENTAGE", discount_percentage: 90 },
        ]);

        expect(summary.minimum_spend_offers.map((offer) => offer.discount_amount)).toEqual([540, 60]);
        expect(summary.minimum_spend_discount).toBe(600);
        expect(summary.total).toBe(0);
    });
});
