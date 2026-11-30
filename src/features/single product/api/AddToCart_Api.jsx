import client from "../../../lib/ApiClient"
import { hasAuthSession } from "../../auth/authUtils";
import { addGuestCartItem } from "../../cart/api/guestCart";


export const addToCart_Post = async (product, guestSnapshot = {}) => {
    try {
        if (!hasAuthSession()) return addGuestCartItem(product, guestSnapshot);

        const response = await client.post(
            "cart/add/",
            product
        );
        return response.data;

    }
    catch (error) {
        console.log("CartPOST error : ", error);
        throw error;
    }
}
