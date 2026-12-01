import client from "../../../lib/ApiClient"
import { hasAuthSession } from "../../auth/authUtils";
import { addGuestCartItems } from "../../cart/api/guestCart";


export const addToCart_Post = async (product, guestSnapshot = {}) => {
    try {
        const {
            comboItems = [],
            comboPayload,
            comboOffer,
            comboProductIds,
            ...mainSnapshot
        } = guestSnapshot;
        if (!hasAuthSession()) {
            const offerSnapshot = comboOffer ? { comboOffer, comboProductIds } : {};
            return addGuestCartItems([
                { payload: product, snapshot: { ...mainSnapshot, ...offerSnapshot } },
                ...comboItems.map((item) => ({
                    ...item,
                    snapshot: { ...(item.snapshot || {}), ...offerSnapshot },
                })),
            ]);
        }

        const response = await client.post(
            "cart/add/",
            comboPayload ? { ...product, ...comboPayload } : product,
        );
        return response.data;

    }
    catch (error) {
        console.log("CartPOST error : ", error);
        throw error;
    }
}
