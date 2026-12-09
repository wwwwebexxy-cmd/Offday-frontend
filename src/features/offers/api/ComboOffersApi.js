import client from "../../../lib/ApiClient";

export async function getComboOffers() {
    const response = await client.get("combo-offers/");
    return Array.isArray(response.data) ? response.data : [];
}
