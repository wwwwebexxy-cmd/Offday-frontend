import { describe, expect, it } from "vitest";
import { CHECKOUT_PAYMENT_METHOD, CHECKOUT_PAYMENT_OPTIONS } from "./checkoutOptions";

describe("Cash on Delivery checkout", () => {
    it("offers Cash on Delivery as the checkout payment method", () => {
        expect(CHECKOUT_PAYMENT_METHOD).toBe("COD");
        expect(CHECKOUT_PAYMENT_OPTIONS).toEqual([
            {
                value: "COD",
                title: "Cash on Delivery",
                description: "Pay in cash when your order is delivered.",
            },
        ]);
    });
});
