import client from "../../../lib/ApiClient"
import { hasAuthSession } from "../../auth/authUtils";
import { getGuestCartSummary, getGuestCartItems, isGuestCartId, removeGuestCartItem, updateGuestCartQuantity, updateGuestComboCartQuantity } from "./guestCart";

let guestCartMergePromise = null;

async function mergeGuestCartIntoAccount() {
    if (!hasAuthSession()) return;
    if (guestCartMergePromise) return guestCartMergePromise;

    const guestItems = getGuestCartItems();
    if (!guestItems.length) return;

    guestCartMergePromise = (async () => {
        for (const item of guestItems) {
            await client.post("cart/add/", {
                variant: item.variant,
                variant_size: item.variant_size,
                quantity: item.quantity,
            });
            removeGuestCartItem(item.id);
        }
    })();

    try {
        await guestCartMergePromise;
    } finally {
        guestCartMergePromise = null;
    }
}

export const GetcartProduct = async (options = {}) => {
    try {
        if (!hasAuthSession()) {
            let minimumSpendOffers = [];
            try {
                const offersResponse = await client.get("minimum-spend-offers/");
                minimumSpendOffers = Array.isArray(offersResponse.data) ? offersResponse.data : [];
            } catch {
                // Guest cart remains usable if the public offers endpoint is unavailable.
            }
            return getGuestCartSummary(minimumSpendOffers);
        }

        await mergeGuestCartIntoAccount();
        const response = await client.get(`cart/`, { timeout: options.timeout ?? 35000 })

        return response.data
    }
    catch (error) {
        console.log('error : ', error)
        throw error;
    }
}


// send the updated quantity to backend and update with PUT method

export const saveQuantity = async (id, quantity) => {
    try {
        if (isGuestCartId(id)) {
            updateGuestCartQuantity(id, quantity);
            return;
        }

        await client.patch(`cart/update/${id}/`, {
            quantity,
        });
    } catch (error) {
        console.error(error);
        throw error;
    }
};

export const saveComboQuantity = async (entry, delta) => {
    const lineIds = entry.items.map((item) => item.id);
    if (lineIds.every(isGuestCartId)) return updateGuestComboCartQuantity(lineIds, delta);
    if (lineIds.some(isGuestCartId)) throw new Error("Please refresh your bag and try again.");
    const response = await client.patch("cart/update-combo/", {
        offer_id: entry.offer.id,
        line_ids: lineIds,
        delta,
    });
    return response.data;
};

// remove item in cart 

export const RemoveCart = async (id) => {
    if (isGuestCartId(id)) {
        removeGuestCartItem(id);
        return { detail: "Guest cart item removed" };
    }

    const response = await client.delete(`cart/remove/${id}/`)
    return response.data
}
